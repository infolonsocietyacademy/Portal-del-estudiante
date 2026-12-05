# OLFX Charts gateway — deployment pending on VPS

The portal can publish levels without the gateway. Real-time prices require this
Windows service, a dedicated MT5 installation/account with authorized distribution,
and a public WSS domain with valid TLS. The ChatGPT development environment does
not have remote access to the user's VPS. No deployment to Windows has been assumed.

OLFX Connect was inspected: it logs into multiple accounts to import history.
Sharing that terminal would change the price source during imports. This gateway
therefore never reads Connect credentials/settings, never calls login/order_send,
and runs in its own process with a dedicated terminal on the current VPS. Copy Trade
is unchanged. Verify actual CPU/network headroom on the VPS before enabling users.

1. Install Python 3.12 x64 and a SEPARATE MT5 installation. Log in locally with
   a read-only investor account. Do not reuse a Copy or OLFX Connect terminal.
2. `py -3.12 -m venv venv`, then
   `venv\Scripts\python -m pip install -r requirements.txt`.
3. Copy settings.example.json to settings.json. Set provider and dedicated mt5_path.
   Add only individually verified instruments under symbols, for example:
   `"XAUUSD": {"broker_symbol":"XAUUSD", "price_basis":"bid", "realtime":true,
   "distribution_reference":"reference to written broker distribution agreement"}`.
   Verify aliases in the actual broker terminal; no auto-mapping of CFD to futures.
   GC/MGC/NQ/MNQ require separate explicit expiring exchange contracts. The gateway
   rejects undated instruments as futures. Rollover is explicit, not synthetic.
   Bid candles are broker quotes; exchange trade bars use price_basis last.
4. Run `venv\Scripts\python server.py`. Bind remains 127.0.0.1:8765.
5. Install a TLS reverse proxy (e.g. Caddy), point a domain to the VPS and proxy
   WSS to localhost:8765. Example Caddyfile (replace domain, verify DNS/firewall):
   ```
   prices.example.com {
     reverse_proxy 127.0.0.1:8765
   }
   ```
   Expose 443 for TLS, never expose 8765. Run gateway and proxy as supervised tasks
   under the Windows user owning the dedicated terminal. Configure restart-on-failure.
6. Enter the WSS URL, provider and verified distribution reference in
   charts.html → Administración → Conexión de precios. The field is disabled by
   default. Authorizing a chart library does not license redistribution of prices.

Validate with two authorized student browsers, a denied account, a revoked account,
a stale tick, terminal outage, internet reconnection, and every enabled asset/TF.
Revocations/expired JWTs close the socket within 30 seconds. JWT is sent only in
first TLS frame, never URLs or logs. Only publishable Supabase key is used. No
service-role key is needed. Server RLS validates profiles for the current user.
Bars are capped to 1500; active symbol/TF requests are shared and polled at most
2 Hz. WebSocket latency measures application round-trip, not broker execution or
exchange-to-device latency. No tick is written to Supabase. History is loaded from
MT5; stale quotes (>15s) are never labeled live. Closed markets remain stale.
No artificial 15-minute delay is introduced, but the upstream delay must be
verified against the provider's subscription. If unavailable, leave symbol disabled.

## Distribution verification

No broker/CME contract has been supplied. Redistribution remains UNVERIFIED.
See https://www.cmegroup.com/market-data/license-data/information-policies.html
and https://www.cmegroup.com/market-data/real-time-and-historical-data.html .
Confirm both chart-price rights and pasted-options-level rights with the actual
provider. A broker investor login alone does not establish redistribution rights.

## Market Data format

Paste `GEX Flip: 3710.36` etc. Commas group thousands, decimal point is `.`.
Each saved update is a full replacement for that ONE exact symbol. No GC→XAU,
NQ→NAS mapping or HVN/LVN/DEX calculation is invented. To include a true heatmap,
paste JSON: `{"levels":[{"label":"GEX Flip","price":3710.36}],
"heatmap":[{"price":3710,"net_gex":125000}]}`. Color is assigned by level type.
Net GEX scalar exposure is not a price; do not paste it as a chart level. Use
Resistance (Net GEX)/Support (Net GEX) price levels or heatmap net_gex per strike.

## Portal-controlled MT5 feed

`access_mode: portal_members` uses the existing server-side Market Data permission.
Active administrators retain access; students require market_data_enabled=true
and active/approved status. The gateway checks the real profile at connection and
again during an active socket (within 30 seconds), including after revocation.
It does not use client-claimed roles. The legacy private-preview mode remains
available only when explicitly configured without portal-members mode.

The OLFX VPS hostname uses this same permission in the portal. Its source contract
metadata is not used as an extra per-student switch and is never set to verified
by the installer. Third-party feed configuration validation remains unchanged.
The feed identifies the exact dedicated MT5 account and explicit broker symbols;
CFDs are never relabeled as futures. No broker passwords or orders are transmitted.

The separate Windows correction backs up the settings and gateway and stops and
restarts only the task whose action matches the installed OLFX Chart runtime.
The public /health response exposes only service status and enabled-symbol count.
