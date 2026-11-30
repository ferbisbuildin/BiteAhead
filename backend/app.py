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
    return {"connected": {v: bool(store.get_token(uid, v)[0]) for v in URLS}}


@app.get("/connect/{vertical}")
def connect(vertical: str, sid: str | None = Cookie(None)):
    if vertical not in URLS:
        raise HTTPException(404)
    try:
        return RedirectResponse(auth.login_url(_uid(sid), vertical))
    except RuntimeError as e:  # e.g. Zomato refusing our app until they approve access
        return HTMLResponse(f"<p>{escape(str(e))}</p><p><a href='{FRONTEND}'>Back</a></p>", 502)


@app.get("/callback")
def callback(code: str = "", state: str = "", error: str = ""):
    try:
        if error or not code:
            raise ValueError(error or "no code")
        auth.callback(code, state)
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
    return _with_refresh(uid, lambda: compare.order(uid, o, confirm))


@app.get("/api/tools/{vertical}")
def tools(vertical: str, sid: str | None = Cookie(None)):
    """Debug: live tool schemas, to check argument names against Swiggy's server."""
    uid = _uid(sid)
    return _with_refresh(uid, lambda: MCP(vertical, store.get_token(uid, vertical)[0]).tools())


if WEB.exists():  # mounted last so /api, /connect and /callback win
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")

if __name__ == "__main__":
    uvicorn.run(app, host="localhost", port=int(os.environ.get("PORT", 8765)))
