# OLFX Partner API V1.0 — Pilot (Virginia)
This service is independent of the Challenge and MT5. The deployed agent API authenticates with a dedicated 256-bit pairing key, not a Supabase service-role key. No Axi credentials are sent to OLFX.

## First real test
1. Open Administrator → Financial Center → OLFX Partner API. If Virginia is not confirmed, sign in to the Portal again.
2. Only after confirming Axi permits automated reports, enter a short date range and the actual UTC offset used by Axi Closed Time. Enable and save.
3. Generate a pairing key. Copy it privately to the VPS; rotating the key revokes the old key.
4. Download both Python agent and JS parser in the same directory on the Windows VPS. Use the existing Playwright installation if available; otherwise install it in a dedicated Python 3.12 environment.
5. In PowerShell in that directory:

```powershell
py -3.12 -m pip install playwright==1.51.0
py -3.12 .\partner_agent.py
```

6. Enter the pairing key at the hidden prompt and sign into Axi in the Edge window that opens. Keep this window and PowerShell open. The browser profile is separate from the older V4 profile to prevent contention. The agent does not store the pairing key; restart requires entering it again. Do not run an old Axi automation concurrently.
7. Press Synchronize now in Admin. The agent polls Virginia every 30–60 seconds and, if authorized, performs a report query every 10 minutes.
8. Compare the row count, USD and volume to the original Axi report for the exact same range. A complete short-page traversal is not independent reconciliation. Do not rely on financial totals before comparing them.

The pilot currently imports only Settled Paid USD. It rejects unexpected columns/values, repeated pages, duplicate operation IDs within the platform/account, and a report over the 20,000-row safety bound. It replaces only the most recent complete selected-range snapshot and preserves that snapshot on errors. No automatic aggregation of overlapping snapshots. Axi may change its report, access terms, date format, or session rules; the real account has not yet been tested. For a 403 or 429, stop and resolve with Axi before explicitly requesting another synchronization. Never attempt to bypass authentication or rate limits.

No service installation, automatic Windows startup, Resend alerts, pending rebates, or client-directory import in this pilot. No Oregón traffic is introduced by the new agent.