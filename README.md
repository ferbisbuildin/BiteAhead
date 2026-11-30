<h1 align="center">BiteAhead</h1>

<p align="center"><b>One search. Every app. The cheapest way to get your food or groceries.</b></p>

<p align="center">
Built for the Scrapingdog × TechEve "Build with Web Data" hackathon ·
Live web data from <a href="https://www.scrapingdog.com">Scrapingdog</a> ·
Real bills and ordering via the official Swiggy and Zomato MCP servers
</p>

You want paneer butter masala. Is it cheaper on Swiggy or Zomato? What about the restaurant 2 km away
if you send a Rapido parcel rider? Which place in town do people actually rate best for it? And is
that Amul butter cheaper on Blinkit, Zepto or Instamart right now?

BiteAhead answers all of that in one search. Every app is checked at once and each one fills in as it
answers. You see what you would really pay (item + delivery + platform fee + tax), today's coupon
codes, and the cheapest option on top. Connected accounts can order it, cash on delivery, after a
second tap. It learns what you like and keeps you inside a monthly budget.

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
    A[Name, diet,<br/>monthly budget<br/>one screen] --> B[Search a dish<br/>or grocery item]
    B --> C{{Every app at once,<br/>streamed lane by lane}}
    C --> F1[Swiggy MCP<br/>real cart bill]
    C --> F2[Zomato menus<br/>+ fees]
    C --> F3[Same restaurant<br/>+ Rapido / Porter]
    C --> F4[Famous in town<br/>Google Maps + reviews]
    C --> G1[Instamart, Blinkit,<br/>Flipkart, Amazon APIs]
    C --> G2[Zepto, BigBasket<br/>via Google]
    F1 & F2 & F3 & F4 & G1 & G2 --> H[Cheapest on top,<br/>savings, coupons]
    H --> I{Order?}
    I -->|Swiggy / Instamart| J[Cart + bill,<br/>second tap places it]
    I -->|others| K[Open the app]
    J --> L[Budget meter<br/>+ learning]
