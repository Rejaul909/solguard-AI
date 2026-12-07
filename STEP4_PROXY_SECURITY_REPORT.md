# Step 4 Report — AUD-04: Production Proxy Allowlist

- **Status:** COMPLETED & VERIFIED (Local backend hardened & verified; existing production deployment left untouched per Rule 13)
- **Severity Addressed:** LOW
- **Files Modified:**
  - `server/coingecko-proxy.mjs`

## Investigation Summary

1. **Unintended `coins/:id` Collection Matching:**
   - `buildUpstreamRequest` matched `/api/coingecko/coins/:id` against `COIN_ID_RE = /^[a-z0-9-]+$/i`, excluding only `'markets'`.
   - As a result, `/api/coingecko/coins/list` (CoinGecko's full coin directory) and `/api/coingecko/coins/categories` matched `:id` and proxied upstream (`HTTP 200` on the currently deployed Vercel service).
2. **Malformed Percent-Encoding Edge Case:**
   - Direct calls to `decodeURIComponent(...)` in dynamic route extractors (`/coins/:id`, `/market_chart`, `/contract/:address`, `/onchain/...`) threw uncaught `URIError` on malformed percent-encoded segments (`%E0%A4%A`), causing `api/proxy.mjs` to return `500` instead of `400`.
3. **`/coins/markets` Query Validation:**
   - Existing regression tests (`test-markets-proxy-upgrade.mjs`) verify `/api/coingecko/coins/markets` defaults cleanly to `vs_currency=usd`, while `validateCommonQueryParams()` enforces strict bounds on `per_page` (`1..250`), `page` (`1..1000`), `ids` (max 50, regex-checked), `category`, and booleans.

## Technical Implementation

- Updated `server/coingecko-proxy.mjs`:
  - Added `RESERVED_COINS_COLLECTION_SEGMENTS = new Set(['list', 'categories'])` so `/api/coingecko/coins/list` and `/api/coingecko/coins/categories` (case-insensitive) return `null` -> `404 ROUTE_NOT_FOUND` (`Unsupported CoinGecko proxy endpoint.`).
  - Added `safeDecodePathSegment()` across all dynamic path segments so invalid percent-encoding cleanly returns HTTP `400` instead of throwing `URIError`.
  - Preserved all allowlisted Home, Markets, Scanner, and Watchlist routes, `405 METHOD_NOT_ALLOWED` for non-GET/OPTIONS methods (`api/proxy.mjs`), `503 COINGECKO_KEY_NOT_CONFIGURED` fail-closed behavior, and server-only `x-cg-pro-api-key` injection.
- _Deployment Note:_ Per Rule 13 (_"No production deployment"_), Vercel was **not** redeployed. The existing production endpoint continues serving the prior allowlist until a future approved Vercel deploy pushes this updated `server/coingecko-proxy.mjs`.

## Validation Results

| Check                                                                           | Outcome                                                                                                                                                                                                                               |
| :------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Targeted Step 4 test (`test-step4-proxy-security.mjs` local + live prod probes) | PASS (`exit 0`) — verified `/api/coingecko/coins/list` -> `404`, `/coins/categories` -> `404`, malformed `%E0%A4%A` -> `400` locally; verified valid `200`, `404`, `400`, `405` against `https://solguard-coingecko-proxy.vercel.app` |
| `test-vercel-proxy-adaptation.mjs`                                              | PASS (`exit 0`)                                                                                                                                                                                                                       |
| `test-markets-proxy-upgrade.mjs`                                                | PASS (`exit 0`)                                                                                                                                                                                                                       |
| `live-verify-vercel-prod.mjs`                                                   | PASS (`exit 0`)                                                                                                                                                                                                                       |
