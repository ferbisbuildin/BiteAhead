"""Scrapingdog (Google SERP, Google Maps, page scrape) + one LLM call helper."""
import html
import json
import math
import os
import re
import time

import httpx

import store

SD = "https://api.scrapingdog.com"
_http = httpx.Client(timeout=60)


class ScrapingdogError(Exception):
    pass


CACHE_S = 6 * 3600  # repeat searches cost no credits and return instantly


def _sd(path, **params):
    key = f"sd:{path}:{json.dumps(params, sort_keys=True)}"
    hit = store.kv(key)
    if hit:
        t, body = hit.split("\n", 1)
        if time.time() - float(t) < CACHE_S:
            return body
    r = _http.get(f"{SD}/{path}", params={"api_key": os.environ["SCRAPINGDOG_API_KEY"], **params})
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


# ---- Zomato (public menu pages) ----
_ZOMATO_ITEM = re.compile(r"<h4[^>]*>([^<]{2,120})</h4>.{0,400}?₹\s?(\d[\d,]*)", re.S)


def zomato_menus(dish, area, city, limit=2):
    """[{restaurant, url, items:[(name, price)]}] for Zomato /order pages Google ranks for this dish."""
    links = [x.get("link", "") for x in google(f"site:zomato.com {city} {area} {dish} order online")]
    pages = [u for u in links if re.match(r"https://www\.zomato\.com/[^/]+/[^/]+/order$", u)][:limit]
    out = []
    for url in pages:
        body = scrape(url)
        items = [(html.unescape(n).strip(), int(p.replace(",", ""))) for n, p in _ZOMATO_ITEM.findall(body)]
        title = re.search(r'og:title" content="([^"]+?) order online', body)
        name = html.unescape(title.group(1)).strip() if title else url.split("/")[4]
        out.append({"restaurant": name, "url": url, "items": items})
    return out


# ---- geo ----
def road_km(lat1, lng1, lat2, lng2):
    """Haversine x1.3: a typical city road/straight-line ratio."""
    p = math.pi / 180
    a = (math.sin((lat2 - lat1) * p / 2) ** 2
         + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lng2 - lng1) * p / 2) ** 2)
    return round(2 * 6371 * math.asin(math.sqrt(a)) * 1.3, 1)


# ---- LLM (Gemini via its OpenAI-compatible endpoint; OpenRouter free model as fallback) ----
_LLMS = [
    ("GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "gemini-2.5-flash"),
    ("OPENROUTER_API_KEY", "https://openrouter.ai/api/v1/chat/completions", "meta-llama/llama-3.3-70b-instruct:free"),
]


def llm_json(prompt):
    """Ask for JSON, return the parsed value, or None if every provider fails."""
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


def same_dish(dish, names):
    """Indices of names that are the dish the user asked for (LLM; word-overlap fallback)."""
    if not names:
        return []
    got = llm_json(f'User wants: "{dish}". Which of these menu items are that dish (combos that '
                   f'include it count only if it is the main item)? Return a JSON list of indices.\n'
                   + "\n".join(f"{i}: {n}" for i, n in enumerate(names)))
    got = [i for i in got if isinstance(i, int) and 0 <= i < len(names)] if isinstance(got, list) else []
    if got:
        return got
    words = set(dish.lower().split())
    return [i for i, n in enumerate(names) if words <= set(n.lower().split())]


def coupons(platform):
    """Today's public coupon codes for a platform, from Google results."""
    res = google(f"{platform} coupon code today")[:8]
    got = llm_json(f"From these search results list coupon codes for {platform} with what each gives. "
                   'JSON list of {"code":..., "offer":...}; skip anything without a real code.\n'
                   + "\n".join(f"- {x.get('title')}: {x.get('snippet')}" for x in res))
    return got if isinstance(got, list) else []