```

1. **One-screen onboarding.** Name, veg or everything, and an optional monthly budget. Nothing else.
2. **Search.** "paneer butter masala" in Malviya Nagar, or "amul butter 100g".
3. **Watch the apps answer.** A chip per app ticks as it answers; lanes fill and reorder cheapest first;
   the headline price rolls down whenever a cheaper option lands.
4. **Order or open.** Swiggy and Instamart rows build your real cart and show the bill; a second tap
   places it, cash on delivery. Every other row opens that app or books the rider.
5. **It learns.** Searches, opens and orders shape "Your usual" badges, the "You usually look for" chips
   and a daily idea card ("you buy eggs a lot: masala omelette, add onion and tomato").

---

## Features

### Real totals, not menu prices
| Option | Total shown |
|---|---|
| **Swiggy** | The real `to pay` from your own Swiggy cart |
| **Zomato** | Menu price from the restaurant's page + delivery + platform fee + 5% GST (marked "est.") |
| **Direct pickup** | Same restaurant's price + the cheaper of Rapido Parcel or Porter for the real road distance |
| **Groceries** | Live store price near you (Instamart, Blinkit), search price (Flipkart, Amazon), Google-listed price (Zepto, BigBasket) |

### The restaurant itself, plus a rider
For the cheapest restaurants found on the apps, BiteAhead finds the **nearest branch** on Google Maps
(spelling-tolerant: "Bhojnalaya" = "Bhojanalaya", "&" = "and"), works out the road distance, and prices
a parcel rider. You get the address, phone, rating and a recent Google review. Delivery-only kitchens
that have no counter on Maps are left out, and the lane says so.

### Famous in town
"Best chole bhature in Jaipur" even if it's 12 km away: the places Google Maps rates highest for the
dish, weighted by how many reviews back the rating, with map link, phone, opening hours and a review.

### Groceries across six apps, matched like a shopper
Sizes are normalised ("100 gm" = "100g"), every brand/product word must match (so "amul butter" never
matches peanut butter), the product word must end the name (butter beats butter cookies), the right
size ranks first and wrong sizes are dropped, and in-stock beats out-of-stock.

### Budget
Set a monthly budget once. The header shows what's left; orders placed through BiteAhead count against
it; the cheapest-option card warns when it would take you over.

### Self-learning
Every search (weight 1), open (2) and order (5) is logged and fades with a **14-day half-life**. That
drives "Your usual" badges on matching options, the "You usually look for" quick searches, and one idea
card a day from your habits (Gemini, cached per day). It's a suggestion: ignore it and it changes nothing.

### Today's coupon codes
Scrapingdog Google search per platform, Gemini extracts code + offer; click a ticket to copy it.

### Diet
Veg users never see meat, chicken, fish or egg dishes in matches.

---

## Where each price comes from

| Lane | Source | Ordering |
|---|---|---|
| Swiggy | Swiggy MCP `search_menu` → `update_food_cart` → `get_food_cart` | ✅ `place_food_order`, cash |
| Zomato | Zomato's dish page + Google `site:zomato.com` → restaurant `/order` pages via **Scrapingdog Web Scraping API** → menu from the page's embedded data, with dish photos. Zomato MCP once connected | Opens Zomato |
| Direct pickup | **Scrapingdog Google Maps API** + **Maps Reviews API** + fee formula | Opens Rapido / Porter |
| Famous in town | **Scrapingdog Google Maps API** + **Maps Reviews API** | Opens Google Maps |
| Instamart | **Scrapingdog Swiggy Instamart Search API** (lat/lng) | ✅ via Swiggy MCP when connected (same item id) |
| Blinkit | **Scrapingdog Blinkit Search API** (lat/lon) | Opens Blinkit |
| Flipkart | **Scrapingdog Flipkart Search API** | Opens Flipkart |
| Amazon | **Scrapingdog Amazon Search API** (amazon.in) | Opens Amazon |
| Zepto, BigBasket | **Scrapingdog Google Search API** `site:` + price from the listing | Opens the app |
| Coupons | **Scrapingdog Google Search API** + Gemini | Click to copy |

**Scrapingdog APIs used (9):** Google Search, Google Maps, Google Maps Reviews, Web Scraping,
Blinkit Search, Swiggy Instamart Search, Flipkart Search, Amazon Search, plus the account endpoint for
credit checks.

### Speed and cost
- Every Scrapingdog response is cached 6 hours; every LLM answer is cached a day. A repeated search is
  instant and costs no credits.
- Calls run in parallel but never more than the account's concurrent limit; "429 too many requests"
  is retried with backoff.
- Lanes stream to the browser as each finishes (server-sent events), so the first prices show in ~2 s.

---

## Ordering safety

| Rule | Where |
|---|---|
| Nothing is ordered without a second, explicit tap on **Place order** | `OrderSheet`, `POST /api/order` with `confirm: true` |
| Cash on delivery only; BiteAhead never pays online | `compare.order` |
| Order calls are never retried automatically (a resend could order twice) | `mcp.py` |
| The real bill is shown before you decide | `compare.order` with `confirm: false` |
| Estimates say "est."; real bills say "real bill" | `estimate` flag on every row |

---

## Architecture

```mermaid
flowchart TB
    UI[web/ Next.js static export<br/>Tailwind v4, Motion, GSAP, Lottie] -->|fetch + SSE| API[backend/app.py<br/>FastAPI :8765]
    API --> CMP[compare.py<br/>lanes, matching, ordering]
    API --> LRN[learn.py<br/>weights, usual, for-you, idea, budget]
    CMP --> SRC[sources.py<br/>Scrapingdog + Gemini, cached]
    CMP --> MCP[mcp.py<br/>MCP client]
    API --> AUTH[auth.py<br/>OAuth 2.1 + PKCE]
    AUTH & CMP & LRN --> DB[(store.py SQLite<br/>users, profiles, events,<br/>encrypted tokens, cache)]
    SRC --> SD[Scrapingdog APIs]
    SRC --> LLM[Gemini 2.5 Flash<br/>OpenRouter fallback]
    MCP --> SW[mcp.swiggy.com /food /im]
    MCP --> ZO[mcp-server.zomato.com]
```

One process: FastAPI serves the built web app and the API from the same origin, so cookies, streaming
and the OAuth redirect all just work.

| Layer | Choice |
|---|---|
| Backend | Python 3.11+, FastAPI, httpx, SQLite |
| Frontend | Next.js 16 (static export), React 19, Tailwind v4, Framer Motion, GSAP, Lottie, Manrope + Bricolage Grotesque |
| Web data | Scrapingdog (9 APIs above) |
| LLM | Gemini 2.5 Flash via its OpenAI-compatible endpoint; OpenRouter free model as fallback |
| Ordering | Swiggy MCP (Food, Instamart), Zomato MCP |
| Auth | OAuth 2.1 authorization code + PKCE, dynamic client registration |
| Encryption | Fernet (`cryptography`) |

---

## Run it locally

**Windows:** double-click `start.bat`. **macOS / Linux:** `./start.sh`.

First run creates `.env` and opens it: add the keys, save, run again. It installs Python packages,
builds the web app once (needs Node 20+), starts the server and opens http://localhost:8765.

Developing the UI with hot reload:
```bash
cd backend && python app.py                                    # API on :8765
cd web && NEXT_PUBLIC_API=http://localhost:8765 npm run dev    # UI on :3000
```
Rebuild what `start.bat` serves with `cd web && npm run build`.

---

## Configuration

`.env` in the project root:

| Key | Required | What |
|---|---|---|
| `SCRAPINGDOG_API_KEY` | yes | All web data |
| `GEMINI_API_KEY` | yes | Dish matching, coupons, idea card |
| `OPENROUTER_API_KEY` | no | Fallback LLM |
| `APP_SECRET` | auto | Encrypts stored logins; generated on first run |
| `SCRAPINGDOG_CONCURRENCY` | no | Max in-flight Scrapingdog calls, default 5 (match your plan) |
| `FRONTEND_URL` | no | Where to return after connecting an account; default `/`, set `http://localhost:3000` for `next dev` |

