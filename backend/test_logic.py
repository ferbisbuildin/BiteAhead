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
