"""Per-user MCP login for Swiggy Food, Instamart and Zomato.

All three use OAuth 2.1 authorization code + PKCE with a public client from dynamic
registration (RFC 7591); endpoints come from each server's RFC 8414 metadata.
The redirect comes back to this backend on localhost:8765.
"""
import base64
import hashlib
import secrets
from urllib.parse import urlencode

import httpx

import store
from mcp_client import URLS

META = {"food": "https://mcp.swiggy.com/.well-known/oauth-authorization-server",
        "im": "https://mcp.swiggy.com/.well-known/oauth-authorization-server",
        "zomato": "https://mcp-server.zomato.com/.well-known/oauth-authorization-server"}
REDIRECT = "http://localhost:8765/callback"
SCOPE = "mcp:tools"
_pending = {}  # shortcut: in-memory login state, lost on restart (user just retries the login)


def _meta(v):
    return httpx.get(META[v], timeout=20).json()


def _client(v, meta):
    key = "client:" + meta["issuer"]  # one registration per auth server (food and im share Swiggy's)
    cid = store.kv(key)
    if not cid:
        r = httpx.post(meta["registration_endpoint"], timeout=20, json={
            "client_name": "Cheapest Way", "redirect_uris": [REDIRECT],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"], "token_endpoint_auth_method": "none"})
        if r.status_code >= 400:
            raise RuntimeError(f"{v} refused app registration ({r.status_code}): {r.text[:200]}")
        cid = store.kv(key, r.json()["client_id"])
    return cid


def login_url(uid, v, then=None):
    """then: the next vertical to sign in to right after this one (Swiggy Food, then Instamart)."""
    meta = _meta(v)
    verifier = secrets.token_urlsafe(64)
    state = secrets.token_urlsafe(16)
    _pending[state] = (uid, v, verifier, then)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return meta["authorization_endpoint"] + "?" + urlencode({
        "response_type": "code", "client_id": _client(v, meta), "redirect_uri": REDIRECT, "scope": SCOPE,
        "state": state, "code_challenge": challenge, "code_challenge_method": "S256", "resource": URLS[v]})


def _token(v, **form):
    meta = _meta(v)
    r = httpx.post(meta["token_endpoint"], data={"client_id": _client(v, meta), "resource": URLS[v], **form},
                   timeout=20)
    r.raise_for_status()
    return r.json()


def callback(code, state):
    uid, v, verifier, then = _pending.pop(state)  # KeyError = forged/stale state, refused by caller
    t = _token(v, grant_type="authorization_code", code=code, redirect_uri=REDIRECT, code_verifier=verifier)
    store.save_token(uid, v, t["access_token"], t.get("refresh_token", ""))
    return then


def refresh(uid, v):
    _, rt = store.get_token(uid, v)
    if not rt:
        return None
    try:
        t = _token(v, grant_type="refresh_token", refresh_token=rt)
    except httpx.HTTPError:
        return None
    store.save_token(uid, v, t["access_token"], t.get("refresh_token") or rt)
    return t["access_token"]
