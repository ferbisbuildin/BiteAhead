"""Cheapest way to get a dish or grocery item.

`stream()` yields one event per platform as soon as that platform answers, so the UI fills lane by lane.
Every row: platform, item, total (what you pay, or None), estimate (True unless it's a real bill), plus
optional restaurant/qty/image/link/order/note.
"""
import json
import math
import re
import time
from difflib import SequenceMatcher
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import quote_plus

import sources
import store
from mcp_client import MCP, MCPError, find, first_list

# Estimates, shown as "estimated" in the UI. Verify against the apps before the demo.
ZOMATO_FEES = {"delivery": 35, "platform": 12, "gst": 0.05}
COURIERS = {"Rapido Parcel": (25, 8), "Porter 2-wheeler": (45, 10)}  # (base ₹, ₹/km)
MAX_LOCAL_KM = 8
_coupon_cache = {}

FOOD = ["Swiggy", "Zomato", "Direct pickup", "Famous in town"]
GROCERY = ["Instamart", "Blinkit", "Zepto", "Flipkart", "Amazon", "BigBasket"]


def courier(km):
    name, (base, per) = min(COURIERS.items(), key=lambda c: c[1][0] + c[1][1] * km)
    return name, round(base + per * km)


def coupons(platform):
    hit = _coupon_cache.get(platform)
    if not hit or time.time() - hit[0] > 3600:
        try:
            hit = _coupon_cache[platform] = (time.time(), sources.coupons(platform))
        except Exception:
            hit = (time.time(), [])
    return hit[1]


def best_offer(platform, amount, new_user=False):
    """The web coupon that takes the most off this amount, by its stated terms: (code, rupees off) or (None, 0).
    shortcut: estimate from the coupon's published terms; the app's checkout is the final word."""
    best = (None, 0)
    for c in coupons(platform):
        if (c["new_users_only"] and not new_user) or amount < c["min_order"]:
            continue
        off = c["flat"] or amount * c["pct"] / 100
        off = min(off, c["max"]) if c["max"] else off
        off = min(off, amount * 0.5)  # web codes are often overstated; never estimate more than half off
        if off > best[1]:
            best = (c["code"], round(off))
    return best


def _swiggy_best_coupon(mcp, rid, addr, to_pay):
    """Try each coupon Swiggy says applies to this cart; keep the lowest real bill. Leaves the best one applied."""
    got = mcp.tool("fetch_food_coupons", restaurantId=rid, addressId=addr)
    codes = [c.get("id") or c.get("code") for sec in got.get("coupon_sections") or [] for c in sec.get("coupons") or []
             if c.get("applicable")]
    best = (None, to_pay, 0)
    for code in [c for c in codes if c][:5]:  # each try is a live call; the top few carry the big offers
        try:
            cart = mcp.tool("apply_food_coupon", couponCode=code, addressId=addr)
        except MCPError:
            continue
        off = find(cart, "coupon_discount") or 0
        pay = find(cart, "to_pay")
        if off and pay is not None and float(pay) < best[1]:
            best = (code, float(pay), float(off))
    if best[0]:
        mcp.tool("apply_food_coupon", couponCode=best[0], addressId=addr)  # the last try may not be the best
    return best


# ---------------- food ----------------

def _swiggy_address(mcp):
    addrs = first_list(mcp.tool("get_addresses"))
    if not addrs:
        raise MCPError("no saved Swiggy address")
    return str(addrs[0].get("id") or addrs[0].get("addressId"))


