# BiteAhead

Type a dish or a grocery item and see the cheapest way to get it, with every app side by side:
Swiggy (real bill via Swiggy MCP), Zomato, the restaurant itself plus a Rapido/Porter parcel rider,
and Instamart, Blinkit, Zepto, Flipkart Minutes, Amazon Now and BigBasket for groceries.
Live web data comes from Scrapingdog (Google Search, Google Maps, page scraping).

## Run

1. Double-click `start.bat` (Windows) or run `./start.sh` (macOS/Linux). Needs Python 3.11+.
2. First run creates `.env`: add `SCRAPINGDOG_API_KEY` and `GEMINI_API_KEY`, then start again.
3. The app opens at http://localhost:8765. Enter your name, then connect Swiggy Food / Instamart / Zomato.

Orders are cash on delivery only and need a second confirm tap.

## Where things are

| File | What |
|---|---|
| `backend/app.py` | API, login, serves the page |
| `backend/compare.py` | comparison + ordering logic |
| `backend/sources.py` | Scrapingdog calls (cached 6h), Zomato menu parsing, LLM matching, coupons |
| `backend/mcp.py`, `backend/auth.py` | MCP client + per-user OAuth for Swiggy and Zomato |
| `backend/store.py` | SQLite users and encrypted tokens |
| `web/index.html` | the single page |

Tests: `cd backend && python -m pytest -q`

Fees for Zomato and couriers are estimates (marked "est."). Grocery prices on non-Swiggy apps are
Google-indexed listing prices, not your pincode's live price.

AI tools: built with Claude Code (code generation, debugging, research).
