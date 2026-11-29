"""API + the single page. Run: python app.py  ->  http://localhost:8765"""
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

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from fastapi import Body, Cookie, FastAPI, HTTPException, Response  # noqa: E402
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse  # noqa: E402

import compare  # noqa: E402
import store  # noqa: E402
import auth  # noqa: E402
from mcp import MCP, MCPError, URLS  # noqa: E402

app = FastAPI()
WEB = Path(__file__).parent.parent / "web"


def _uid(sid):
    uid = store.unsign(sid) if sid else None
    if uid is None:
        raise HTTPException(401, "log in first")
    return uid


@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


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
        return HTMLResponse(f"<p>{e}</p><p><a href='/'>Back</a></p>", 502)


@app.get("/callback")
def callback(code: str = "", state: str = "", error: str = ""):
    try:
        if error or not code:
            raise ValueError(error or "no code")
        auth.callback(code, state)
    except (KeyError, ValueError, httpx.HTTPError) as e:
        return HTMLResponse(f"<p>Login failed: {e}. <a href='/'>Back</a></p>", 400)
    return RedirectResponse("/")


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
    uid = _uid(sid)
    if kind == "grocery":
        return compare.grocery(uid, q)
    return compare.food(uid, q, area, city, lat, lng)


@app.post("/api/order")
def order(o: dict = Body(embed=True), confirm: bool = Body(False, embed=True), sid: str | None = Cookie(None)):
    uid = _uid(sid)
    return _with_refresh(uid, lambda: compare.order(uid, o, confirm))


@app.get("/api/tools/{vertical}")
def tools(vertical: str, sid: str | None = Cookie(None)):
    """Debug: live tool schemas, to check argument names against Swiggy's server."""
    uid = _uid(sid)
    return _with_refresh(uid, lambda: MCP(vertical, store.get_token(uid, vertical)[0]).tools())


if __name__ == "__main__":
    uvicorn.run(app, host="localhost", port=int(os.environ.get("PORT", 8765)))