def swiggy_food(uid, dish, veg=False):
    mcp = MCP("food", store.get_token(uid, "food")[0])
    addr = _swiggy_address(mcp)
    items = first_list(mcp.tool("search_menu", addressId=addr, query=dish))
    names = [i.get("name", "") for i in items]
    picks = sorted((items[i] for i in sources.same_dish(dish, names, veg)),
                   key=lambda i: float(i.get("price") or i.get("finalPrice") or 9e9))[:3]
    rows = []
    for n, it in enumerate(picks):
        price = float(it.get("price") or it.get("finalPrice"))
        rid = str(it.get("restaurantId") or it.get("restaurant_id") or find(it, "restaurantId"))
        row = {"platform": "Swiggy", "restaurant": it.get("restaurantName") or it.get("restaurant_name") or find(it, "restaurantName"),
               "item": it.get("name"), "item_price": price, "total": None, "estimate": True,
               "image": it.get("imageUrl") or it.get("image"),
               "order": {"platform": "swiggy", "restaurantId": rid, "itemId": str(it.get("id") or it.get("menu_item_id")), "addressId": addr}}
        if n == 0:  # real bill for the cheapest pick only: building a cart replaces the user's Swiggy cart
            mcp.tool("update_food_cart", restaurantId=rid, addressId=addr,
                     cartItems=[{"menu_item_id": row["order"]["itemId"], "quantity": 1}])
            cart = mcp.tool("get_food_cart", addressId=addr)
            to_pay = find(cart, "to_pay") or find(cart, "toPay") or find(cart, "grandTotal")
            if to_pay is not None:
                row["total"], row["estimate"] = float(to_pay), False
                row["fees"] = round(float(to_pay) - price)  # delivery + packaging + taxes, from Swiggy's own bill
                try:
                    code, pay, off = _swiggy_best_coupon(mcp, rid, addr, float(to_pay))
                except MCPError:
                    code = None
                if code:
                    row.update(total=pay, before=float(to_pay), coupon=code, coupon_off=off)
                    row["order"]["coupon"] = code
        if row["total"] is None:  # same fee model as the real cart, minus coupons
            row["total"] = round(price * 1.05 + 40)
            row["fees"] = row["total"] - round(price)
        rows.append(row)
    return rows


def zomato_food(dish, area, city, veg=False):
    menus = sources.zomato_menus(dish, area, city)
    with ThreadPoolExecutor(len(menus) or 1) as ex:  # one LLM match per menu, in parallel
        matches = list(ex.map(lambda m: sources.same_dish(dish, [n for n, _, _ in m["items"]], veg)[:1], menus))
    rows = []
    for menu, idx in zip(menus, matches):
        for i in idx:
            name, price, image = menu["items"][i]
            fees = ZOMATO_FEES["delivery"] + ZOMATO_FEES["platform"] + price * ZOMATO_FEES["gst"]
            code, off = best_offer("Zomato", price)
            row = {"platform": "Zomato", "restaurant": menu["restaurant"], "item": name,
                   "item_price": price, "total": round(price + fees - off), "estimate": True, "fees": round(fees),
                   "link": menu["url"], "image": image,
                   "note": f"₹{price} + ~₹{ZOMATO_FEES['delivery']} delivery + ₹{ZOMATO_FEES['platform']} platform fee + 5% GST"}
            if code:
                row.update(before=round(price + fees), coupon=code, coupon_off=off)
            rows.append(row)
    return sorted(rows, key=lambda r: r["total"])


def _norm(s):
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower().replace("&", "and"))


def same_place(app_name, maps_title):
    """'Kebabs & Curries Company, Bani Park' ~ 'Kebabs and Curries Company - World Trade Park' (spelling-tolerant)."""
    a, b = _norm(app_name.split(",")[0]), _norm(maps_title)
    return bool(a) and (a in b or SequenceMatcher(None, a, b[:len(a) + 3]).ratio() >= 0.85)


