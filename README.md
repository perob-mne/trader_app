# trader_app

Working name: **trader_app**. This is a repository/working title, not a product brand. Rename before any public launch.

A small trading workbench that starts with a few simple features and grows without rewriting the core. This README is the durable source of truth for guidelines and architecture decisions.

## Goals

- Design a **modular monolith** that can grow: instruments first, then market data, orders, auth, and a real database.
- Keep v1 **boring and local**: TypeScript on Node, a JSON file store that mimics a database, a handful of ETFs identified by ISIN.
- Make persistence **swappable**. Domain logic talks to a `Store` / `Collection` port. JSON files today; Postgres (or similar) later, without rewriting instrument rules.
- Document the path so later versions **add** modules instead of breaking the first layout.

## Non-goals for v1

- No trading engine, no broker/exchange integration, no fake live feed.
- No packaged desktop app (Electron/Tauri). The first window is a local browser page.
- No portfolios of many holdings, no options, futures, or multi-leg orders.
- No user accounts, sessions, or authorization.
- No licensed market-data vendor, no order routing, no positions/PnL engine.
- No real database server in these first versions.
- No microservices. One process, one repo, clear module boundaries.

## First-release scope

| In v1 | Out until a later version |
| --- | --- |
| Single instruments: one ISIN per record | Multi-holding portfolios / watchlists of many names as a product feature |
| ETFs only (`kind: "etf"`) | Equities, bonds, options, futures, CFDs |
| Sample of a few UCITS ETFs | Full universe, search, or vendor symbology |
| JSON file store (collections, ids, CRUD) | Postgres, SQLite, or any networked DB |
| Domain types + persistence port | Jobs, broker APIs |
| Sample close series (`prices` collection) as seed + cache | Licensed vendor, ticks, or a second asset class |
| Delayed unofficial Yahoo Finance daily bars for the five sample ETFs | Broker feed, WebSocket quotes, paid API keys |
| One Vite + React page: pick an ETF, see a line chart | Multi-window desktop shell, watchlists, order ticket |

v1 is a **library-shaped core**, a **sample dataset**, a **local chart window**, and a **MarketData adapter** that fills that chart from delayed Yahoo bars (JSON if Yahoo is down). It is not a trading product yet.

## Stack

Greenfield repo → **TypeScript (Node 20+)**, ESM. Conventional and boring on purpose.

| Piece | Choice |
| --- | --- |
| Language | TypeScript |
| Runtime | Node.js 20+ |
| Module system | ESM (`"type": "module"`) |
| Persistence v1 | JSON files under `data/db/` |
| First window | Vite + React in the browser (`web/`) |
| Tests | Node's built-in test runner + `tsx` |

Python, Electron, or a broker SDK would be extra surface area before we have domain boundaries.

## Architecture

Modular monolith with a persistence **port** and a JSON **adapter**. Later adapters (Postgres, a broker, a market-data vendor) plug in at the same seams.

```mermaid
flowchart TB
  subgraph later [Later versions]
    ORD[Orders port]
    AUTH[Auth]
    VENDOR[Licensed market-data vendor]
  end

  subgraph v1 [v1.2 in this repo]
    UI[web: Vite + React chart]
    API[api: HTTP /api]
    App[app: catalog]
    Scripts[scripts/load-sample]
    Domain[domain: Instrument, PriceSeries]
    MD[market: MarketData port]
    Yahoo[Yahoo unofficial adapter]
    Cache[JSON cache / sample fallback]
    Port[data: Store / Collection]
    JSON[JsonFileStore]
    Files[("data/db/*.json")]
    Sample[("data/sample/*.json")]
  end

  subgraph futureAdapter [Same ports, later adapters]
    PG[PostgresStore]
  end

  UI --> API
  API --> App
  App --> Domain
  App --> Port
  App --> MD
  MD --> Yahoo
  MD --> Cache
  Cache --> Port
  App --> ORD
  App --> AUTH
  Yahoo -.-> VENDOR
  Scripts --> Domain
  Scripts --> Port
  Port --> JSON
  JSON --> Files
  Scripts --> Sample
  Port -.-> PG
```

Call flow: `npm run dev` seeds the JSON store, wires `MarketData` (Yahoo unofficial → JSON cache/sample), serves `GET /api/instruments` and `GET /api/instruments/:isin/prices`, and opens a Vite page that lists ETFs and draws one close series. `load-sample` still works on its own. Nothing in `domain/` knows about files, HTTP, or Yahoo.

### Module boundaries

