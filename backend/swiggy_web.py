"""Swiggy menus through Scrapingdog: Swiggy's public dish search, fetched by Scrapingdog's scrape API.

Drop-in for the planner: SwiggyWebClient.call("search_menu", {...}) returns items in the same shape the
Swiggy MCP returned (name, price, isVeg, menu_item_id, restaurant_id, restaurant_name, rating, imageId),
so catalog_fetcher, daily and the optimizer don't change. It can't touch a Swiggy account, so carts and
orders aren't available: each card links to the restaurant on Swiggy instead (order_url).
"""
import json
import re
import urllib.parse

import sources

SEARCH = "https://www.swiggy.com/dapi/restaurants/search/v3"


class SwiggyWebError(Exception):
    pass


def _slug(s):
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


def restaurant_url(rid, name):
    """Swiggy routes restaurant pages by the trailing id; the name part is cosmetic."""
    return f"https://www.swiggy.com/restaurants/{_slug(name) or 'restaurant'}-{rid}"


def parse_search(text, veg_only=False):
    """Swiggy's search JSON -> flat items, one per dish, with its restaurant."""
    try:
        data = json.loads(text)
    except ValueError as e:
        raise SwiggyWebError("Swiggy search didn't return JSON") from e
    out = []
    groups = (((data.get("data") or {}).get("cards") or [{}])[0].get("groupedCard") or {}).get("cardGroupMap") or {}
    for c in (groups.get("DISH") or {}).get("cards") or []:
        card = (c.get("card") or {}).get("card") or {}
        r = (card.get("restaurant") or {}).get("info") or {}
        if not r.get("id"):
            continue
        open_ = (r.get("availability") or {}).get("opened", True)
        for d in card.get("dishes") or []:
            i = d.get("info") or {}
            price = (i.get("price") or i.get("defaultPrice") or 0) / 100   # paise
            veg = 1 if i.get("isVeg") else 0
            if not i.get("id") or price <= 0 or (veg_only and not veg):
                continue
            rating = ((i.get("ratings") or {}).get("aggregatedRating") or {}).get("rating") or r.get("avgRating")
            out.append({
                "menu_item_id": str(i["id"]), "name": (i.get("name") or "").strip(), "price": price,
                "isVeg": veg, "inStock": 1 if (i.get("inStock", 1) and open_) else 0,
                "restaurant_id": str(r["id"]), "restaurant_name": r.get("name") or "",
                "rating": rating, "imageId": i.get("imageId") or "",
                "order_url": restaurant_url(r["id"], r.get("name")),
            })
    return out


class SwiggyWebClient:
    """Same .call(tool, args) contract as SwiggyMCPClient, for the read-only tools the planner uses."""
    token = None
    url = "scrapingdog:swiggy"

    def __init__(self, lat=None, lng=None):
        self.lat, self.lng = lat, lng

    def call(self, tool, arguments):
        if tool == "search_menu":
            return {"items": self.search(arguments.get("query") or "", bool(arguments.get("vegFilter")))}
        if tool == "get_addresses":
            return {"addresses": []}   # no Swiggy account here; location comes from the profile's city
        raise SwiggyWebError(f"{tool} needs the Swiggy app")

    def list_tools(self):
        return {"tools": [{"name": "search_menu"}]}

    def search(self, query, veg_only=False):
        if self.lat is None:
            raise SwiggyWebError("no location yet: set your city in the profile")
        url = SEARCH + "?" + urllib.parse.urlencode({
            "lat": self.lat, "lng": self.lng, "str": query, "submitAction": "ENTER", "selectedPLTab": "DISH"})
        return parse_search(sources.scrape(url), veg_only)