def local_rows(app_rows, lat, lng):
    """Same restaurant, but you pay the menu price and send a parcel rider instead of the app's fees."""
    picks = list({r["restaurant"]: r for r in sorted(app_rows, key=lambda r: -r["item_price"])}.values())
    picks = sorted(picks, key=lambda r: r["item_price"])[:3]  # cheapest dish per restaurant, 3 restaurants

    def one(r):
        # Maps' top hit can be a different restaurant nearby: keep same-name places, then the nearest branch
        hits = [(sources.road_km(lat, lng, p["gps_coordinates"]["latitude"], p["gps_coordinates"]["longitude"]), p)
                for p in sources.maps(r["restaurant"], lat, lng)
                if p.get("gps_coordinates") and same_place(r["restaurant"], p.get("title"))]
        if not hits:
            return None
        km, place = min(hits, key=lambda h: h[0])
        if km > MAX_LOCAL_KM:
            return None
        who, fee = courier(km)
        return {"platform": "Direct pickup", "via": who, "restaurant": place.get("title") or r["restaurant"],
                "item": r["item"], "item_price": r["item_price"], "total": round(r["item_price"] + fee), "fees": fee,
                "estimate": True, "km": km, "rating": place.get("rating"), "reviews_count": place.get("reviews"),
                "address": place.get("address"), "phone": place.get("phone"),
                "reviews": sources.reviews(place.get("data_id")), "image": r.get("image") or sources.big_photo(place.get("thumbnail")),
                "link": "https://www.rapido.bike/" if who.startswith("Rapido") else "https://porter.in/",
                "note": f"₹{r['item_price']:.0f} at the counter + {who} ≈ ₹{fee} for {km} km"}

    with ThreadPoolExecutor(3) as ex:
        return sorted((x for x in ex.map(one, picks) if x), key=lambda x: x["total"])


def famous(dish, city, lat, lng):
    """The places people rate best for this dish in the city, delivery or not: rating weighted by
    how many reviews back it up, with the map, phone, hours and a recent review."""
    places = [p for p in sources.maps(f"best {plain_dish(dish)} in {city}", lat, lng)
              if p.get("rating") and p.get("gps_coordinates")]
    # Google's own order is relevance to the dish; re-ranking the whole list by reviews let big famous
    # restaurants (that don't specialise in it) win every dish. So rank only Google's top few.
    places = places[:5]
    places.sort(key=lambda p: -float(p["rating"]) * math.log10(int(p.get("reviews") or 0) + 10))
    top = places[:4]
    with ThreadPoolExecutor(4) as ex:
        revs = list(ex.map(lambda p: sources.reviews(p.get("data_id"), n=1), top))
    return [{"platform": "Famous in town", "item": p.get("title"), "restaurant": p.get("type"), "total": None,
             "estimate": True, "rating": p.get("rating"), "reviews_count": p.get("reviews"),
             "km": sources.road_km(lat, lng, p["gps_coordinates"]["latitude"], p["gps_coordinates"]["longitude"]),
             "address": p.get("address"), "phone": p.get("phone"), "image": sources.big_photo(p.get("thumbnail")),
             "price_range": p.get("price"), "open_state": p.get("open_state"), "reviews": rv,
             "link": f"https://www.google.com/maps/search/?api=1&query={quote_plus(p.get('title') or dish)}&query_place_id={p.get('place_id')}",
             "note": f"{p.get('reviews') or 0} Google reviews"}
            for p, rv in zip(top, revs)]


# ---------------- one meal card, every app ----------------

def plain_dish(name):
    """'Paneer Tikka Pizza [7 inch]' -> 'Paneer Tikka Pizza': what a person would search for."""
    s = re.sub(r"[\[(].*?[\])]", " ", name or "")
    s = re.sub(r"\b(combo|regular|medium|large|small|full|half|\d+\s*(pcs?|pieces?|inch|ml|gm?s?))\b", " ", s, flags=re.I)
    return re.sub(r"\s+", " ", s).strip(" -,&") or (name or "").strip()


def _zomato_row(menu, dish, veg, similar, menu_price=None):
    names = [n for n, _, _ in menu["items"]]
    idx = sources.same_dish(dish, names, veg)
    if not idx:
        return None
    if menu_price:
        # same restaurant: the closest price is the same portion (a 'Dal Tadka' match can also be the combo)
        idx = sorted(idx, key=lambda i: abs(menu["items"][i][1] - menu_price))
        if not 0.6 <= menu["items"][idx[0]][1] / menu_price <= 1.6:
            return None   # only a different portion is listed: comparing it would mislead
    name, price, image = menu["items"][idx[0]]
    fees = ZOMATO_FEES["delivery"] + ZOMATO_FEES["platform"] + price * ZOMATO_FEES["gst"]
    code, off = best_offer("Zomato", price)
    return {"platform": "Zomato", "restaurant": menu["restaurant"], "item": name, "item_price": price,
            "fees": round(fees), "total": round(price + fees - off), "before": round(price + fees),
            "coupon": code, "coupon_off": off, "estimate": True, "similar": similar,
            "link": menu["url"], "image": image}


