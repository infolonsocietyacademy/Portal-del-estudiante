# OLFX Charts – Market Data Intelligence

Entry points: OLFX Market Data → OLFX Charts tab; administration → Trading → OLFX Charts opens that same integrated tab.
The same-origin embedded chart reuses the existing Supabase session. Direct charts.html links return to the portal Market Data tab. The chart unloads when leaving its tab or losing access. Market Data
students must have market_data_enabled and active/approved status; active admins
can publish and configure the gateway. Server RLS enforces these rules.

## What was found

At implementation, Market Data rendered sanitized content from proptraderz.com;
GEX Terminal fetched its state endpoint and explicitly used delayed candles.
No Market Data snapshots or paste/save administration table existed in Supabase.
Those existing views are preserved. OLFX Charts has one immutable snapshot table
for both history and latest levels, avoiding a second current-level copy. It does
not mirror, scrape or seed the external provider's data into the database.

## Saving and viewing levels

Administrators paste the current text/TradingView CSV export or JSON into Charts,
select the EXACT instrument, name the authorized source and observation time,
validate, and save. Each insert replaces the full visible level set for that
instrument. Old snapshots stay immutable. Chart clients subscribe to INSERTs via
Supabase Realtime, refetch after reconnect, reject older snapshot IDs and do not
poll market levels. Dates distinguish observation from portal save time.

No GC/XAU, NQ/NAS100 or micro/full-contract substitution is performed. HVN/LVN,
GEX, DEX, Charm and other levels must come from supplied data; they are not
invented from candles. A heatmap needs signed net exposure per strike. It is a
single snapshot overlay, never an invented time-series heatmap.

## Prices: pending external setup

The WSS gateway is implemented in vps-charts, but the execution environment has no
access to the user's Windows VPS. No WSS domain or provider distribution agreement
was available. All assets remain pending verification; settings default to a
disabled feed. No delayed/synthetic source is substituted. No claim has been made
that any of XAUUSD, GC, MGC, NAS100, NQ, MNQ, US30, XAGUSD, EURUSD, USDJPY or BTCUSD
was verified live against the actual broker terminal.

The read-only gateway uses a dedicated terminal and process because OLFX Connect
switches MT5 accounts during history imports. It never calls login, order_send or
Copy Trade. No prices pass through the Supabase database. Browser transport uses
WSS and first-frame JWT; gateway checks server profiles and token validity every
30 seconds. Feed snapshots share MT5 reads per active instrument/timeframe. The
read thread, sockets and cache are independent from Copy Trade, though CPU/network
headroom on the shared VPS still needs measurement after installation.

Green requires a tick less than 15 seconds old. Orange means reconnecting. Red
means disconnected, unavailable or stale (including closed markets). Latency is
measured WS application RTT, not assumed broker/exchange latency. The provider,
broker symbol, Bid/trade basis and last tick timestamp are visible. Upstream
real-time entitlement cannot be inferred from receiving packets frequently.

## Validation

- 19 passing Node tests: parser, database/RLS, immutable history, UI event flow,
  stale/live states, replacement, authentication cleanup and admin integration.
- 5 passing Python tests: explicit licensed mapping, dedicated terminal guard,
  CFD/futures separation, shared cache, server-profile auth, actual local
  WebSocket history/tick/ping transport and unauthorized rejection.
- Production Supabase rollback test: administrator insert, enabled member read,
  unauthorized denial. Rolled back; no test levels remain.
- Supabase tables have RLS, restricted grants and Realtime publication.
- Full existing suite initially exposed 12 unrelated baseline failures in Indicators
  and Macro; reproduced on clean e68cf52b. Existing modules were not changed.
- Responsive CSS covers phone/tablet/desktop and fullscreen has an explicit close
  control for touch devices. Actual mobile rendering has not been verified in this
  environment: Playwright Chromium download was unavailable, the installed browser
  stub had no binary, and the cloud browser cannot reach the local preview server.
  tests/charts-browser.py preserves the repeatable browser integration scenario
  for a machine with Chromium; its data exists only in test fixtures.

Before enabling live prices, complete vps-charts/README.md and verify each symbol,
all timeframes, upstream entitlement, two student sessions, revoked access,
reconnection, terminal failure, mobile touch rendering and shared VPS resource use.
