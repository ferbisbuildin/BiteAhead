import os
from cryptography.fernet import Fernet
os.environ["APP_SECRET"] = Fernet.generate_key().decode()
import compare_engine as compare, sources, store
from mcp_client import find, first_list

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


def test_zomato_restaurant_rebuilds_wrapped_links(monkeypatch):
    monkeypatch.setattr(sources, "google", lambda q: [
        {"title": "Chinese Wok, Malviya Nagar, Jaipur - Zomato", "link": "https://www.zomato.com/jaipur/chinese-wok-malviya-nagar", "displayed_link": "https://www.zomato.com"},
        {"title": "Menu of Kebabs & Curries Company, Bani Park, Jaipur - Zomato", "link": "https://www.google.com/url?x", "displayed_link": "https://www.zomato.com › Jaipur"}])
    assert sources.zomato_restaurant("Kebabs & Curries Company", "Jaipur") == "https://www.zomato.com/jaipur/kebabs-curries-company-bani-park/order"
    assert sources.zomato_restaurant("Masala Wok", "Jaipur") is None   # never the wrong restaurant


def test_order_executor_keeps_best_coupon_applied():
    from order_executor import OrderExecutor
    bills = {"BIG": (150, 120), "SMALL": (230, 40)}
    calls = []

    class Fake:
        def call(self, tool, args):
            calls.append((tool, args.get("couponCode")))
            if tool == "fetch_food_coupons":
                return {"data": {"coupon_sections": [{"coupons": [
                    {"id": "SMALL", "applicable": True}, {"id": "BIG", "applicable": True},
                    {"id": "NOPE", "applicable": False}]}]}}
            pay, off = bills[args["couponCode"]]
            return {"data": {"pricing": {"to_pay": pay}, "offers": {"coupon_discount": off}}}

    ex = OrderExecutor(mode="mcp", mcp_client=Fake(), address_id="a")
    assert ex._best_coupon("r", "a", 270) == ("BIG", 150, 120.0)
    assert calls[-1] == ("apply_food_coupon", "BIG")          # best one left applied
    assert ("apply_food_coupon", "NOPE") not in calls


def test_order_executor_coupon_failure_keeps_cart():
    from order_executor import OrderExecutor

    class Down:
        def call(self, tool, args):
            raise RuntimeError("coupons down")

    assert OrderExecutor(mode="mcp", mcp_client=Down(), address_id="a")._best_coupon("r", "a", 270) == (None, 270, 0)


def test_plain_dish_strips_sizes_and_brackets():
    assert compare.plain_dish("Paneer Tikka Pizza [7 inch]") == "Paneer Tikka Pizza"
    assert compare.plain_dish("Benne Masala Dosa (2pcs)") == "Benne Masala Dosa"
    assert compare.plain_dish("Jain chole poori combo") == "Jain chole poori"


def test_zomato_same_place_picks_same_portion(monkeypatch):
    menu = {"restaurant": "Punjabi Tadka", "url": "u",
            "items": [("Dal Tadka Combo", 395, None), ("Dal Tadka", 150, None)]}
    monkeypatch.setattr(compare.sources, "same_dish", lambda d, names, veg=False: list(range(len(names))))
    monkeypatch.setattr(compare, "best_offer", lambda p, a: (None, 0))
    assert compare._zomato_row(menu, "Dal Tadka", True, False, menu_price=140)["item"] == "Dal Tadka"
    only_combo = {**menu, "items": [("Dal Tadka Combo", 395, None)]}
    assert compare._zomato_row(only_combo, "Dal Tadka", True, False, menu_price=140) is None


def test_swiggy_cooldown_stops_calls_after_429(monkeypatch):
    import io, urllib.error, swiggy_mcp
    swiggy_mcp._COOL.clear()
    hits = []

    def refuse(req, timeout=None):
        hits.append(1)
        raise urllib.error.HTTPError(req.full_url, 429, "busy", {"Retry-After": "120"}, io.BytesIO(b""))

    monkeypatch.setattr(swiggy_mcp.urllib.request, "urlopen", refuse)
    monkeypatch.setattr(swiggy_mcp, "token_expired", lambda t: False)
    c = swiggy_mcp.SwiggyMCPClient(token="t", url="https://x/food")
    for _ in range(5):
        try:
            c.call("search_menu", {})
        except swiggy_mcp.SwiggyMCPError as e:
            assert "429" in str(e)
    assert len(hits) == 1                        # the other four never reached Swiggy
    assert 100 < swiggy_mcp.cooldown_left("https://x/food") <= 120
    assert swiggy_mcp.cooldown_left("https://x/im") == 0   # Instamart has its own limit
    swiggy_mcp._COOL.clear()
