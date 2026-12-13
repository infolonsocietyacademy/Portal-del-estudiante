# OLFX MT5 scaling pilot — 2026-12-13
Production retains one official Axi terminal and one worker. Do not change MAX_WORKERS or reuse a single terminal across workers: its login is mutable and must not be shared. The new indexes support FIFO waiting claims and due-account selection without changing leases, broker identity, routing or data.

## Synthetic PostgreSQL check
Temporary tables only; sequential round-robin simulated workers, not concurrent sessions or real broker calls. Tested 25, 50, 100, 200 and 500 synthetic accounts with 1, 2 and 3 logical workers. All accounts claimed and completed, zero duplicate claims, zero stale-lease writes, one stored synthetic deal per account after two submissions of the same deal. Three-worker elapsed SQL times: 3.32, 5.83, 12.42, 28.60, 106.76 ms respectively. These numbers exclude network, broker, real history and Windows resource contention. Do not use as production throughput.

## Deployment gate
1. Establish measured end-to-end sync duration, queue age, peak CPU/RAM, error rate and RTT during a trading session on the existing worker.
2. Validate independently isolated official Axi terminals on separate supported Windows environments; preserve private-key custody and verify account ownership, server and lease on every push. Never clone or change the current terminal without a supervised pilot. No live reassignment until credential encryption/key compatibility is verified.
3. Test two actual workers with separate account assignments, concurrency, expired leases, crashes and retry idempotence in staging before production.
4. Increase account count gradually: 25, 50, 100, 200, 500. Track p50/p95 sync duration, max queue age, p95 RTT, CPU, RAM, errors and duplicates; pause scaling if freshness or integrity degrades.
5. Roll back additional workers independently. Existing Connect remains authoritative. No Copy Trade or Oregon changes.
