"""Scrapingdog (Google SERP, Google Maps, page scrape) + one LLM call helper."""
import hashlib
import html
import json
import math
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote_plus
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote_plus

import httpx

import store

SD = "https://api.scrapingdog.com"
_http = httpx.Client(timeout=60)


class ScrapingdogError(Exception):
    pass


CACHE_S = 6 * 3600  # repeat searches cost no credits and return instantly
# the account allows this many requests in flight; one search fans out wider than that
_slots = threading.BoundedSemaphore(int(os.environ.get("SCRAPINGDOG_CONCURRENCY", 6)))


def _sd(path, **params):
    key = f"sd:{path}:{json.dumps(params, sort_keys=True)}"
    hit = store.kv(key)
    if hit:
        t, body = hit.split("\n", 1)
        if time.time() - float(t) < CACHE_S:
            return body
    for attempt in range(5):
        with _slots:
            r = _http.get(f"{SD}/{path}", params={"api_key": os.environ["SCRAPINGDOG_API_KEY"], **params})
        if r.status_code != 429 or attempt == 4:
            break
        time.sleep(2 ** (attempt + 1))  # "too many requests": back off 2, 4, 8, 16s for a slot to free up
    if r.status_code >= 400:  # own message: httpx's includes the URL, which carries the API key
        raise ScrapingdogError(f"Scrapingdog {path} {r.status_code}: {r.text[:160]}")
    store.kv(key, f"{time.time()}\n{r.text}")
    return r.text


def google(query):
    return json.loads(_sd("google", query=query, country="in")).get("organic_results", [])


def maps(query, lat, lng):
    return json.loads(_sd("google_maps", query=query, ll=f"@{lat},{lng},14z")).get("search_results", [])


def scrape(url, dynamic=False):
    return _sd("scrape", url=url, dynamic=str(dynamic).lower())


def reviews(data_id, n=2):
    """Latest Google Maps reviews for a place: [{rating, text, when}]."""
    if not data_id:
        return []
    try:
        got = json.loads(_sd("google_maps/reviews", data_id=data_id)).get("reviews_results", [])
    except ScrapingdogError:
        return []
    return [{"rating": r.get("rating"), "when": r.get("date"),
             "text": html.unescape(re.sub(r"<br>|\s+", " ", r.get("snippet") or "")).strip()[:180]}
            for r in got if r.get("snippet")][:n]


# ---- dedicated e-commerce scrapers (structured JSON, location-aware where the API allows) ----
def _products(path, key, retries=2, **params):
    for attempt in range(retries):
        try:
            return json.loads(_sd(path, **params)).get(key) or []
        except ScrapingdogError:  # Instamart's API intermittently answers 400 "try again"
            if attempt == retries - 1:
                raise
    return []


def instamart_search(q, lat, lng):
    return _products("swiggy/instamart/search", "products", query=q, lat=lat, lng=lng)


def blinkit_search(q, lat, lng):
    return _products("blinkit/search", "products", query=q, lat=lat, lon=lng)


def flipkart_search(q):
    return _products("flipkart/search", "search_results", url=f"https://www.flipkart.com/search?q={quote_plus(q)}")


def amazon_search(q):
    return _products("amazon/search", "results", query=q, domain="in", country="in", page=1)


# ---- Zomato (public menu pages) ----
_ZOMATO_ITEM = re.compile(r"<h4[^>]*>([^<]{2,120})</h4>.{0,400}?₹\s?(\d[\d,]*)", re.S)


def _zomato_state_items(body):
    """Menu items from the page's embedded app state: [(name, price, image)]. Empty if the page changes shape."""
    m = re.search(r'window\.__PRELOADED_STATE__ = JSON\.parse\((".*?")\);', body, re.S)
    if not m:
        return []
    try:
        state = json.loads(json.loads(m.group(1)))
    except ValueError:
        return []
    out, stack = [], [state]
    while stack:
        o = stack.pop()
        if isinstance(o, dict):
            if "name" in o and "item_image_url" in o:
                price = o.get("display_price") or o.get("min_price") or o.get("price")
                if price:
                    out.append((html.unescape(o["name"]).strip(), int(price), o.get("item_image_url") or None))
            stack.extend(o.values())
        elif isinstance(o, list):
            stack.extend(o)
    return out


