# OLFX Connect V8.4 — Adaptive Sync (candidate, not deployed)

## Purpose
Improve responsiveness and bound avoidable memory allocation without spawning additional MT5 terminals. Keep the existing coordinator and single isolated official Axi reader operating concurrently. The reader remains sequential across accounts because the one MT5 terminal has a mutable login. This candidate does **not** provide simultaneous broker sessions for multiple accounts or Copy Trade execution.

## Resource policy
- Fast mode below 75% used physical RAM once active; initial entry/recovery requires <68%. The currently verified account with positions is sampled locally every ~1s, equity every ~3s, and recent history every ~5s when the worker is idle. This is not a guaranteed database/portal update interval.
- Balanced mode at >=75% or unavailable RAM measurement; 5s queue polling after empty responses, 2s background position scan, 10s equity sample.
- Protective mode at >=85%; exit below 78%. Empty queue polls back off to 10s, idle watcher to 4s, equity sample to 15s. Existing jobs, leases, retries, and full reconciliation are not skipped. The agent does not close MT5 or kill a process because of high RAM.
- Queue polling in Fast mode after work: 2s, 3s, then 5s when empty; a finished lease still triggers the existing immediate next queue request. Busy heartbeat polling remains 30s. Smart notification cooldown remains 10s or 15s under pressure. No extra processes, no additional dependencies, no extra broker logins.
- Confirmed historical deals are looked up in chunks of 250 current IDs instead of copying the whole cache into memory; original payloads, TTL, acknowledgement, scope, full reconciliation and fail-open semantics stay intact. Oldest eligible durable smart signal is streamed rather than accumulating all pending rows.

## Local synthetic checks (Python 3.12, Linux, 2026-12-22)
Run from the releases directory: `python -m py_compile olfx_agent_v84.py` and `python test_adaptive_v84.py`. Ten synthetic tests passed (adaptive hysteresis, missing measurements, sample caching, single-worker compatibility, notification eligibility, watcher identity, delta chunks/order, account scope, full reconciliation, expiry and no omission without acknowledgement).

One local cache-only benchmark: 50,000 confirmed synthetic deals, 500 requested, all unchanged. Both versions sent zero deals. Traced Python peak temporary allocation was 9256.1 KiB for V8.3 versus 92.7 KiB for V8.4; elapsed 89.1 ms versus 12.3 ms. This is a single synthetic run, not Windows process RSS, broker performance, network latency, or total VPS memory saving. The Python MT5 module and broker were not used. Windows GlobalMemoryStatusEx behavior, live queue fairness and end-to-end speed remain unverified.

## Deployment and rollback gate
Preserve the wire VERSION, BUILD, SMART_VERSION, credentials, existing terminal paths, leases, and signed updater contract. Proposed sequence 3 must be validated against the release registry before signing. No release row, production service, or database has been changed by this candidate. Do not publish or enable before review and supervised Windows pilot using the current official Axi installation. Verify logs, reader identity, RAM/CPU, queue age, p50/p95 latency, account freshness, duplicates, and API load during a trading session; compare against V8.3 and revert if degraded. Use the signed release process in AUTO_UPDATE.md only after approval, and confirm rollback behavior. Separate-account concurrent broker access remains gated by MT5-SCALING-PILOT.md; do not increase MAX_WORKERS or clone the terminal.