| Module | Lives in | May import | Must not |
| --- | --- | --- | --- |
| **Domain** | `src/domain/` | nothing below it | `fs`, HTTP, `JsonFileStore` |
| **Persistence port** | `src/data/store.ts` | generic record shapes only | instrument validation, file paths |
| **JSON adapter** | `src/data/json-store.ts` | the port | domain types (it is collection-agnostic) |
| **App** | `src/app/` | domain + store port + market port | `JsonFileStore`, Yahoo HTTP, React |
| **Market port** | `src/market/port.ts` | domain `PricePoint` | `fs`, React |
| **Yahoo adapter** | `src/market/yahoo.ts` | market port | domain validation beyond ETF/ISIN checks |
| **JSON cache adapter** | `src/market/cached.ts` | market port + store port | React |
| **API** | `src/api/` | app + data + market adapters | React |
| **Web UI** | `web/` | HTTP JSON from `/api` | the JSON store, Node `fs`, Yahoo |
| **Scripts** | `src/scripts/` | app + data + market | be imported by domain |

Reserved folders (create when the feature exists, not as empty stubs):

- `src/orders/` — order port + adapters
- `src/auth/` — identity

**Rule:** adapters implement ports; domain never imports an adapter. Swapping JSON → Postgres is a new class behind `Store`, plus a one-line composition change in the script/app entrypoint.

### Repo layout

```
.
├── README.md                 ← you are here (source of truth)
├── package.json
├── tsconfig.json
├── vite.config.ts
├── data/
│   ├── sample/               ← committed seed data
│   │   ├── instruments.json
│   │   └── prices.json
│   └── db/                   ← live "database"; JSON files gitignored
├── web/                      ← Vite + React chart window
└── src/
    ├── index.ts              ← public imports
    ├── domain/               ← Instrument + PriceSeries
    ├── data/
    │   ├── store.ts          ← Store / Collection port
    │   └── json-store.ts     ← JSON file adapter
    ├── app/                  ← catalog + sample loader
    ├── market/               ← MarketData port, Yahoo adapter, JSON cache
    ├── api/server.ts         ← GET /api/instruments, /prices
    └── scripts/              ← load-sample, dev
```

## Data model: Instrument

An **Instrument** is the **security** (ISIN), not a venue listing. Tickers are convenience labels; they are not unique and not identity. Listings (MIC, quote currency, trading hours) come later as a separate concept.

```ts
type InstrumentKind = "etf" | "equity" | "bond"; // v1 data: "etf" only
```

| Field | v1 meaning | Later |
| --- | --- | --- |
| `id` | Same string as `isin` | Postgres may use a UUID; keep a unique `isin` column |
| `isin` | ISO 6166, 12 chars, check digit validated | Unchanged |
| `kind` | `"etf"` | Discriminated union grows (`equity`, `bond`, …) |
| `name` | Display name | Unchanged |
| `ticker` | Common short code (e.g. VWCE) | Move to `Listing` when venues exist |
| `currency` | Fund/security ISO 4217 | Distinct from listing quote currency |
| `accumulating` | ETF share-class flag | ETF-only field on the `etf` variant |
| `terBps` | Optional TER in basis points | Refresh from a data vendor; not live in v1 |
| `indexName` | Optional benchmark label | Same |

Reserved kinds `equity` and `bond` exist on the TypeScript union so we do not rename `Instrument` later. `parseInstrument` **rejects** them in v1 so sample data cannot quietly exceed first-release scope.

### Sample dataset

Five accumulating UCITS ETFs (illustrative names/TERs, not a live feed):

| ISIN | Ticker | Index |
| --- | --- | --- |
| `IE00BK5BQT80` | VWCE | FTSE All-World |
| `IE00B4L5Y983` | IWDA | MSCI World |
| `IE00B5BMR087` | CSPX | S&P 500 |
| `IE00BFMXXD54` | VUAA | S&P 500 |
| `IE00BKM4GZ66` | IS3N | MSCI Emerging Markets IMI |

Committed at `data/sample/instruments.json`.

## Data model: PriceSeries

One JSON record per ISIN in collection `prices`. Nested `points` are **daily closes**. After a successful Yahoo fetch, this collection is the **cache** (quote currency, e.g. EUR on Xetra). If Yahoo is down, the last cache or the committed **sample** series is returned instead.

| Field | v1 meaning | Later |
| --- | --- | --- |
| `id` | Same string as `isin` | May flatten to `price_bars(isin, date)` in SQL |
| `isin` | Instrument identity | Unchanged |
| `currency` | Series/quote currency (ISO 4217) | Distinct from instrument fund currency |
| `points[].date` | `YYYY-MM-DD` (exchange calendar day) | Unchanged |
| `points[].close` | Daily close > 0 (Yahoo or sample) | Licensed vendor bar; do not fetch HTTP from domain |