def zomato_menus(dish, area, city, limit=5):
    """[{restaurant, url, items:[(name, price, image)]}] for Zomato restaurants that serve this dish:
    Google's picks near the area first, then Zomato's own city-wide page for the dish."""
    slug = re.sub(r"[^a-z0-9]+", "-", city.lower()).strip("-")
    with ThreadPoolExecutor(2) as ex:
        near = ex.submit(google, f"site:zomato.com {city} {area} {dish} order online")
        dish_page = ex.submit(scrape, f"https://www.zomato.com/{slug}/delivery/dish-{re.sub(r'[^a-z0-9]+', '-', dish.lower()).strip('-')}")
        links = [x.get("link", "") for x in near.result()]
        try:
            links += ["https://www.zomato.com" + u for u in re.findall(rf"/{slug}/[a-z0-9-]+/order", dish_page.result())]
        except ScrapingdogError:  # no dish page for unusual dishes; Google's picks still count
            pass
    pages = list(dict.fromkeys(u for u in links if ZOMATO_ORDER.match(u)))[:limit]
    with ThreadPoolExecutor(limit) as ex:
        return [m for m in ex.map(zomato_menu, pages) if m["items"]]


ZOMATO_ORDER = re.compile(r"https://www\.zomato\.com/[^/]+/[^/]+/order$")


def zomato_menu(url):
    """One Zomato restaurant's /order page: {restaurant, url, items:[(name, price, image)]}."""
    body = scrape(url)
    items = _zomato_state_items(body) or [
        (html.unescape(n).strip(), int(p.replace(",", "")), None) for n, p in _ZOMATO_ITEM.findall(body)]
    title = re.search(r'og:title" content="([^"]+?) order online', body)
    name = html.unescape(title.group(1)).strip() if title else url.split("/")[4]
    return {"restaurant": name, "url": url, "items": items}


_ZOMATO_PAGE = re.compile(r"(https://www\.zomato\.com/[a-z-]+/[a-z0-9-]+)(?:/[a-z]+)?/?(?:\?.*)?$")


def zomato_restaurant(name, city):
    """The Zomato /order page of a restaurant known by name (e.g. from Swiggy), or None.
    Plain queries: quoted ones come back as opaque google.com/url redirects with no Zomato link."""
    keys = {re.sub(r"[^a-z0-9]", "", name.lower().replace("&", v)) for v in ("", "and")}
    for q in (f"site:zomato.com {name} {city}", f"{name} {city} zomato order online"):
        for x in google(q):
            m = _ZOMATO_PAGE.match(x.get("link", ""))
            slug = m and re.sub(r"[^a-z0-9]", "", m.group(1).rsplit("/", 1)[1])
            if slug and any(k and slug.startswith(k) for k in keys):  # the page is this restaurant, any branch
                return m.group(1) + "/order"
            # wrapped google.com/url links: Zomato titles read "<name>, <area>, <city>" and URLs are those slugged
            t = re.sub(r"^(menu of|order online from)\s+", "", (x.get("title") or "").split(" - ")[0], flags=re.I)
            parts = [p.strip() for p in t.split(",")]
            if "zomato" in (x.get("displayed_link") or "") and len(parts) >= 2 and any(
                    k and re.sub(r"[^a-z0-9]", "", parts[0].lower().replace("&", v)) == k for k in keys for v in ("", "and")):
                slugify = lambda v: re.sub(r"[^a-z0-9]+", "-", v.lower().replace("&", "")).strip("-")
                return f"https://www.zomato.com/{slugify(city)}/{slugify(parts[0])}-{slugify(parts[1])}/order"
    return None


def big_photo(url):
    """Google Maps thumbnails come at ~150px; the same URL serves any size."""
    return re.sub(r"=w\d+-h\d+", "=w800-h600", url) if url else url


# ---- geo ----
def road_km(lat1, lng1, lat2, lng2):
    """Haversine x1.3: a typical city road/straight-line ratio."""
    p = math.pi / 180
    a = (math.sin((lat2 - lat1) * p / 2) ** 2
         + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lng2 - lng1) * p / 2) ** 2)
    return round(2 * 6371 * math.asin(math.sqrt(a)) * 1.3, 1)