def compare_card(dish, restaurant, menu_price, city, lat, lng, area="", veg=False):
    """Everything BiteAhead knows about getting this card's dish another way.

    zomato: the same restaurant on Zomato when it's listed there, else the cheapest similar dish elsewhere
    (similar=True). direct: this restaurant's nearest branch + a parcel rider. local: a well-rated place
    for the dish that you call. Any part that can't be found is None, never invented.
    """
    out = {"zomato": None, "direct": None, "local": None, "at": time.time()}
    with ThreadPoolExecutor(3) as ex:
        same = ex.submit(sources.zomato_restaurant, restaurant, city)
        direct = ex.submit(local_rows, [{"restaurant": restaurant, "item": dish, "item_price": menu_price}], lat, lng)
        local = ex.submit(famous, dish, city, lat, lng)
        try:
            url = same.result()
            if url:
                menu = sources.zomato_menu(url)
                if same_place(restaurant, menu["restaurant"]):  # Google's hit must be this restaurant
                    out["zomato"] = _zomato_row(menu, dish, veg, similar=False, menu_price=menu_price)
            if not out["zomato"]:
                rows = zomato_food(plain_dish(dish), area, city, veg)
                if rows:
                    out["zomato"] = {**rows[0], "similar": True}
        except Exception as e:  # one source failing leaves that slot empty, never the card
            out["zomato_error"] = str(e)[:120]
        try:
            out["direct"] = next(iter(direct.result()), None)
        except Exception as e:
            out["direct_error"] = str(e)[:120]
        try:
            out["local"] = next((p for p in local.result() if not same_place(restaurant, p["item"])), None)
        except Exception as e:
            out["local_error"] = str(e)[:120]
    return out


# ---------------- grocery ----------------

_UNIT = re.compile(r"(\d+(?:\.\d+)?)\s*(kg|g|gm|gms|ml|l|ltr|litre|pcs|pc|pack|x)\b", re.I)


def _tokens(s):
    s = _UNIT.sub(lambda m: m.group(1) + m.group(2).lower().rstrip("s").replace("gm", "g").replace("ltr", "l").replace("litre", "l"), s or "")
    return {t for t in re.findall(r"[a-z0-9.]+", s.lower()) if len(t) > 1 or t.isdigit()}


def _is_size(t):
    return bool(re.fullmatch(r"\d+(?:\.\d+)?(kg|g|ml|l|pc|pack|x)?", t))


def match_score(query, name):
    """None unless every non-size query word is in the name ('amul butter' never matches peanut butter).
    Otherwise (size matches: 1/0/-1 for yes/not stated/different, words in the name the query didn't ask for)."""
    q, n = _tokens(query), _tokens(name)
    words, sizes = {t for t in q if not _is_size(t)}, {t for t in q if _is_size(t)}
    if not words <= n:
        return None
    named = {t for t in n if _is_size(t) and not t.isdigit()}
    size = 0 if not sizes or not named else (1 if sizes & named else -1)
    # the thing asked for ends the query ("amul butter") and ends a real match's name
    # ("Amul Salted Butter"), not mid-name ("Amul Butter Cookies")
    ordered = [t for t in re.findall(r"[a-z0-9.]+", _UNIT.sub("", name.lower())) if not _is_size(t)]
    head = [t for t in re.findall(r"[a-z0-9.]+", _UNIT.sub("", query.lower())) if not _is_size(t)][-1:]
    return size, len(n - q) + (0 if not head or ordered[-1:] == head else 2)


