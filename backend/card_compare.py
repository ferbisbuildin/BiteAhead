"""Every food card compared: the same dish on Zomato, picked up direct with a rider, or from a local place.

Runs in the background after a plan is built (today() and the nightly job both call attach), so the
plan shows at once and each card's comparison fills in when it lands.
"""
import json
import os
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

import db

_RUNNING = set()
_LOCK = threading.Lock()
_POOL = ThreadPoolExecutor(4)   # a whole day at once; Scrapingdog calls are capped separately (sources semaphore, 429 retry)
_GEO = {}


def geocode(city):
    """(lat, lng) of the city centre via open-meteo; None when unknown.
    shortcut: city centre, not the delivery address, so rider fees can be off by a few km;
    upgrade by geocoding the active Swiggy address line."""
    key = (city or "").strip().lower()
    if not key:
        return None
    if key not in _GEO:
        import daily
        try:
            g = daily._get("https://geocoding-api.open-meteo.com/v1/search?count=1&name="
                           + urllib.parse.quote(city))["results"][0]
            _GEO[key] = (g["latitude"], g["longitude"])
        except Exception as e:  # noqa: BLE001
            print(f"[compare] geocode failed for {city}: {e}")
            return None
    return _GEO[key]


def attach(conn, view):
    """Put each card's stored comparison on it (card['compare']) and start the missing ones."""
    if not view or os.environ.get("CARD_COMPARE") == "0":
        return view
    db_path = conn.execute("PRAGMA database_list").fetchone()[2]   # same DB file as the caller (tests use their own)
    if not db_path:
        return view   # in-memory DB: a background thread can't open it
    city = (view.get("profile") or {}).get("city") or ""
    if not city:
        return view   # nothing to compare against without a city
    veg = view.get("diet") in ("veg", "jain", "vegan")
    for s in view["slots"]:
        for c in s["cards"]:
            item = (c.get("items") or [{}])[0]
            if item.get("source") != "food":
                continue   # Instamart groceries are compared by the Ask search, not per card
            row = conn.execute("SELECT data FROM card_compare WHERE card_id=?", (c["id"],)).fetchone()
            c["compare"] = json.loads(row["data"]) if row else None
            if row is None:
                _start(c["id"], item, city, veg, db_path)
    return view


def _start(card_id, item, city, veg, db_path):
    with _LOCK:
        if card_id in _RUNNING:
            return
        _RUNNING.add(card_id)
    _POOL.submit(_run, card_id, item, city, veg, db_path)


def _run(card_id, item, city, veg, db_path):
    import compare_engine
    try:
        geo = geocode(city)
        if not geo:
            return
        for attempt in range(3):
            data = compare_engine.compare_card(item["name"], item.get("restaurant_name") or "",
                                               float(item.get("price") or 0), city, geo[0], geo[1], veg=veg)
            # a rate-limited part isn't "not found": try again rather than store the gap (finished parts are cached)
            if not any("429" in str(v) for k, v in data.items() if k.endswith("_error")):
                break
            time.sleep(20)
        conn = db.get_conn(db_path)
        try:
            # the card may have been rebuilt away meanwhile: then there's nothing to attach to
            if conn.execute("SELECT 1 FROM menu_card WHERE id=?", (card_id,)).fetchone():
                conn.execute("INSERT OR REPLACE INTO card_compare (card_id, data) VALUES (?,?)",
                             (card_id, json.dumps(data)))
                conn.commit()
        finally:
            conn.close()
    except Exception as e:  # noqa: BLE001 — a failed comparison leaves the card as Swiggy-only
        print(f"[compare] card {card_id} failed: {e}")
    finally:
        with _LOCK:
            _RUNNING.discard(card_id)
