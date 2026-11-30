"""API + the built web app (web/out). Run: python app.py  ->  http://localhost:8765"""
import os
from pathlib import Path

from dotenv import load_dotenv

ENV = Path(__file__).parent.parent / ".env"
load_dotenv(ENV)
if not os.environ.get("APP_SECRET"):  # first run: make the key that encrypts stored logins
    from cryptography.fernet import Fernet
    os.environ["APP_SECRET"] = Fernet.generate_key().decode()
    with open(ENV, "a") as f:
        f.write(f"\nAPP_SECRET={os.environ['APP_SECRET']}\n")

import json  # noqa: E402
from html import escape  # noqa: E402

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from fastapi import Body, Cookie, FastAPI, HTTPException, Response  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import HTMLResponse, RedirectResponse, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402

import compare  # noqa: E402
import learn  # noqa: E402
import store  # noqa: E402
import auth  # noqa: E402
from mcp import MCP, MCPError, URLS  # noqa: E402

app = FastAPI()
WEB = Path(__file__).parent.parent / "web" / "out"
# after an account connects, go back to the page: the built app here, or `next dev` while developing
FRONTEND = os.environ.get("FRONTEND_URL", "/")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


def _uid(sid):
    uid = store.unsign(sid) if sid else None
    if uid is None:
        raise HTTPException(401, "log in first")
    return uid


@app.post("/api/login")
def login(resp: Response, name: str = Body(embed=True)):
    name = name.strip()[:40]
    if not name:
        raise HTTPException(400, "name required")
    resp.set_cookie("sid", store.sign(store.user_id(name)), httponly=True, samesite="lax")
    return {"name": name}


@app.get("/api/me")
def me(sid: str | None = Cookie(None)):
    uid = _uid(sid)
    return {"connected": {v: bool(store.get_token(uid, v)[0]) for v in URLS},
            "profile": store.profile(uid), "budget": learn.budget_status(uid)}


@app.post("/api/profile")
def save_profile(diet: str = Body("any", embed=True), budget: int | None = Body(None, embed=True),
                 sid: str | None = Cookie(None)):
    if diet not in ("any", "veg"):
        raise HTTPException(400, "diet must be any or veg")
    if budget is not None and not 0 < budget <= 1_000_000:
        raise HTTPException(400, "budget must be between ₹1 and ₹10,00,000")
    return store.profile(_uid(sid), diet, budget, save=True)


@app.get("/api/foryou")
def for_you(sid: str | None = Cookie(None)):
    uid = _uid(sid)
    return {"searches": learn.for_you(uid), "idea": learn.idea(uid)}


@app.get("/api/recent")
def recent(sid: str | None = Cookie(None)):
    return {"recent": learn.recent(_uid(sid))}


@app.get("/api/coupons")
def todays_coupons(sid: str | None = Cookie(None)):
    _uid(sid)
    return {p: compare.coupons(p) for p in ("Swiggy", "Zomato")}


@app.post("/api/event")
def event(kind: str = Body(embed=True), platform: str = Body("", embed=True), item: str = Body("", embed=True),
          restaurant: str = Body("", embed=True), sid: str | None = Cookie(None)):
    """The user opened an option in another app: a weaker signal than an order, still worth learning."""
    if kind != "open":
        raise HTTPException(400, "only open events are logged here")
    store.log(_uid(sid), "open", platform, item, restaurant)
    return {"ok": True}


@app.get("/connect/{vertical}")
def connect(vertical: str, sid: str | None = Cookie(None)):
    """swiggy = Food then Instamart in one go (separate MCP servers, separate tokens); zomato; or one vertical."""
    first, then = {"swiggy": ("food", "im")}.get(vertical, (vertical, None))
    if first not in URLS:
        raise HTTPException(404)
    try:
        return RedirectResponse(auth.login_url(_uid(sid), first, then))
    except RuntimeError as e:  # e.g. Zomato refusing our app until they approve access
        return HTMLResponse(f"<p>{escape(str(e))}</p><p><a href='{FRONTEND}'>Back</a></p>", 502)


@app.get("/callback")
def callback(code: str = "", state: str = "", error: str = ""):
    try:
        if error or not code:
            raise ValueError(error or "no code")
        then = auth.callback(code, state)
        if then:
            return RedirectResponse(f"/connect/{then}")
    except (KeyError, ValueError, httpx.HTTPError) as e:
        return HTMLResponse(f"<p>Login failed: {escape(str(e))}. <a href='{FRONTEND}'>Back</a></p>", 400)
    return RedirectResponse(FRONTEND)


def _with_refresh(uid, fn):
    try:
        return fn()
    except MCPError as e:
        if not e.auth:
            raise HTTPException(502, str(e))
        if not any(auth.refresh(uid, v) for v in URLS if store.get_token(uid, v)[0]):
            raise HTTPException(401, "login expired, reconnect")
        return fn()


@app.get("/api/compare")
def compare_api(q: str, kind: str = "food", area: str = "", city: str = "Jaipur",
                lat: float = 26.8549, lng: float = 75.8243, sid: str | None = Cookie(None)):
    """Server-sent events: one `lane` event per platform as it answers, then `coupons`, then `done`."""
    uid = _uid(sid)
    q = q.strip()[:80]
    if not q:
        raise HTTPException(400, "what are you looking for?")
    events = (f"data: {json.dumps(e, ensure_ascii=False)}\n\n"
              for e in compare.stream(uid, kind, q, area.strip()[:60], city.strip()[:40], lat, lng))
    return StreamingResponse(events, media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


@app.post("/api/order")
def order(o: dict = Body(embed=True), confirm: bool = Body(False, embed=True), sid: str | None = Cookie(None)):
    uid = _uid(sid)
    res = _with_refresh(uid, lambda: compare.order(uid, o, confirm))
    if confirm:  # placed: counts toward the month's budget and teaches what they like
        store.log(uid, "order", o.get("platform", ""), o.get("item", ""), o.get("restaurant", ""),
                  float(o.get("amount") or 0))
    return res


@app.get("/api/tools/{vertical}")
def tools(vertical: str, sid: str | None = Cookie(None)):
    """Debug: live tool schemas, to check argument names against Swiggy's server."""
    uid = _uid(sid)
    return _with_refresh(uid, lambda: MCP(vertical, store.get_token(uid, vertical)[0]).tools())


if WEB.exists():  # mounted last so /api, /connect and /callback win
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")

if __name__ == "__main__":
    uvicorn.run(app, host="localhost", port=int(os.environ.get("PORT", 8765)))
