import os
from cryptography.fernet import Fernet
os.environ["APP_SECRET"] = Fernet.generate_key().decode()
import compare, sources, store
from mcp import find, first_list

def test_courier_picks_cheaper():
    assert compare.courier(1) == ("Rapido Parcel", 33)
    assert compare.courier(10)[0] == "Rapido Parcel"

def test_road_km():
    assert 1.0 < sources.road_km(26.8549, 75.8243, 26.8457, 75.8083) < 3.0

def test_zomato_regex():
    html = '<h4 class="a">Paneer Butter Masala</h4><div><span class="b">₹1,249</span></div>'
    assert sources._ZOMATO_ITEM.findall(html) == [("Paneer Butter Masala", "1,249")]

def test_find_nested():
    assert find({"data": {"pricing": {"to_pay": 312}}}, "to_pay") == 312
    assert first_list({"data": {"items": [{"name": "x"}]}}) == [{"name": "x"}]

def test_cookie_roundtrip():
    assert store.unsign(store.sign(7)) == 7 and store.unsign("forged") is None

def test_scrapingdog_error_hides_key(monkeypatch):
    import httpx
    os.environ["SCRAPINGDOG_API_KEY"] = "SECRETKEY"
    monkeypatch.setattr(sources._http, "get", lambda url, params: httpx.Response(403, text="limit"))
    try:
        sources.google("never-cached-query-xyz")
    except sources.ScrapingdogError as e:
        assert "SECRETKEY" not in str(e)
    else:
        raise AssertionError("expected error")


def test_grocery_match_normalises_sizes():
    assert compare.match_score("amul butter 100g", "Amul Salted Butter 100 gm") == (1, 1)
    assert compare.match_score("amul butter 100g", "Peanut Butter Creamy 100 Gm") is None
    assert compare.match_score("amul butter 100g", "Amul Butter Cookies 200 g")[0] == -1
    # same size unknown: the butter beats the cookies on the head-noun check
    assert compare.match_score("amul butter", "Amul Unsalted Butter")[1] < compare.match_score("amul butter", "Amul Butter Cookies")[1]


def test_pick_prefers_match_then_stock_then_price():
    rows = [{"item": "Amul Butter", "qty": "100 g", "total": 60, "in_stock": False},
            {"item": "Amul Butter", "qty": "100 g", "total": 62, "in_stock": True},
            {"item": "Amul Cheese Slices", "qty": "100 g", "total": 10},
            {"item": "Amul Fresh Butter Cookies", "qty": "200 g", "total": 5}]
    got = compare.pick("amul butter 100g", rows)
    assert [r["total"] for r in got] == [62, 60]


def test_same_place_tolerates_spelling_and_branches():
    assert compare.same_place("Shri Radha Govind Pavitra Bhojnalaya, MI Road", "Shri Radha Govind Pavitra Bhojanalaya")
    assert compare.same_place("Kebabs & Curries Company, Bani Park", "Kebabs and Curries Company - World Trade Park")
    assert not compare.same_place("Masala Wok, Malviya Nagar", "Masala Ministry")


def test_best_offer_respects_terms(monkeypatch):
    monkeypatch.setattr(compare, "coupons", lambda p: [
        {"code": "BIG", "pct": 60, "flat": 0, "max": 120, "min_order": 159, "new_users_only": False},
        {"code": "NEW", "pct": 80, "flat": 0, "max": 300, "min_order": 0, "new_users_only": True},
        {"code": "FLAT", "pct": 0, "flat": 75, "max": 0, "min_order": 0, "new_users_only": False}])
    assert compare.best_offer("Zomato", 250) == ("BIG", 120)    # 60% of 250 capped at 120
    assert compare.best_offer("Zomato", 100) == ("FLAT", 50)    # below BIG's minimum; capped at half
    assert compare.best_offer("Zomato", 250, new_user=True) == ("NEW", 125)
