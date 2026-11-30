"""Minimal MCP client for Swiggy (mcp.swiggy.com/food, /im) and Zomato (mcp-server.zomato.com/mcp).

MCP Streamable HTTP: JSON-RPC 2.0 POSTs; a reply is either JSON or an SSE stream.
Tool names/args come from the live `tools/list`, not hardcoded guesses.
"""
import json

import httpx

URLS = {"food": "https://mcp.swiggy.com/food", "im": "https://mcp.swiggy.com/im",
        "zomato": "https://mcp-server.zomato.com/mcp"}
_http = httpx.Client(timeout=30)


class MCPError(Exception):
    def __init__(self, msg, auth=False):
        super().__init__(msg)
        self.auth = auth  # True -> user must reconnect


class MCP:
    def __init__(self, vertical, token):
        if not token:
            raise MCPError(f"{vertical} not connected", auth=True)
        self.url, self.token, self.n = URLS[vertical], token, 0

    def rpc(self, method, params):
        self.n += 1
        r = _http.post(self.url, json={"jsonrpc": "2.0", "id": self.n, "method": method, "params": params},
                       headers={"Authorization": f"Bearer {self.token}",
                                "Accept": "application/json, text/event-stream"})
        if r.status_code == 401:
            raise MCPError("login expired", auth=True)
        r.raise_for_status()
        body = r.text.strip()
        if not body.startswith("{"):  # SSE: the last data: line carries the response
            body = [ln[5:] for ln in body.splitlines() if ln.startswith("data:")][-1]
        msg = json.loads(body)
        if "error" in msg:
            raise MCPError(str(msg["error"]))
        return msg["result"]

    def tool(self, name, **args):
        res = self.rpc("tools/call", {"name": name, "arguments": args})
        if res.get("isError"):
            raise MCPError(f"{name}: {_text(res)}")
        if "structuredContent" in res:
            return res["structuredContent"]
        text = _text(res)
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {"text": text}

    def tools(self):
        return {t["name"]: t.get("inputSchema", {}) for t in self.rpc("tools/list", {})["tools"]}


def _text(res):
    return "".join(c.get("text", "") for c in res.get("content", []) if c.get("type") == "text")


def find(obj, key):
    """First value for `key` anywhere in a nested dict/list (Swiggy payloads nest deeply)."""
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        obj = list(obj.values())
    if isinstance(obj, list):
        for v in obj:
            got = find(v, key)
            if got is not None:
                return got
    return None


def first_list(obj):
    """The first list of dicts in a payload: search results come wrapped under varying keys."""
    if isinstance(obj, list) and obj and isinstance(obj[0], dict):
        return obj
    for v in (obj.values() if isinstance(obj, dict) else []):
        got = first_list(v)
        if got:
            return got
    return []