def pick(query, products, n=2):
    """Exact product first: right size, fewest extra words (salted butter over butter cookies), in stock, cheapest."""
    scored = [(match_score(query, f"{p['item']} {p.get('qty') or ''}"), p) for p in products if p.get("total")]
    scored = [(s, p) for s, p in scored if s and s[0] >= 0]  # wrong size = different product
    scored.sort(key=lambda x: (-x[0][0], x[0][1], not x[1].get("in_stock", True), x[1]["total"]))
    return [p for _, p in scored[:n]]


def instamart(uid, item, lat, lng):
    token = store.get_token(uid, "im")[0]
    rows = [{"platform": "Instamart", "item": p.get("name"), "qty": p.get("quantity"),
             "total": p.get("offer_price") or p.get("mrp"), "mrp": p.get("mrp"), "in_stock": p.get("in_stock"),
             "estimate": True, "image": p.get("image"), "rating": p.get("rating"),
             "link": f"https://www.swiggy.com/instamart/search?query={quote_plus(item)}",
             # Scrapingdog's spin_id is Instamart's own item id, so a connected account can order it
             "order": {"platform": "instamart", "spinId": p.get("spin_id")} if token and p.get("spin_id") else None}
            for p in sources.instamart_search(item, lat, lng)]
    return pick(item, rows)


def blinkit(item, lat, lng):
    return pick(item, [{"platform": "Blinkit", "item": p.get("name"), "qty": p.get("variant") or p.get("unit"),
                        "total": p.get("price"), "mrp": p.get("mrp"), "in_stock": p.get("in_stock"),
                        "estimate": True, "image": p.get("image"),
                        "link": f"https://blinkit.com/prn/x/prid/{p.get('product_id')}"}
                       for p in sources.blinkit_search(item, lat, lng)])


def flipkart(item):
    return pick(item, [{"platform": "Flipkart", "item": p.get("title"), "total": _rupees(p.get("price")),
                        "mrp": _rupees(p.get("previous_price")), "estimate": True, "image": p.get("image"),
                        "link": p.get("url")}
                       for p in sources.flipkart_search(item)])


def amazon(item):
    return pick(item, [{"platform": "Amazon", "item": p.get("title"), "total": p.get("extracted_price"),
                        "estimate": True, "image": p.get("image"), "rating": p.get("stars"),
                        "link": p.get("optimized_url") or p.get("url"), "note": p.get("delivery")}
                       for p in sources.amazon_search(item)])


def _rupees(s):
    m = re.search(r"[\d,]+(?:\.\d+)?", str(s or ""))
    return float(m.group(0).replace(",", "")) if m else None


SERP_ONLY = {"Zepto": ("zepto.com", "https://www.zepto.com/search?query={}"),
             "BigBasket": ("bigbasket.com", "https://www.bigbasket.com/ps/?q={}")}


def serp_price(platform, item):
    """No Scrapingdog API for this app: read the price from its Google-indexed product pages.
    shortcut: Google's cached listing price, not the pincode's live price."""
    site, search = SERP_ONLY[platform]
    rows = []
    for x in sources.google(f"site:{site} {item}")[:6]:
        text = f"{x.get('title', '')} {x.get('snippet', '')}"
        price = re.search(r"₹\s?([\d,]+(?:\.\d+)?)", text)
        if price:
            rows.append({"platform": platform, "item": re.split(r" - | \| ", x.get("title", ""))[0].replace("Buy ", "", 1),
                         "total": float(price.group(1).replace(",", "")), "estimate": True,
                         "link": x.get("link"), "note": "price from Google's listing of this page"})
    return pick(item, rows) or [{"platform": platform, "item": item, "total": None, "estimate": True,
                                 "link": search.format(quote_plus(item)), "note": "no listed price found, open to check"}]


# ---------------- streaming ----------------

def _err(e):
    if isinstance(e, MCPError):
        return {"error": str(e), "reconnect": e.auth}
    return {"error": str(e) if isinstance(e, sources.ScrapingdogError) else f"{type(e).__name__}: {e}"}


