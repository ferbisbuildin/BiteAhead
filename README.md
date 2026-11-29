<h1 align="center">BiteAhead</h1>

<p align="center"><b>One search. Every app. The cheapest way to get your food or groceries.</b></p>

<p align="center">
Built for the Scrapingdog × TechEve "Build with Web Data" hackathon ·
Live web data from <a href="https://www.scrapingdog.com">Scrapingdog</a> ·
Real Swiggy bills and ordering via <a href="https://mcp.swiggy.com/builders">Swiggy MCP</a>
</p>

You want paneer butter masala. Is it cheaper on Swiggy or Zomato? What about the dhaba 2 km away
if you send a Rapido parcel rider to pick it up? And is that Amul butter cheaper on Blinkit, Zepto
or Instamart today?

BiteAhead answers that in one search. Type a dish or a grocery item, and it checks every app at once,
shows what you would actually pay on each (item + delivery + platform fees + tax), finds today's
coupon codes, and orders the cheapest one for you, cash on delivery, after you confirm.

> **Status:** working prototype. Swiggy Food and Instamart use the official Swiggy MCP (real cart,
> real bill, real orders). Zomato login runs through Zomato's MCP server; until it is connected,
> Zomato prices come from its public menu pages. Everything else is live web data via Scrapingdog.
> See [What works today](#what-works-today) for the honest picture.

---

## Contents
- [How it works](#how-it-works)
- [Features](#features)
- [Where each price comes from](#where-each-price-comes-from)
- [Ordering safety](#ordering-safety)
- [Architecture](#architecture)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [API routes](#api-routes)
- [Data model](#data-model)
- [Tests](#tests)
- [Security and privacy](#security-and-privacy)
- [Repository map](#repository-map)
- [What works today](#what-works-today)
- [Known limits](#known-limits)
- [How we used AI tools](#how-we-used-ai-tools)

---

## How it works

```mermaid
flowchart LR
    A[Enter your name] --> B[Connect Swiggy Food,<br/>Instamart, Zomato<br/>OAuth 2.1 + PKCE]
    B --> C["I want <dish> in <area>, <city>"]
    C --> D{Food or groceries}
    D -->|food| E[Swiggy real bill<br/>Zomato menu price + fees<br/>Same restaurant direct + rider]
    D -->|groceries| F[Instamart via MCP<br/>Blinkit, Zepto, Flipkart Minutes,<br/>Amazon Now, BigBasket via Google]
    E --> G[Sorted price lanes<br/>+ today's coupon codes]
    F --> G
    G --> H{Cheapest has an order button?}
    H -->|Swiggy / Instamart| I[Build cart, show bill]
    I -->|second tap| J[Order placed, cash on delivery]
    H -->|other apps| K[Open that app's page]
```

1. **Sign in once.** Enter a name, then connect Swiggy Food, Instamart and Zomato on their own sign-in
   pages. BiteAhead never sees your password; it stores the access token, encrypted.
2. **Ask in one sentence.** "I want *food*: *paneer butter masala* in *Malviya Nagar*, *Jaipur*."
3. **Watch every app answer.** Each platform gets a lane that fills in as its price arrives. The
   cheapest total goes on the bill card with how much you save against the priciest option.
4. **Order or open.** Swiggy and Instamart rows have an **Order** button: it builds the real cart,
   shows the bill, and only a second tap places the order. Other rows open that app's page.

---

## Features

### Real totals, not menu prices
A ₹99 dish is never ₹99. Every row shows what you would actually pay:

| Option | Total shown |
|---|---|
| **Swiggy** | The real `to pay` from your own Swiggy cart (items + delivery + taxes) |
| **Zomato** | Menu price + delivery + platform fee + 5% GST (estimated, marked "est.") |
| **Direct + rider** | Same restaurant's menu price + the cheaper of Rapido Parcel or Porter for the real distance |
| **Groceries** | Listed price on each app; Instamart from your own account |

### The third option nobody shows: the restaurant itself
For every restaurant found on the apps, BiteAhead looks it up on Google Maps (through Scrapingdog),
works out the road distance from you, and prices a parcel rider to bring it over. Within about 3 km
this often beats both apps, because you skip the platform fee, packaging markup and delivery fee.
The row shows distance, rating, phone number and a link to book the rider.

### Dish matching that understands menus
"Paneer Makhani", "Paneer Butter Masala Combo" and "PBM (Half)" are the same order to a human. Gemini
reads each menu and picks the items that really are the dish you asked for, so the comparison is
like for like. If the LLM is rate-limited, plain word matching takes over.

### Today's coupon codes
BiteAhead searches Google (through Scrapingdog) for each platform's current codes, and Gemini pulls
out the code and what it gives. They show as tickets; click one to copy it.

### Groceries across six apps
Instamart through your own Swiggy account, plus Blinkit, Zepto, Flipkart Minutes, Amazon Now and
BigBasket through their Google-indexed product pages. Gemini picks the result that matches your item
(same brand and size) and reads its price.

### Multi-user
Each person signs in with a name and connects their own accounts. Tokens are stored per user,
encrypted at rest.

---

## Where each price comes from

| Platform | Source | Ordering |
|---|---|---|
| Swiggy Food | Swiggy MCP `search_menu` → `update_food_cart` → `get_food_cart` | ✅ `place_food_order`, cash on delivery |
| Instamart | Swiggy MCP `search_products` → `update_cart` → `get_cart` | ✅ `checkout`, cash on delivery |
| Zomato | Scrapingdog: Google `site:zomato.com` → scrape the restaurant's `/order` page → parse menu. Zomato MCP once connected | Opens Zomato |
| Direct + Rapido / Porter | Scrapingdog Google Maps (location, rating, phone) + fee formula | Opens Rapido / Porter |
| Blinkit, Zepto, Flipkart Minutes, Amazon Now, BigBasket | Scrapingdog Google search `site:<app> <item>` + Gemini price extraction | Opens the app's search |
| Coupon codes | Scrapingdog Google search + Gemini extraction | Click to copy |

### Scrapingdog APIs used
- **Google Search API:** Zomato restaurant pages, grocery prices per app, coupon codes
- **Google Maps API:** restaurant location, rating, address and phone for the direct-pickup option
- **Web Scraping API:** Zomato restaurant menu pages

Every Scrapingdog response is cached for 6 hours, so repeating a search is instant and costs no credits.

---

## Ordering safety

| Rule | Where |
|---|---|
| Nothing is ordered without a second, explicit tap on **Place order** | `web/index.html`, `POST /api/order` with `confirm: true` |
| Payment is cash on delivery only; BiteAhead never pays online | `compare.order` |
| Order calls are never retried automatically (a resend could order twice) | `mcp.py` |
| Building a cart shows the real bill before you decide | `compare.order` with `confirm: false` |
| Estimated prices are always labelled "estimated"; real bills say "real bill" | `estimate` flag on every row |

---

## Architecture

```mermaid
flowchart TB
    UI[web/index.html<br/>single page] -->|fetch| API[backend/app.py<br/>FastAPI on :8765]
    API --> CMP[compare.py<br/>food / grocery / order]
    CMP --> SRC[sources.py<br/>Scrapingdog + Gemini]
    CMP --> MCP[mcp.py<br/>MCP client]
    API --> AUTH[auth.py<br/>OAuth 2.1 + PKCE]
    AUTH --> DB[(store.py<br/>SQLite, encrypted tokens,<br/>Scrapingdog cache)]
    CMP --> DB
    SRC --> SD[Scrapingdog<br/>Google, Maps, Scrape]
    SRC --> LLM[Gemini 2.5 Flash<br/>OpenRouter fallback]
    MCP --> SW[mcp.swiggy.com<br/>/food, /im]
    MCP --> ZO[mcp-server.zomato.com]
```

Platforms are queried in parallel; one platform failing shows as an error lane and never sinks the
rest of the table.

### Tech stack
| Layer | Choice |
|---|---|
| Backend | Python 3.11+, FastAPI, httpx |
| Frontend | One HTML page, vanilla JS, Bricolage Grotesque + Figtree |
| Storage | SQLite (users, encrypted tokens, response cache) |
| Web data | Scrapingdog Google Search, Google Maps and Web Scraping APIs |
| LLM | Gemini 2.5 Flash via its OpenAI-compatible endpoint, OpenRouter free model as fallback |
| Ordering | Swiggy MCP (Food, Instamart), Zomato MCP |
| Auth | OAuth 2.1 authorization code + PKCE, dynamic client registration |
| Encryption | Fernet (`cryptography`) |

---

## Run it locally

**Windows:** double-click `start.bat`.
**macOS / Linux:** `./start.sh`

On first run it creates `.env` and opens it. Fill in the keys, save, and run it again. It installs
the Python packages, starts the server and opens http://localhost:8765.

Manual:
```bash
pip install -r backend/requirements.txt
cd backend && python app.py
```

Then in the app: enter your name, click **Swiggy Food**, **Instamart** and **Zomato** at the top to
connect each, and search.

Requirements: Python 3.11+, a Scrapingdog API key with credits, a Gemini API key
(free at [aistudio.google.com](https://aistudio.google.com)).

---

## Configuration

`.env` in the project root (`.env.example` lists every key):

| Key | Required | What |
|---|---|---|
| `SCRAPINGDOG_API_KEY` | yes | All web data |
| `GEMINI_API_KEY` | yes | Dish matching, coupon and price extraction |
| `OPENROUTER_API_KEY` | no | Fallback LLM when Gemini is rate-limited |
| `APP_SECRET` | auto | Encrypts stored logins; generated on first run. Changing it logs everyone out |
| `PORT` | no | Defaults to 8765. Swiggy only accepts the `localhost:8765` redirect |

Estimates you can tune in `backend/compare.py`:

| Constant | Default | Meaning |
|---|---|---|
| `ZOMATO_FEES` | ₹35 delivery, ₹12 platform, 5% GST | Added to Zomato menu prices |
| `COURIERS` | Rapido ₹25 + ₹8/km, Porter ₹45 + ₹10/km | Rider fee; the cheaper one is shown |
| `MAX_LOCAL_KM` | 8 | Restaurants further away get no direct-pickup row |

---

## API routes

| Method | Path | What |
|---|---|---|
| `GET` | `/` | The app |
| `POST` | `/api/login` | `{name}` → sets the session cookie |
| `GET` | `/api/me` | Which accounts are connected |
| `GET` | `/connect/{food\|im\|zomato}` | Starts that platform's sign-in |
| `GET` | `/callback` | OAuth redirect target; saves the token |
| `GET` | `/api/compare?q=&kind=food\|grocery&area=&city=&lat=&lng=` | The comparison: `{rows, errors, coupons}` |
| `POST` | `/api/order` | `{o, confirm}`: `confirm:false` builds the cart and returns the bill, `confirm:true` places it |
| `GET` | `/api/tools/{vertical}` | Debug: the live MCP tool list for a connected platform |

A comparison row:
```json
{"platform": "Direct + Rapido Parcel", "restaurant": "Rs.99 Family Dhaba, Malviya Nagar",
 "item": "Paneer Butter Masala", "item_price": 99, "total": 143, "estimate": true,
 "km": 2.4, "rating": 4.3, "link": "https://www.rapido.bike/",
 "note": "Menu price + Rapido Parcel ≈ ₹44 for 2.4 km"}
```

---

## Data model

SQLite at `backend/data.db` (git-ignored):

| Table | Columns | Holds |
|---|---|---|
| `users` | `id, name` | One row per person |
| `tokens` | `user_id, vertical, access, refresh` | Per-platform OAuth tokens, Fernet-encrypted |
| `kv` | `k, v` | OAuth client ids per auth server, and the Scrapingdog response cache |

---

## Tests

```bash
cd backend && python -m pytest -q
```

Covers the courier fee choice, road distance, Zomato menu parsing, nested MCP payload parsing,
session cookie signing (forged cookies are refused), and that Scrapingdog errors never expose the API key.

---

## Security and privacy

- Platform logins happen on Swiggy's and Zomato's own pages. BiteAhead only receives an access token.
- Tokens are encrypted at rest with Fernet; the session cookie is encrypted and `HttpOnly`.
- OAuth uses PKCE and a random `state`; an unknown state is refused.
- `.env`, the database and logs are git-ignored.
- Error messages from Scrapingdog are rewritten so the API key never reaches the browser.
- Only public pages are read through Scrapingdog. BiteAhead does not automate logged-in browser
  sessions or get around any site's bot protection.

---

## Repository map

```
BiteAhead/
├── start.bat / start.sh     double-click / one-command start
├── .env.example             keys to fill in
├── backend/
│   ├── app.py               FastAPI routes, login, serves the page
│   ├── compare.py           food, grocery and order logic; fee estimates
│   ├── sources.py           Scrapingdog calls + cache, Zomato menu parser, Gemini helpers, coupons
│   ├── mcp.py               MCP client (Swiggy Food, Instamart, Zomato)
│   ├── auth.py              per-user OAuth 2.1 + PKCE with dynamic client registration
│   ├── store.py             SQLite: users, encrypted tokens, key-value cache
│   ├── test_logic.py        tests
│   └── requirements.txt
└── web/
    └── index.html           the whole UI
```

---

## What works today

| Part | State |
|---|---|
| Name sign-in, multi-user, encrypted token storage | ✅ Working, tested |
| Zomato prices from public menus | ✅ Working (e.g. ₹99 dish → ₹151 estimated total) |
| Direct pickup + cheaper of Rapido / Porter | ✅ Working (real Maps distance; rider fee is a formula) |
| Coupon codes | ✅ Working (codes found on the web, not yet tried in a cart) |
| Grocery prices for Blinkit, Zepto, Flipkart, BigBasket, Amazon | 🟡 Built; prices confirmed manually, full run pending Scrapingdog credits |
| Swiggy Food real bill + ordering | 🟡 Built; needs an account connected to verify live |
| Instamart price + checkout | 🟡 Built; needs an account connected to verify live |
| Zomato MCP | 🟠 Sign-in works; bill and ordering get wired once its tool list is visible |

---

## Known limits

- **Zomato and rider fees are estimates.** Check them against the apps and update `compare.py`.
- **Grocery prices outside Instamart are Google's listed price**, not your pincode's live price, and
  Flipkart's listed price may differ from Flipkart Minutes.
- **Opening a Swiggy order replaces what's in your Swiggy cart.**
- **The Swiggy sign-in only redirects to `localhost:8765`**, so the app runs locally for now.
- **Gemini's free tier rate-limits** bursts of calls; matching falls back to word overlap.
- **Login state for an in-progress sign-in is kept in memory**; restarting the server mid-login means
  clicking Connect again.

---

## How we used AI tools

Built with **Claude Code**: research on comparable apps and the Swiggy and Zomato MCP servers,
probing Scrapingdog's APIs, writing the backend and UI, tests, and this README. Every live result
quoted above was run against the real APIs during development.