The chart UI selects **one** ISIN at a time (v1 constraint). Sample points remain in `data/sample/prices.json` as the offline seed. Live/cached rows in `data/db/prices.json` may also store adapter metadata (`source`, `fetchedAt`, `vendorSymbol`, `quote`) that `parsePriceSeries` ignores.

## Market data (v1.2)

Live fetch is a **MarketData adapter**. The JSON `Store` / `Collection` port is unchanged: `prices` is fallback and cache.

### Source

**Yahoo Finance v8 chart API** (unofficial, no API key):

- Hosts: `https://query1.finance.yahoo.com` then `https://query2.finance.yahoo.com`
- Path: `/v8/finance/chart/{symbol}?interval=1d&range=1y`
- Symbols (adapter-owned, not domain identity):

| ISIN | Yahoo symbol | Typical quote currency |
| --- | --- | --- |
| `IE00BK5BQT80` | `VWCE.DE` | EUR |
| `IE00B4L5Y983` | `IWDA.AS` | EUR |
| `IE00B5BMR087` | `CSPX.L` | USD |
| `IE00BFMXXD54` | `VUAA.L` | USD |
| `IE00BKM4GZ66` | `IS3N.DE` | EUR |

The adapter rejects non-`ETF` Yahoo `instrumentType` values and unmapped ISINs. LSE pence quotes (`GBp` / `GBX`) are converted to GBP.

**Disclaimer:** this is not Yahoo's official API, not a licensed market-data feed, and not suitable for trading or NAV. Quotes are typically **delayed 15+ minutes**. Yahoo may change, throttle, or block the endpoints without notice. `trader_app` will then show cached or sample JSON and a warning in the UI.

No API key is required. There is no Homebrew step; Node 20+ from the Node pkg (or similar) is enough.

### Rate limits and caching

Yahoo does not publish an SLA for this unofficial endpoint. In practice it rate-limits (HTTP 429) and occasionally 401s the quote endpoint; this app **does not call** `/v7/finance/quote`.

| Lever | Default | Env |
| --- | --- | --- |
| In-process + JSON TTL | 15 minutes | `MARKET_CACHE_TTL_MS` |
| Chart range | `1y` daily | `YAHOO_RANGE` |
| Force sample JSON (offline) | Yahoo on | `MARKET_DATA=json` |
| Warm-up gap | 150 ms between ISINs | — |

`npm run dev` prefetches the five sample ISINs once (best-effort). Further chart clicks reuse memory/JSON until TTL expiry. Do not point a public internet client at this process — it is a local workbench.

### Fallback order

1. Fresh in-memory series (within TTL)
2. Fresh `data/db/prices.json` row from a previous Yahoo fetch
3. Live Yahoo chart request (query1, then query2)
4. Stale cache or sample JSON, with `warning` on the payload
5. HTTP 502 only if the ISIN has no JSON series at all

`npm run load-sample` re-seeds sample closes into `data/db/`. The next Yahoo fetch overwrites that cache for mapped ISINs.

## JSON store conventions

The store is a **tiny document DB**, not a bag of ad hoc files.

1. **One collection = one file** `data/db/<collection>.json`. Collection names match `^[a-z][a-z0-9_]*$` so they can become SQL tables later (`instruments`, not `Instruments.json`).
2. **Envelope** (schema version 1):

   ```json
   {
     "collection": "instruments",
     "version": 1,
     "records": [{ "id": "IE00BK5BQT80", "...": "..." }]
   }
   ```

3. **Every record has a string `id`.** Duplicate ids on `insert` throw `DuplicateIdError`. Missing ids on `update` throw `NotFoundError`. `remove` is idempotent (returns `false` if absent). `upsert` is the seed-data path.
4. **CRUD is async** (`list`, `getById`, `insert`, `update`, `upsert`, `remove`) so a Postgres adapter can keep the same signatures.
5. **Writes are atomic** (temp file + `rename`) and serialized per collection in-process. v1 is **single-process**. No file locking across processes.
6. **Records are cloned** on the way in and out so callers cannot mutate the in-memory snapshot.
7. **Live DB files are gitignored.** Seed data stays in `data/sample/`. Reload with `npm run load-sample`.
8. **Domain validation is not the store's job.** `JsonFileStore` persists any `{ id: string }`. `parseInstrument` runs at the boundary (the load script today; an app service tomorrow).

### Swap to Postgres without rewriting domain logic