Estimates in `backend/compare.py`: `ZOMATO_FEES` (₹35 delivery, ₹12 platform, 5% GST),
`COURIERS` (Rapido ₹25 + ₹8/km, Porter ₹45 + ₹10/km), `MAX_LOCAL_KM` (8).

---

## API routes

| Method | Path | What |
|---|---|---|
| `POST` | `/api/login` | `{name}` → session cookie |
| `POST` | `/api/profile` | `{diet: any\|veg, budget}` |
| `GET` | `/api/me` | connected accounts, profile, budget status |
| `GET` | `/api/compare?q=&kind=food\|grocery&area=&city=&lat=&lng=` | **SSE stream**: `lane` events, `coupons`, `done` |
| `POST` | `/api/order` | `{o, confirm}`: builds the cart and returns the bill, or places it |
| `GET` | `/api/foryou` | learned quick searches + today's idea |
| `POST` | `/api/event` | log an "open" for learning |
| `GET` | `/connect/{food\|im\|zomato}` | start that account's sign-in |
| `GET` | `/callback` | OAuth redirect target |
| `GET` | `/api/tools/{vertical}` | debug: live MCP tool list |

---

## Data model

SQLite `backend/data.db` (git-ignored):

| Table | Holds |
|---|---|
| `users` | id, name |
| `profiles` | diet, monthly budget |
| `events` | search / open / order with platform, item, restaurant, amount, time |
| `tokens` | per-platform OAuth tokens, Fernet-encrypted |
| `kv` | OAuth client ids, Scrapingdog + LLM cache, daily idea cards |

---

## Tests

```bash
cd backend && python -m pytest -q
```
Courier choice, road distance, Zomato parsing, MCP payload parsing, cookie signing (forged cookies
refused), API key never in error messages, grocery size/word/head-noun matching, branch name matching.

---

## Security and privacy

- Platform logins happen on Swiggy's and Zomato's own pages; BiteAhead only receives a token, stored
  encrypted. The session cookie is encrypted and `HttpOnly`.
- OAuth uses PKCE and a random `state`; unknown states are refused.
- Scrapingdog errors are rewritten so the API key never reaches the browser.
- Only public pages and official APIs are used. BiteAhead does not automate logged-in browser sessions
  or get around any site's bot protection.

---

## Repository map

```
BiteAhead/
├── start.bat / start.sh       one-click start (installs, builds web once, runs)
├── backend/
│   ├── app.py                 routes, SSE stream, serves web/out
│   ├── compare.py             lanes: Swiggy, Zomato, pickup, famous, 6 grocery apps; ordering
│   ├── learn.py               14-day-decay weights, usual, for-you, idea card, budget
│   ├── sources.py             Scrapingdog calls (cache, concurrency, retry), Zomato parser, Gemini
│   ├── mcp.py / auth.py       MCP client + per-user OAuth (Swiggy, Zomato)
│   ├── store.py               SQLite
│   └── test_logic.py
└── web/                       Next.js app
    └── src/
        ├── app/               layout, page, design tokens (globals.css)
        ├── components/app/    header, logo, onboarding
        ├── components/compare search hero, results lanes, order sheet, for-you
        └── lib/               api client, platforms, motion, design helpers
```

---

## What works today

| Part | State |
|---|---|
| Onboarding, profile, budget meter, multi-user | ✅ tested in the browser |
| Zomato prices with dish photos (5 restaurants) | ✅ |
| Direct pickup (nearest branch, rider fee, reviews) | ✅ |
| Famous in town | ✅ |
| Groceries: Instamart, Blinkit, Flipkart, Amazon, Zepto, BigBasket | ✅ |
| Coupons, learning, For-you chips | ✅ |
| Streaming lanes, light + dark | ✅ |
| Swiggy Food / Instamart real bill + ordering | 🟡 built; needs an account connected to verify live |
| Zomato MCP bill + ordering | 🟠 sign-in works; wiring follows once its tool list is visible |

---

## Known limits

- Zomato and rider fees are estimates; check them against the apps and update `compare.py`.
- Zepto and BigBasket prices are Google-listed, not your pincode's live price.
- Opening a Swiggy order replaces what's in your Swiggy cart.
- Swiggy's sign-in only redirects to `localhost:8765`, so the app runs locally.
- Gemini's free tier rate-limits bursts; matching falls back to word overlap.

---

## How we used AI tools

Built with **Claude Code**: research on comparable apps, the Swiggy and Zomato MCP servers and
Scrapingdog's APIs; probing every API live; writing the backend, the UI, tests and this README. Every
live result described above was run against the real APIs during development.