# ---- LLM (Gemini via its OpenAI-compatible endpoint; OpenRouter free model as fallback) ----
_GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
# Each Gemini model has its own free daily quota (2.5-flash allows only 20 a day), so walk down the list.
_LLMS = [("GROQ_API_KEY", "https://api.groq.com/openai/v1/chat/completions", "llama-3.3-70b-versatile")] + [
    ("GEMINI_API_KEY", _GEMINI, m) for m in
         ("gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemma-4-31b-it",
          "gemini-flash-latest", "gemini-2.5-flash")] + [
    ("OPENROUTER_API_KEY", "https://openrouter.ai/api/v1/chat/completions", "meta-llama/llama-3.3-70b-instruct:free"),
]


def llm_json(prompt):
    """Ask for JSON, return the parsed value, or None if every provider fails.
    Answers are cached a day by prompt: the same menu and question never pays for a second call."""
    key = "llm:" + hashlib.sha256(prompt.encode()).hexdigest()
    hit = store.kv(key)
    if hit:
        t, body = hit.split("\n", 1)
        if time.time() - float(t) < 86400:
            return json.loads(body)
    got = _llm_json(prompt)
    if got is not None:
        store.kv(key, f"{time.time()}\n{json.dumps(got)}")
    return got


def _llm_json(prompt):
    for env, url, model in _LLMS:
        if not os.environ.get(env):
            continue
        try:
            r = _http.post(url, headers={"Authorization": f"Bearer {os.environ[env]}"}, json={
                "model": model, "messages": [{"role": "user", "content": prompt + "\nReply with JSON only."}]})
            r.raise_for_status()
            text = r.json()["choices"][0]["message"]["content"]
            return json.loads(re.search(r"[\[{].*[\]}]", text, re.S).group(0))
        except Exception:  # try next provider
            continue
    return None


def same_dish(dish, names, veg=False):
    """Indices of names that are the dish the user asked for (LLM; word-overlap fallback)."""
    if not names:
        return []
    got = llm_json(f'User wants: "{dish}". Which of these menu items are that dish (combos that '
                   f'include it count only if it is the main item)?'
                   + (" The user is vegetarian: leave out anything with meat, chicken, fish or egg." if veg else "")
                   + ' Return a JSON list of indices.\n'
                   + "\n".join(f"{i}: {n}" for i, n in enumerate(names)))
    got = [i for i in got if isinstance(i, int) and 0 <= i < len(names)] if isinstance(got, list) else []
    if got:
        return got
    words = set(dish.lower().split())
    return [i for i, n in enumerate(names) if words <= set(n.lower().split())]


def coupons(platform):
    """Today's public coupon codes for a platform, from Google results, with their terms read out so the
    best one can be applied to a price: [{code, offer, pct, flat, max, min_order, new_users_only}]."""
    res = google(f"{platform} coupon code today")[:8]
    got = llm_json(
        f"From these search results list coupon codes for {platform}. For each give the terms as numbers: "
        '"pct" percent off (0 if flat), "flat" rupees off (0 if percent), "max" the discount cap in rupees '
        '(0 if none stated), "min_order" minimum order in rupees (0 if none), "new_users_only" true if it is '
        'for first orders or new users, false otherwise. Skip anything without a real code or tied to a bank/card. '
        'JSON list of {"code","offer","pct","flat","max","min_order","new_users_only"}.\n'
        + "\n".join(f"- {x.get('title')}: {x.get('snippet')}" for x in res))

    def num(v):
        try:
            return max(0.0, float(v or 0))
        except (TypeError, ValueError):
            return 0.0

    return [{"code": str(c["code"])[:24], "offer": str(c.get("offer") or "")[:80], "pct": min(num(c.get("pct")), 100),
             "flat": num(c.get("flat")), "max": num(c.get("max")), "min_order": num(c.get("min_order")),
             "new_users_only": bool(c.get("new_users_only"))}
            for c in (got if isinstance(got, list) else []) if isinstance(c, dict) and c.get("code")]