| JSON v1 | Postgres later |
| --- | --- |
| `collection("instruments")` | table `instruments` |
| `id` string PK | `id` UUID or text PK; unique `isin` |
| envelope `version` | migrations (still start at v1 of this model) |
| `insert` / `update` / `upsert` / `remove` | `INSERT` / `UPDATE` / `INSERT … ON CONFLICT` / `DELETE` |
| `DuplicateIdError` / `NotFoundError` | same error classes from unique violations / 0 rows |

Composition (only this changes at the edges):

```ts
import type { Store } from "trader-app";
import { JsonFileStore } from "trader-app";
// later: import { PostgresStore } from "./data/postgres-store.js";

const store: Store = new JsonFileStore("data/db");
const instruments = store.collection("instruments");
```

Do not leak SQL or `fs` into `src/domain/`.

## Incremental path

Each step adds a module or adapter. None requires changing Instrument identity (ISIN) or the `Store` method names.

| Version | Add | Keep |
| --- | --- | --- |
| **v1 (this)** | Domain `Instrument`, `Store` port, `JsonFileStore`, sample ETFs | — |
| **v1.1 (this)** | `PriceSeries`, `prices` collection, catalog app service, local HTTP API, Vite chart window | JSON store, ETFs only, one ISIN on the chart |
| **v1.2 (this)** | `MarketData` port, unofficial Yahoo adapter, JSON cache/fallback, delayed chart | Store port unchanged; ETFs/ISINs only; no API key |
| **v2** | `PostgresStore` implementing `Store`; migrate JSON → SQL | Domain unchanged |
| **v3** | Auth module (who is the user); still no broker | Ports unchanged |
| **v4** | Swap Yahoo for a **licensed** vendor behind the same `MarketData` port | Do not fetch HTTP from domain |
| **v5** | Orders **port** (`place`, `cancel`, `list`). Single-leg market/limit on one ISIN. Paper adapter first | No multi-leg, no derivatives |
| **v6** | `equity` / `bond` kinds on the existing union; optional `Listing` entity (ISIN × MIC) | Instrument stays the security |
| **v7** | Positions as *lots against one ISIN*, not a multi-asset portfolio product | Still no options/futures |

If a later idea cannot be expressed as a new module or a new adapter, it is probably breaking the first design — stop and write an ADR.

**Ports** (market-data is implemented; orders still later):

```ts
// src/market/port.ts (v1.2)
interface MarketData {
  getSeries(isin: string): Promise<MarketSeries>;
}

// later: src/orders/port.ts
interface OrderService {
  place(input: { isin: string; side: "buy" | "sell"; qty: number }): Promise<{ id: string; status: string }>;
}
```

## Decision log (ADR-lite)

### ADR-1 — Modular monolith, not microservices

- **Decision:** One Node process and one repo with folder boundaries.
- **Why:** v1 has no scaling, team, or deployment split that would justify a network hop.
- **Consequences:** Extract a service only when a module (e.g. market data) has an independent lifecycle. Until then, folders + ports are the boundary.

### ADR-2 — TypeScript on Node

- **Decision:** TypeScript (ESM), Node 20+, no framework.
- **Why:** Greenfield repo; the team asked for a conventional stack and a clear layout. Types make the Instrument union and the Store port explicit.
- **Consequences:** Python/Java later would be a rewrite. If the team prefers another language before code grows, decide now.

### ADR-3 — Persistence port + JSON adapter

- **Decision:** `Store` / `Collection` in `src/data/store.ts`; `JsonFileStore` writes `data/db/<collection>.json`.
- **Why:** Need CRUD and collections without running Postgres in v1, and a swap path that does not touch domain files.
- **Consequences:** No joins, no transactions across collections, no concurrent processes. Good enough for sample instruments; not good enough for orders under load — that is a v2 trigger.

### ADR-4 — Instrument is ISIN-identified; ETF-only data in v1

- **Decision:** One record per ISIN. `id === isin` in v1. Discriminated `kind` with only `etf` persisted. Ticker is a label, not a key.
- **Why:** First release is “simple single ISINs and ETFs”. Listings and other asset classes are known extension points.
- **Consequences:** Same ISIN listed on Xetra and LSE is still one instrument. Quote currency and MIC wait for a `Listing` type. Changing `id` to UUID later is a migration, not a domain rename.

### ADR-5 — No engine, no broker in v1

- **Decision:** No trading engine, no broker SDK, no licensed market-data vendor.
- **Why:** Architecture first. A fake broker API now would freeze the wrong shape.
- **Consequences:** Orders stay later (v5). Delayed unofficial prices arrived in v1.2 behind `MarketData` (ADR-9) without a broker.

