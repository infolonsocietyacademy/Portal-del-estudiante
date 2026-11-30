# OLFX Macro Intelligence

The original Portal del Trader includes a separate Macro Intelligence page. Provider credentials stay in Supabase Edge Function secrets. The UI uses the existing Supabase session and never receives BLS/FRED credentials or the service role key.

## Backend

- Project: `xanhhfashgkyrvphprts` (Portal del Trader).
- Function: `olfx-macro-intelligence`, JWT verification enabled. Shared public economic data only; no account or user information. Gateway-valid callers may read these public statistics.
- Secrets: `BLS_API_KEY`, `FRED_API_KEY` (also accepts case-insensitive `_APIKEY`, `_KEY` and provider-only names).
- `public.olfx_macro_cache`: RLS enabled, client privileges revoked. Only the service role can read/write the cache. The row contains public observations and an atomic 90-second refresh lease. It never stores credentials.
- Requests reuse a shared 30-minute cache. Partial failures retry after 5 minutes. Expired caches refresh on the next request; this is not a scheduled background ingestion job. Concurrent requests reuse cached data or receive a temporary preparation message.
- Upstream timeouts: 15 seconds per request. No request-specific provider series or query parameters are accepted from callers.
- Responses preserve previously available values after provider failures, mark them retained/stale and exclude them from the combined outlook. UI reports errors, missing data and observation dates.

## Indicators

| Indicator | Source | Transformation |
| --- | --- | --- |
| CPI | BLS `CUUR0000SA0` | Exact same month of prior year, percent change, not seasonally adjusted |
| Core CPI | BLS `CUUR0000SA0L1E` | Same annual transformation; excludes food and energy |
| Unemployment | BLS `LNS14000000` | U-3 percent, seasonally adjusted |
| Payrolls | BLS `CES0000000001` | Exact prior-month difference in seasonally adjusted employment, thousands |
| Fed rate | FRED `DFEDTARU` | Upper bound of target range |
| Treasury 10Y | FRED `DGS10` | Published nominal yield |
| Real yield 10Y | FRED `DFII10` | Published inflation-indexed yield |
| Yield curve | FRED `T10Y2Y` | 10-year minus 2-year yield, percentage points |

BLS annual-summary periods and FRED `.` missing observations are excluded. Monthly transformations require exact calendar comparisons, never adjacent records across a gap. Date labels represent the observation/reference period, not the publication date. Daily observations older than 8 days and monthly reference periods older than 65 days are excluded from the combined interpretation; each remains visible with a stale label.

## Interpretation

Three transparent descriptive rules cover inflation, real yield and labor. The overall direction requires recent data for all three pillars, at least two matching nonzero votes and no opposing vote. Thresholds and market relationships appear in the panel's expandable methodology. No forecast probabilities, analyst consensus, trade entries, GEX, support or resistance are inferred from these APIs.

The UI offers individual indicator selection, a 6/12/24-month SVG history, an accessible observation table, source links, a consultation countdown in Puerto Rico time and conditional context for XAUUSD, USD, NAS100 and EURUSD. It follows inherited appearance settings and clears rendered data on signout.

## Validation and deployment

- `node --test tests/macro-intelligence.test.mjs`: calendar comparisons, missing observations, stale coverage, conservative interpretation, UI history changes, auth/signout, errors, shared cache, lease contention and secret non-exposure.
- `npm test`: existing portal regression suite plus macro tests.
- Real API smoke test and repeated cache request; direct anonymous table reads and writes denied. Missing JWT rejected by gateway.
- Supabase project checks after migration reported no findings for the macro objects.
- Browser rendering was not verified in this execution environment; DOM integration and responsive CSS were checked through the automated tests and source review.

Deploy the migration and both Edge Function source files before publishing the static portal files. Deploy the function with JWT verification enabled. The SQL filename matches the version recorded in the project's migration history. The original GitHub Pages site publishes from `main`; the private Portal 2.0 site is separate.