def stream(uid, kind, q, area, city, lat, lng):
    """Yield {"type":"lane", platform, rows, error?} per platform as each finishes, then coupons, then done."""
    store.log(uid, "search", kind, q)
    veg = store.profile(uid)["diet"] == "veg"
    with ThreadPoolExecutor(8) as ex:
        if kind == "grocery":
            jobs = {ex.submit(instamart, uid, q, lat, lng): "Instamart", ex.submit(blinkit, q, lat, lng): "Blinkit",
                    ex.submit(flipkart, q): "Flipkart", ex.submit(amazon, q): "Amazon",
                    ex.submit(serp_price, "Zepto", q): "Zepto", ex.submit(serp_price, "BigBasket", q): "BigBasket"}
            cps = {}
        else:
            jobs = {ex.submit(zomato_food, q, area, city, veg): "Zomato", ex.submit(famous, q, city, lat, lng): "Famous in town"}
            if store.get_token(uid, "food")[0]:
                jobs[ex.submit(swiggy_food, uid, q, veg)] = "Swiggy"
            else:
                yield {"type": "lane", "platform": "Swiggy", "rows": [],
                       "error": {"error": "Connect Swiggy to see its real bill", "reconnect": True}}
            cps = {ex.submit(coupons, p): p for p in ("Swiggy", "Zomato")}
        found = []
        for f in as_completed(jobs):
            try:
                rows = f.result()
                if jobs[f] != "Famous in town":  # famous places carry no price to pick up from
                    found += rows
                yield {"type": "lane", "platform": jobs[f], "rows": rows}
            except Exception as e:  # one platform failing must not sink the rest
                yield {"type": "lane", "platform": jobs[f], "rows": [], "error": _err(e)}
        if kind != "grocery":
            try:
                rows = local_rows(found, lat, lng)
                found += rows
                yield {"type": "lane", "platform": "Direct pickup", "rows": rows,
                       **({} if rows else {"error": {"error": "None of these restaurants has a counter within 8 km on Google Maps (many are delivery-only kitchens)"}})}
            except Exception as e:
                yield {"type": "lane", "platform": "Direct pickup", "rows": [], "error": _err(e)}
        for f in as_completed(cps):
            yield {"type": "coupons", "platform": cps[f], "coupons": f.result()}
    priced = sorted((r for r in found if r.get("total") and r.get("in_stock") is not False), key=lambda r: r["total"])
    if priced:  # remembered for "recent comparisons" on the home screen
        lows = {}
        for r in priced:  # each app's cheapest option; "saved" is against the dearest of those
            lows.setdefault(r["platform"], r["total"])
        top = max(lows.values())
        store.log(uid, "result", priced[0]["platform"], q, kind, priced[0]["total"])
        store.kv(f"result:{uid}:{kind}:{q.lower()}", json.dumps({"image": priced[0].get("image"), "worst": top}))
    yield {"type": "done"}


# ---------------- ordering ----------------

def order(uid, o, confirm):
    """Build the cart (preview) or place it. Payment is cash on delivery only, never auto-paid online."""
    if o["platform"] == "swiggy":
        mcp = MCP("food", store.get_token(uid, "food")[0])
        if not confirm:
            mcp.tool("update_food_cart", restaurantId=o["restaurantId"], addressId=o["addressId"],
                     cartItems=[{"menu_item_id": o["itemId"], "quantity": 1}])
            if o.get("coupon"):  # the code that gave the lowest bill during the comparison
                try:
                    mcp.tool("apply_food_coupon", couponCode=o["coupon"], addressId=o["addressId"])
                except MCPError:
                    pass  # expired since: the bill below shows the price without it
            return {"cart": mcp.tool("get_food_cart", addressId=o["addressId"])}
        return {"placed": mcp.tool("place_food_order", addressId=o["addressId"], paymentMethod="Cash")}
    if o["platform"] == "instamart":
        mcp = MCP("im", store.get_token(uid, "im")[0])
        addr = o.get("addressId") or _swiggy_address(mcp)
        if not confirm:
            mcp.tool("update_cart", selectedAddressId=addr, items=[{"spinId": o["spinId"], "quantity": 1}])
            return {"cart": mcp.tool("get_cart")}
        return {"placed": mcp.tool("checkout", addressId=addr, paymentMethod="COD")}
    raise ValueError("unknown platform")
