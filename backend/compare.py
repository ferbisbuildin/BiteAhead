"""Cheapest way to get a dish or grocery item: one row per option, sorted by total."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote_plus

import sources
import store
from mcp import MCP, MCPError, find, first_list

# Estimates, shown as "est." in the UI. Verify against the apps before the demo.
ZOMATO_FEES = {"delivery": 35, "platform": 12, "gst": 0.05}
COURIERS = {"Rapido Parcel": (25, 8), "Porter 2-wheeler": (45, 10)}  # (base ₹, ₹/km)
MAX_LOCAL_KM = 8
_coupon_cache = {}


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


def _swiggy_address(mcp):
    addrs = first_list(mcp.tool("get_addresses"))
    if not addrs:
        raise MCPError("no saved Swiggy address")
    return str(addrs[0].get("id") or addrs[0].get("addressId"))


def swiggy_food(uid, dish):
    mcp = MCP("food", store.get_token(uid, "food")[0])
    addr = _swiggy_address(mcp)
    items = first_list(mcp.tool("search_menu", addressId=addr, query=dish))
    names = [i.get("name", "") for i in items]
    picks = sorted((items[i] for i in sources.same_dish(dish, names)),
                   key=lambda i: float(i.get("price") or i.get("finalPrice") or 9e9))[:3]
    rows = []
    for n, it in enumerate(picks):
        price = float(it.get("price") or it.get("finalPrice"))
        rid = str(it.get("restaurantId") or it.get("restaurant_id") or find(it, "restaurantId"))
        row = {"platform": "Swiggy", "restaurant": it.get("restaurantName") or it.get("restaurant_name") or find(it, "restaurantName"),
               "item": it.get("name"), "item_price": price, "total": None, "estimate": True,
               "order": {"platform": "swiggy", "restaurantId": rid, "itemId": str(it.get("id") or it.get("menu_item_id")), "addressId": addr}}
        if n == 0:  # real bill for the cheapest pick only: building a cart replaces the user's Swiggy cart
            mcp.tool("update_food_cart", restaurantId=rid, addressId=addr,
                     cartItems=[{"menu_item_id": row["order"]["itemId"], "quantity": 1}])
            cart = mcp.tool("get_food_cart", addressId=addr)
            to_pay = find(cart, "to_pay") or find(cart, "toPay") or find(cart, "grandTotal")
            if to_pay is not None:
                row["total"], row["estimate"] = float(to_pay), False
        if row["total"] is None:  # same restaurant fee model as the real cart, minus coupons
            row["total"] = round(price * 1.05 + 40)
        rows.append(row)
    return rows


def zomato_food(dish, area, city):
    rows = []
    for menu in sources.zomato_menus(dish, area, city):
        names = [n for n, _ in menu["items"]]
        for i in sources.same_dish(dish, names)[:1]:
            name, price = menu["items"][i]
            fees = ZOMATO_FEES["delivery"] + ZOMATO_FEES["platform"] + price * ZOMATO_FEES["gst"]
            rows.append({"platform": "Zomato", "restaurant": menu["restaurant"], "item": name,
                         "item_price": price, "total": round(price + fees), "estimate": True,
                         "link": menu["url"]})
    return rows


def local_rows(app_rows, lat, lng):
    """Same restaurant, but you pay counter price and send a parcel rider instead of the app's fees."""
    out, seen = [], set()
    for r in sorted(app_rows, key=lambda r: r["item_price"]):
        if r["restaurant"] in seen or len(seen) == 3:
            continue
        seen.add(r["restaurant"])
        place = next(iter(sources.maps(r["restaurant"], lat, lng)), None)
        gps = (place or {}).get("gps_coordinates")
        if not gps:
            continue
        km = sources.road_km(lat, lng, gps["latitude"], gps["longitude"])
        if km > MAX_LOCAL_KM:
            continue
        who, fee = courier(km)
        out.append({"platform": f"Direct + {who}", "restaurant": r["restaurant"], "item": r["item"],
                    "item_price": r["item_price"], "total": round(r["item_price"] + fee), "estimate": True,
                    "km": km, "rating": place.get("rating"), "address": place.get("address"),
                    "phone": place.get("phone"),
                    "link": "https://www.rapido.bike/" if who.startswith("Rapido") else "https://porter.in/",
                    "note": f"Menu price (app menus can be higher than counter) + {who} ≈ ₹{fee} for {km} km"})
    return out


def _safe(fn, *a):
    try:
        return fn(*a), None
    except MCPError as e:
        return [], {"error": str(e), "reconnect": e.auth}
    except Exception as e:  # one platform failing must not sink the table
        return [], {"error": f"{type(e).__name__}: {e}"}


def food(uid, dish, area, city, lat, lng):
    with ThreadPoolExecutor(3) as ex:
        sw = ex.submit(_safe, swiggy_food, uid, dish)
        zo = ex.submit(_safe, zomato_food, dish, area, city)
        cps = {p: ex.submit(coupons, p) for p in ("Swiggy", "Zomato")}
        (sw_rows, sw_err), (zo_rows, zo_err) = sw.result(), zo.result()
        local, local_err = _safe(local_rows, sw_rows + zo_rows, lat, lng)
        rows = sorted(sw_rows + zo_rows + local, key=lambda r: r["total"])
        return {"rows": rows, "errors": {k: v for k, v in
                                         {"Swiggy": sw_err, "Zomato": zo_err, "Direct": local_err}.items() if v},
                "coupons": {p: f.result() for p, f in cps.items()}}


