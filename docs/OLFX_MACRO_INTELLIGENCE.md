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


## Terminal expansion — November 30, 2026

Four accessible tabs (Panorama, Mercados, Histórico, Calendario), a four-asset selector, conditional scenarios, a three-pillar/four-market pressure matrix and changes versus each indicator's previous observation. Interpretation remains descriptive and preserves incomplete coverage. Comparisons use the last available observation in each calendar month, retain original units on independent axes and leave missing months blank; this is not a correlation or causality estimate.

The upcoming-event ribbon and Today/Tomorrow/This week/Upcoming filters use official BLS and BEA iCalendar schedules plus the Fed's meeting-calendar HTML. FRED release dates supplement matching macro categories but **FOMC Press Release dates from FRED are excluded**: daily target-rate updates are not FOMC decisions. The Fed meeting parser uses the final meeting day and leaves the hour unconfirmed, as its meeting schedule specifies dates. All source URLs are available in each event detail. Impact is an explicit OLFX editorial classification, not a provider rating. Event times convert New York daylight-saving time into UTC on the server and display in America/Puerto_Rico. Date-only events have no countdown. Events show separately labeled last-known observations when a linked series exists, never fabricated future actuals, forecasts or surprise values.

Feeds refresh with the shared cache. Provider failures produce visible notices and five-minute retries. The agenda covers selected US macro releases up to 90 days where available, not breaking-news headlines. Sources may revise dates; no paid Trading Economics key is required for this new agenda. Backend payload version 4 invalidates the prior payload format through the same atomic lease.

When a primary BLS/BEA feed is available, its categories suppress secondary FRED calendar dates entirely, including differing dates. FRED acts only as a date-only fallback for an unavailable primary source. This avoids presenting conflicting calendars as distinct releases.

## Atelier visual redesign — November 30, 2026

Rebuilt the scoped stylesheet and the workspace composition. Desktop now has a side navigation rail, a segmented asset selector and a split hero featuring the selected market and a six-month economic series. Mobile uses horizontal navigation and a vertically composed hero. The primary chart switches between real yield, nominal 10Y yield and CPI, with actual observation values and dates accessible by pointer or keyboard. Eight indicator sparklines use each series' latest available observations; empty histories do not produce decorative data. Existing market scenarios, comparisons, official calendar, date filters and methodology remain available.

The presentation uses an obsidian palette with restrained gold accents, a serif/monospace hierarchy, larger readable text, rounded surfaces and subtle entrance motion disabled under reduced-motion preferences. A corresponding light appearance follows the portal's existing mode. Original OLON logos remain in the header and navigation rail. No backend, credentials, account permissions or macro interpretation rules changed.

Validation includes hero series selection, keyboard observation exploration, scenario navigation, vertical tab keyboard navigation, existing regressions, CSS parsing and syntax checks. The isolated design preview was inspected in Chrome using the saved public-economic snapshot. Desktop navigation, market matrix and agenda were reviewed; a 390px iframe provides mobile layout QA without changing live account state.


## Inflation availability and agenda impact — November 30, 2026

Payload version 5 adds explicit inflation availability metadata. BLS returned October 2026 indexes but has no October 2025 baseline, so an annual transform correctly ends in September. The annual history and values remain intact; cards identify the last valid annual observation and the missing latest comparison. When the latest annual baseline is missing, the inflation pillar may use changes in both CPI and core **monthly, not seasonally adjusted** rates. Both rates must cover the same latest month, have consecutive prior-month comparisons, be within the existing freshness limit and not be retained data. The alternative basis and seasonal limitation are visible in the hero and methodology. No annual rate is interpolated. The same ±0.05 percentage-point directional threshold applies to changes in these monthly rates. Missing, stale or nonconsecutive monthly inputs keep coverage partial. A valid consecutive annual comparison restores the annual basis.

The agenda and next-event ribbon accept only Alto and Medio impact; Bajo and unknown categories are hidden in all date filters. High impact has a red badge/border and medium impact an orange badge/border, with text labels for accessibility and separate light-mode colors. The agenda shows period totals, clearer time labels and a compact mobile layout. The next-event ribbon selects the earliest relevant event, so an imminent medium release is not skipped for a later high-impact release. All times remain in Puerto Rico.