### ADR-6 — Seed data is committed; live DB files are not

- **Decision:** `data/sample/` in git; `data/db/*.json` gitignored; `npm run load-sample` upserts seed → live store.
- **Why:** Repeatable local setup; no accidental commits of experimental records.
- **Consequences:** Fresh clones have an empty DB until the load script runs.

### ADR-7 — Browser window (Vite + React), not Electron

- **Decision:** One local web page under `web/`, Vite + React, SVG line chart. `npm run dev` starts the JSON API and the Vite server.
- **Why:** The first request was a basic window showing a graph. The repo had no desktop shell; a browser page is enough and stays inside the TypeScript monolith.
- **Consequences:** Open `http://127.0.0.1:5173`. There is no packaged `.app` / `.exe`. The UI talks only to `/api`; it does not import `JsonFileStore`.

### ADR-8 — Sample `prices` collection, one series per ISIN

- **Decision:** `Store.collection("prices")` holds one record per ISIN (`id === isin`) with nested `{ date, close }` points. Seed data is synthetic weekdays.
- **Why:** The chart needs a history; the JSON store is collection-oriented; v1 still shows a single ISIN.
- **Consequences:** Nested points are a document shape. A later Postgres adapter can flatten to `price_bars(isin, date)` while `createCatalog().getPriceSeries` keeps returning this DTO. From v1.2 this collection is also the Yahoo cache (ADR-9). Sample numbers are not tradable; neither are unofficial Yahoo closes.

### ADR-9 — Unofficial Yahoo Finance adapter, JSON remains cache/fallback

- **Decision:** Pull the `MarketData` port forward from the old v4 slot. Default adapter is Yahoo's unofficial v8 chart (no API key). `prices` JSON is cache + sample fallback. Env `MARKET_DATA=json` skips the network.
- **Why:** The v1 chart needed real (or delayed) ETF prices without Homebrew, without a paid key, and without breaking the Store port. Yahoo chart worked for all five sample ISINs from this environment; the official quote endpoint returned 401 and is not used.
- **Consequences:** Delayed, unofficial, ETF-only. Yahoo may throttle or break. Domain still does not fetch HTTP. A licensed vendor later implements the same `getSeries(isin)` port (the former v4 step). Do not scrape a universe or add equities.

## How to run / load sample data

Requires Node 20+.

```bash
npm install
npm run typecheck
npm test
npm run load-sample
npm run dev
```

Then open **http://127.0.0.1:5173**. Pick an ETF in the left list; the line chart is that ISIN's delayed Yahoo closes (or sample JSON if Yahoo fails).

No API key. Offline / tests:

```bash
MARKET_DATA=json npm run dev
```

`dev` loads sample instruments + prices into `data/db/`, wires Yahoo → JSON cache, serves the API on `http://127.0.0.1:8787`, and proxies `/api` from Vite. `load-sample` writes `data/db/instruments.json` and `data/db/prices.json` (gitignored) and prints the five ETFs. Run it again: it **upserts** by ISIN, so the file converges to the sample set for those ids (it does not delete extra records you inserted by hand). The next live fetch overwrites cached Yahoo bars for mapped ISINs.

Import the module from other TypeScript (via `tsx` or after `npm run build`):

```ts
import { JsonFileStore, parseInstrument } from "trader-app";
```

From a clone of this repo, relative imports work the same:

```ts
import { JsonFileStore } from "./src/data/json-store.ts";
import { parseInstrument } from "./src/domain/instrument.ts";
```

## Guidelines for later PRs

- New features get a folder and a port; they do not reach into `json-store.ts`.
- New instrument kinds extend the union and the parser; they do not create a second “security” type.
- Sample data stays small and illustrative. Do not scrape or commit a market universe.
- The chart stays on **one ISIN**. A comparison overlay or watchlist is a later product decision.
- New market-data vendors implement `MarketData`; they do not fetch from `src/domain/` or from the React tree.
- Update this README (especially the decision log) in the same PR as an architecture change.
- Do not add a real broker SDK until there is an orders port for it to implement.

## Open questions

Decisions that need a product owner (Pero) before they harden:

1. Keep working name **trader_app** or pick a real name (still avoid broker-like brands)?
2. Stay on TypeScript, or switch languages while the repo is still tiny?
3. Keep `id === ISIN` until Postgres, or introduce UUIDs at first SQL migration?
4. Is a Europe/UCITS-first sample set (these five ETFs) the right default universe?
5. When is Postgres mandatory — at first orders, or earlier (multi-user, auth)?
6. Auth model later: single local user, or multi-user from the start of v3?
