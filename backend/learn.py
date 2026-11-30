"""Self-learning from what the user does: searches, opens and orders, fading with a 14-day half-life.

Used three ways: a "Your usual" badge on options that match past choices, "For you" quick searches,
and one daily idea card built from what they keep buying.
"""
import json
import math
import time
from collections import Counter

import sources
import store

HALF_LIFE_DAYS = 14
KIND_WEIGHT = {"search": 1, "open": 2, "order": 5}


def _decay(ts):
    return 0.5 ** ((time.time() - ts) / 86400 / HALF_LIFE_DAYS)


def weights(uid):
    """{"rest:<name>": w, "item:<name>": w, "q:<food|grocery>:<query>": w} from the last 90 days."""
    w = Counter()
    for ts, kind, platform, item, restaurant, _ in store.events(uid):
        if kind not in KIND_WEIGHT:  # "result" rows record what we found, not what the user chose
            continue
        k = KIND_WEIGHT[kind] * _decay(ts)
        if kind == "search":
            w[f"q:{platform}:{item.lower()}"] += k  # platform holds the search kind for search events
        else:
            if restaurant:
                w[f"rest:{restaurant.lower()}"] += k
            if item:
                w[f"item:{item.lower()}"] += k
    return w


def mark_usual(uid, rows):
    """Flag rows the user has opened or ordered before (same item, or same restaurant)."""
    w = weights(uid)
    for r in rows:
        score = w.get(f"item:{(r.get('item') or '').lower()}", 0) + w.get(f"rest:{(r.get('restaurant') or '').lower()}", 0)
        if score >= KIND_WEIGHT["open"] * 0.5:  # at least one recent open, or an older order
            r["usual"] = True
    return rows


def for_you(uid, n=6):
    """Most-weighted past searches: [{"kind", "q"}], for one-tap repeat searches."""
    w = weights(uid)
    top = sorted(((v, k) for k, v in w.items() if k.startswith("q:")), reverse=True)[:n]
    return [{"kind": k.split(":", 2)[1], "q": k.split(":", 2)[2]} for _, k in top]


def idea(uid):
    """One suggestion from habits, e.g. eggs bought often -> "Masala omelette: add onion and tomato".
    Cached per user per day: it only changes when habits do."""
    key = f"idea:{uid}:{time.strftime('%Y-%m-%d')}"
    hit = store.kv(key)
    if hit:
        return json.loads(hit)
    w = weights(uid)
    habits = [k.split(":", 1)[1] for k, _ in sorted(w.items(), key=lambda x: -x[1])
              if k.startswith(("item:", "q:"))][:8]
    habits = [h.split(":", 1)[-1] for h in habits]
    if len(habits) < 2:
        return None
    diet = store.profile(uid)["diet"]
    got = sources.llm_json(
        "An Indian user often searches for or orders: " + ", ".join(habits)
        + f". Diet: {diet}. Suggest ONE simple thing they could cook at home today mostly from these, "
        'and the 1-3 grocery items to add. JSON {"title": "...", "why": "one short sentence", '
        '"items": ["item to buy", ...]}. Keep item names searchable (brand optional, with size).')
    if not (isinstance(got, dict) and got.get("title") and isinstance(got.get("items"), list)):
        return None
    got = {"title": str(got["title"])[:60], "why": str(got.get("why", ""))[:140], "items": [str(i)[:40] for i in got["items"][:3]]}
    store.kv(key, json.dumps(got))
    return got


def recent(uid, n=6):
    """Last comparisons, newest first, one per query: what was searched, where it was cheapest and for how much."""
    out, seen = [], set()
    for ts, kind, platform, q, search_kind, amount in store.events(uid, days=30):
        if kind != "result" or (search_kind, q.lower()) in seen:
            continue
        seen.add((search_kind, q.lower()))
        extra = json.loads(store.kv(f"result:{uid}:{search_kind}:{q.lower()}") or "{}")
        out.append({"q": q, "kind": search_kind, "platform": platform, "total": amount, "when": ts,
                    "image": extra.get("image"), "worst": extra.get("worst")})
        if len(out) == n:
            break
    return out


def budget_status(uid):
    p = store.profile(uid)
    spent = store.month_spend(uid)
    return {"budget": p["budget"], "spent": round(spent), "left": None if not p["budget"] else round(p["budget"] - spent),
            "days_left": _days_left()}


def _days_left():
    t = time.localtime()
    nxt = time.mktime((t.tm_year + (t.tm_mon == 12), t.tm_mon % 12 + 1, 1, 0, 0, 0, 0, 0, -1))
    return max(1, math.ceil((nxt - time.time()) / 86400))