def instamart(uid, item):
    mcp = MCP("im", store.get_token(uid, "im")[0])
    addr = _swiggy_address(mcp)
    rows = []
    for p in first_list(mcp.tool("search_products", addressId=addr, query=item))[:5]:
        v = next((v for v in p.get("variations", []) if v.get("isInStockAndAvailable", True)), p)
        price = find(v, "offerPrice") or find(v, "price")
        if price is None:
            continue
        rows.append({"platform": "Instamart", "item": v.get("displayName") or p.get("displayName"),
                     "qty": v.get("quantityDescription"), "item_price": float(price), "total": float(price),
                     "estimate": True, "note": "item price; delivery/handling added at checkout",
                     "order": {"platform": "instamart", "spinId": v.get("spinId"), "addressId": addr}})
    return rows


QUICK_COMMERCE = {  # platform -> (site: filter for Google, search page to open)
    "Blinkit": ("blinkit.com", "https://blinkit.com/s/?q={}"),
    "Zepto": ("zepto.com", "https://www.zepto.com/search?query={}"),
    "Flipkart Minutes": ("flipkart.com", "https://www.flipkart.com/search?q={}&marketplace=HYPERLOCAL"),
    "Amazon Now": ("amazon.in", "https://www.amazon.in/s?k={}"),
    "BigBasket": ("bigbasket.com", "https://www.bigbasket.com/ps/?q={}"),
}


def serp_prices(item):
    """Each platform's indexed product page price via Scrapingdog Google search (site:).
    shortcut: Google's cached page price, not your pincode's live price; live price needs that app's login."""
    with ThreadPoolExecutor(len(QUICK_COMMERCE)) as ex:
        hits = {p: ex.submit(sources.google, f"site:{site} {item}") for p, (site, _) in QUICK_COMMERCE.items()}
        hits = {p: [{"title": x.get("title"), "snippet": x.get("snippet"), "link": x.get("link")} for x in f.result()[:4]]
                for p, f in hits.items()}
    picked = sources.llm_json(
        f'Shopper wants "{item}". For each platform pick the result that is that product (same brand and size '
        'if given) and its selling price in rupees from the title/snippet. JSON object '
        '{platform: {"i": result index, "name": product, "price": number}}; omit a platform with no match or no price.\n'
        + json.dumps(hits, ensure_ascii=False)) or {}
    rows = []
    for p, (_, search) in QUICK_COMMERCE.items():
        got = picked.get(p) if isinstance(picked, dict) else None
        res = hits[p]
        if isinstance(got, dict) and isinstance(got.get("price"), (int, float)):
            i = got.get("i") if isinstance(got.get("i"), int) and got["i"] < len(res) else 0
            rows.append({"platform": p, "item": got.get("name") or res[i]["title"], "item_price": float(got["price"]),
                         "total": float(got["price"]), "estimate": True, "link": res[i]["link"],
                         "note": "listed price; delivery/handling extra" + (" (Flipkart price; Minutes may differ)" if p.startswith("Flipkart") else "")})
        else:
            rows.append({"platform": p, "item": item, "item_price": None, "total": None, "estimate": True,
                         "link": search.format(quote_plus(item)), "note": "no listed price found, open to check"})
    return rows


def grocery(uid, item):
    with ThreadPoolExecutor(2) as ex:
        im = ex.submit(_safe, instamart, uid, item)
        qc = ex.submit(_safe, serp_prices, item)
        (im_rows, im_err), (qc_rows, qc_err) = im.result(), qc.result()
    rows = im_rows[:2] + qc_rows
    rows.sort(key=lambda r: (r["total"] is None, r["total"] or 0))
    return {"rows": rows, "errors": {k: v for k, v in {"Instamart": im_err, "Quick commerce": qc_err}.items() if v},
            "coupons": {}}


def order(uid, o, confirm):
    """Build the cart (preview) or place it. Payment is cash on delivery only, never auto-paid online."""
    if o["platform"] == "swiggy":
        mcp = MCP("food", store.get_token(uid, "food")[0])
        if not confirm:
            mcp.tool("update_food_cart", restaurantId=o["restaurantId"], addressId=o["addressId"],
                     cartItems=[{"menu_item_id": o["itemId"], "quantity": 1}])
            return {"cart": mcp.tool("get_food_cart", addressId=o["addressId"])}
        return {"placed": mcp.tool("place_food_order", addressId=o["addressId"], paymentMethod="Cash")}
    if o["platform"] == "instamart":
        mcp = MCP("im", store.get_token(uid, "im")[0])
        if not confirm:
            mcp.tool("update_cart", selectedAddressId=o["addressId"], items=[{"spinId": o["spinId"], "quantity": 1}])
            return {"cart": mcp.tool("get_cart")}
        return {"placed": mcp.tool("checkout", addressId=o["addressId"], paymentMethod="COD")}
    raise ValueError("unknown platform")
