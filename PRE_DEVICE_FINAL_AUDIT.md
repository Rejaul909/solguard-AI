# SolGuard AI — Pre-Device Final Release Audit

- **Project:** SolGuard AI (`D:\sol-guard-ai`)
- **Audit Mode:** Audit-Only (zero source, configuration, dependency, signing, or Git modifications performed)
- **Target Android Package ID:** `com.anonymous.sol_guard_ai`
- **Release APK Inspected:** `android/app/build/outputs/apk/release/app-release.apk` (`v1.0.0` / `versionCode 1`)
- **Production Proxy:** `https://solguard-coingecko-proxy.vercel.app`
- **Audit Date:** 2026-12-06

---

## 1. Executive Summary

SolGuard AI passes static type-checking (`tsc --noEmit`), linting (`expo lint`), formatting (`prettier --check .`), production proxy verification, deterministic Risk Intelligence scoring suites, and APK bundle secret scanning with **zero `CRITICAL` security blockers** and **zero leaked API keys or signing secrets**. The built release APK (`46,668,201` bytes) is properly signed with the SolGuard AI RSA-2048 release certificate (APK Signature Scheme v2) and embeds `https://solguard-coingecko-proxy.vercel.app` cleanly inside `assets/index.android.bundle`.

At the same time, the audit identified **1 `HIGH`**, **2 `MEDIUM`**, and several `LOW` / `INFORMATIONAL` findings that should be reviewed prior to public store distribution (though none block initial physical-device verification):

- **HIGH — Wallet session state is not invalidated or scoped across cluster switches:** Switching clusters (`Devnet` / `Testnet` / `Mainnet`) updates `ClusterProvider` and `MobileWalletProvider`'s `chain` prop, but `@wallet-ui/react-native-kit` stores authorization globally under AsyncStorage key `authorization-cache` without clearing or scoping by `cluster.id`. A previously authorized account and `authToken` remain displayed as `"Connected"` after switching clusters.
- **MEDIUM — `android:allowBackup="true"` permits backup extraction of MWA session cache:** `AndroidManifest.xml` enables Android Auto Backup without `fullBackupContent` / `dataExtractionRules` exclusions, allowing AsyncStorage (`authorization-cache` storing MWA `authToken`) and MMKV state to be included in backups.
- **MEDIUM — Default Mainnet cluster starts disabled until user configures RPC URL:** In `DEFAULT_CLUSTERS` (`cluster-store.ts`), `solana:mainnet` has `url: ''` (`isEnabled: false`), so Mainnet wallet connection is disabled out of the box unless a custom RPC URL is entered in Settings -> Cluster. Meanwhile, Risk Intelligence and `.skr`/SGT checks always target Mainnet independently.
- **LOW (Expected / Non-Blocking) — Phantom `"This app's identity could not be verified."` warning:** Root cause confirmed in `app-providers.tsx` (`identity.uri = 'sol-guard-ai://sol-guard-ai'`, no `https://` Digital Asset Links domain or `identity.icon`). Authorization and connection still succeed.

**Overall Release Readiness:** **CONDITIONAL GO for Physical-Device Testing** (`PASS` on security hygiene, CoinGecko proxy isolation, deterministic Risk Scoring, and core TypeScript/runtime suites; physical-device MWA & UI pass still required for MWA interactions, and `HIGH`/`MEDIUM` findings above are recommended prior to dApp Store / Play Store submission).

---

## 2. Wallet & Network Audit

### 2.1 Phase 1 Audit Summary Table

| Area             | Check                                          | Observed Implementation                                                                                                                                                    | Result      | Severity |
| :--------------- | :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------- | :------- |
| Cluster Config   | Devnet & Testnet defaults                      | `DEFAULT_CLUSTERS` defines Devnet (`https://api.devnet.solana.com`) and Testnet (`https://api.testnet.solana.com`), enabled by default                                     | PASS        | INFO     |
| Cluster Config   | Mainnet default                                | `solana:mainnet` in `DEFAULT_CLUSTERS` has `url: ''` (`isEnabled: false`) until configured in `SettingsFeatureCluster`                                                     | NOTE        | MEDIUM   |
| Cluster Config   | Cluster persistence                            | `createClusterProps()` persists `{ clusterId, clusters }` in MMKV (`appStorage` id `'sol-guard-ai'`, key `'wallet-ui:cluster'`)                                            | PASS        | INFO     |
| Cluster Sync     | Session invalidation on cluster switch         | `@wallet-ui/react-native-kit` `MobileWalletProvider` retains `authorization-cache` across `cluster.id` changes                                                             | FAIL        | HIGH     |
| RPC Routing      | Wallet balance & activity RPCs                 | `useGetBalance` and `useGetTransactionSignatures` read `client` + `[cluster.id, cluster.url, address]` query keys                                                          | PASS        | INFO     |
| RPC Routing      | Risk Intelligence RPC isolation                | `resolveMainnetRpcUrl()` rejects `devnet`, `testnet`, `localhost`, `127.0.0.1` and defaults to `https://api.mainnet-beta.solana.com`                                       | PASS        | INFO     |
| RPC Routing      | `.skr` Domain & SGT verification               | `mainnetRpc` queries `https://api.mainnet-beta.solana.com` regardless of active cluster (tokens live on Mainnet)                                                           | PASS        | INFO     |
| MWA Lifecycle    | Connect & Cancel error handling                | `WalletUiConnectButton` invokes `connect()`, detects `ERROR_ASSOCIATION_CANCELLED` / `CancellationException` / `"Local association cancelled by user"`, offers retry toast | PASS        | INFO     |
| MWA Lifecycle    | Disconnect behavior                            | `wallet.disconnect()` calls `deauthorizeSessions()` -> `persist(null)` (clears local cache only; does not call remote `wallet.deauthorize`)                                | PARTIAL     | LOW      |
| MWA Lifecycle    | Persistence across app restart                 | `MobileWalletProvider` hydrates `AsyncStorageCache('authorization-cache')` on mount (`store.fetch()`)                                                                      | DEVICE TEST | INFO     |
| MWA State        | Phantom `"Incorrect Mode"` on mismatch         | Expected MWA behavior when Phantom cluster setting differs from active `cluster.id`                                                                                        | EXPECTED    | INFO     |
| Identity Warning | `"This app's identity could not be verified."` | `identity` uses custom scheme `'sol-guard-ai://sol-guard-ai'` with no HTTPS Digital Asset Links or `icon`                                                                  | EXPLAINED   | LOW      |
| Navigation       | Wallet connected card shortcuts                | `WalletFeatureConnected` links to `/wallet/activity` and `/settings`; `WalletFeatureEntry` links to `/settings/cluster` when disconnected                                  | PASS        | INFO     |

### 2.2 Detailed Findings

1. **Cluster State & RPC Separation (`src/features/cluster/data-access/cluster-store.ts`, `src/features/cluster/data-access/cluster-provider.tsx`)**
   - `DEFAULT_CLUSTER_ID` is `'solana:devnet'`.
   - When `setCluster(clusterId)` is called from `AppClusterSwitcher` (`src/features/core/ui/app-cluster-switcher.tsx`), `$clusterId` and `$cluster` update synchronously and persist immediately to MMKV (`APP_CLUSTER_STORAGE_KEY = 'wallet-ui:cluster'`).
   - `ClusterProvider` recreates `client` via `useMemo(() => createSolanaClient(cluster), [cluster])`. `useGetBalance` and `useGetTransactionSignatures` include `cluster.id` and `cluster.url` in React Query keys, ensuring Devnet RPC calls are not served from cached Mainnet responses and vice versa.
   - Because `solana:mainnet` starts with `url: ''` (`isEnabled: false`), tapping Mainnet in `AppClusterSwitcher` selects it for editing in `SettingsFeatureCluster` without activating it until a valid RPC URL is saved.
   - `resolveMainnetRpcUrl()` in `src/features/risk-intelligence/data-access/risk-data-api.ts` explicitly prevents Devnet/Testnet/loopback URLs from ever being used for SPL/Token-2022 risk checks, matching the Risk Intelligence card's `"Mainnet"` chip. Similarly, `src/features/wallet/data-access/mainnet-rpc.ts` targets `https://api.mainnet-beta.solana.com` for `.skr` domains and Seeker Genesis Token verification.

2. **Cluster Switch Session Synchronization (`node_modules/@wallet-ui/react-native-kit/dist/index.native.mjs`, `src/features/core/data-access/app-providers.tsx`)**
   - In `AppWalletProviders`, `<MobileWalletProvider cluster={cluster} identity={identity}>` updates `mobileWalletConfig.chain` when `cluster.id` changes.
   - However, `MobileWalletProvider` initializes a single `AsyncStorageCache('authorization-cache')` via `defaultCache.current` and only calls `setStoreState(...)` when `storeState.cache !== cache`.
   - Changing `cluster` neither clears `authorization-cache` nor partitions cache keys by `cluster.id`. Consequently, switching from Devnet to Mainnet (after configuring Mainnet RPC) or Testnet keeps `selectedAccount` and the prior cluster's `authToken` active in UI state as `"Connected"`. Re-authorizing only triggers when a subsequent MWA action hits `ERROR_AUTHORIZATION_FAILED` or the user manually disconnects.

3. **Wallet Disconnect & MWA Protocol Behavior**
   - Calling `wallet.disconnect()` invokes `deauthorizeSessions()`, which runs `await persist(null)` (`AsyncStorage.removeItem('authorization-cache')` and `$authorization.set(null)`). Old wallet addresses are immediately cleared from React state and local storage.
   - It does **not** invoke MWA `wallet.deauthorize({ auth_token })` on Phantom (`deauthorizeSession(wallet)` is exposed separately and requires an active `transact()` session). In Phantom, the app permission entry remains authorized inside Phantom until revoked there or overwritten on fresh `authorize`.

4. **Root Cause of Phantom Warning: `"This app's identity could not be verified."`**
   - Inspected `src/features/core/data-access/app-providers.tsx`:
     ```ts
     const identity: AppIdentity = { name: 'Sol Guard Ai', uri: 'sol-guard-ai://sol-guard-ai' }
     ```
   - Inspected `AndroidManifest.xml` merged output (`<queries>` includes `<data android:scheme="solana-wallet" />`; `<intent-filter>` handles `sol-guard-ai` and `exp+sol-guard-ai`).
   - Under Solana Mobile Wallet Adapter verification rules used by Android wallets such as Phantom:
     - `identity.uri` must be an **`https://` origin** hosting an Android Digital Asset Links file (`https://<domain>/.well-known/assetlinks.json`) binding the domain to package `com.anonymous.sol_guard_ai` and release signing certificate SHA-256 `0A:DB:2D:93:34:8F:FC:43:F8:F2:08:DE:B3:68:6B:87:14:DF:E5:84:D7:F3:34:46:D0:DB:FA:98:5B:49:14:9E`.
     - `identity.icon` is also omitted (relative path resolved against `identity.uri` per MWA spec).
     - `identity.name` reads `'Sol Guard Ai'` instead of `'SolGuard AI'`.
   - Because `'sol-guard-ai://sol-guard-ai'` is a custom scheme rather than a verifiable `https://` origin with `.well-known/assetlinks.json`, Phantom displays `"This app's identity could not be verified."` as a **non-blocking informational warning**, and user authorization + connection proceed normally.

5. **Device-Only Verification Remaining (Not Executed in Audit-Only Pass)**
   - Live Phantom Devnet connect -> kill/restart app -> verify persistence.
   - Live Phantom Mainnet connect (after entering custom Mainnet RPC) -> verify live Mainnet balance & activity.
   - Intentional cluster mismatch between app and Phantom to observe expected `"Incorrect Mode"` prompt.

---

## 3. Core Feature Audit

### 3.1 Verification Matrix & Automated Checks Executed

All checks below were executed directly during this audit session on unmodified workspace files. _(Note: `node` TypeScript scripts using parameter properties in error constructors require `--experimental-transform-types` on Node `v24.22.1`.)_

| Check / Suite           | Scope                                                                                                                                                                                                                | Command / Runner                                                           | Outcome         |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------- | :-------------- |
| TypeScript check        | Entire `src/` project                                                                                                                                                                                                | `npx tsc --noEmit`                                                         | PASS (exit `0`) |
| ESLint check            | Repo lint rules                                                                                                                                                                                                      | `npm run lint:check`                                                       | PASS (exit `0`) |
| Formatting check        | Prettier consistency                                                                                                                                                                                                 | `npm run format:check`                                                     | PASS (exit `0`) |
| Phase 8 polish checks   | Branding assets, manifest/gradle release settings, UI checks                                                                                                                                                         | `node .../test-phase8-polish.mjs`                                          | PASS (exit `0`) |
| Proxy adapter checks    | `server/coingecko-proxy.mjs` + Vercel serverless adapter + prod HTTPS guard + CORS                                                                                                                                   | `node --experimental-transform-types .../test-vercel-proxy-adaptation.mjs` | PASS (exit `0`) |
| Markets API & security  | Client Markets API, 4 chart timeframes, search, verified mint guard, retry policy, 0 secrets in `src/`                                                                                                               | `node --experimental-transform-types .../test-markets-proxy-upgrade.mjs`   | PASS (exit `0`) |
| Live production proxy   | Real HTTP requests to `https://solguard-coingecko-proxy.vercel.app` (SOL market, 4 charts, Global, 6 popular tokens, Ecosystem 50, Search, Batch, 405/404/400)                                                       | `node --experimental-transform-types .../live-verify-vercel-prod.mjs`      | PASS (exit `0`) |
| Scanner API             | Address validation, error taxonomy (`429`/`503`/network/malformed), live USDC, BONK, unlisted `111...`                                                                                                               | `node --experimental-transform-types .../test-scanner-api.mjs`             | PASS (exit `0`) |
| Watchlist Store & Batch | MMKV persistence simulation, deduplication, URL sanitization, batched prices (`USDC`/`BONK`/partial 429)                                                                                                             | `node --experimental-transform-types .../test-watchlist-phase4.mjs`        | PASS (exit `0`) |
| Risk Data Acquisition   | Mainnet RPC enforcement, stale RugCheck exclusion, Token-2022 parsing, `volumeToLiquidityRatio`, live USDC/BONK/PYUSD/unlisted                                                                                       | `node --experimental-transform-types .../test-risk-data-phase5_2.mjs`      | PASS (exit `0`) |
| Risk Scoring Engine     | Deterministic 14-signal scoring, 0–100 clamp, Token-2022 25-pt cap, 65% coverage gate (`Insufficient Data`), `controlContextNotice`, live USDC (`35` Moderate Risk), BONK (`0` Low Risk), PYUSD (`78` Critical Risk) | `node --experimental-transform-types .../test-risk-scoring-phase5_3.mjs`   | PASS (exit `0`) |
| Risk React Query Hook   | `useTokenRisk` retry rules, deduplication, Watchlist cache reuse, live `analyzeTokenRisk`                                                                                                                            | `node --experimental-transform-types .../test-risk-ui-hook-phase5_4.mjs`   | PASS (exit `0`) |

### 3.2 Screen & Feature Findings

- **Home (`HomeFeatureEntry`, `HomeUiWalletCard`, `HomeUiMarketCard`, `HomeUiSolChart`, `HomeUiGlobalMarketCard`, `HomeUiPopularTokensCard`):**
  - Renders SOL/USD live overview, `1H` / `24H` / `7D` / `30D` interactive price charts, Global crypto overview, Popular Solana Tokens (`SOL`, `USDC`, `BONK`, `JUP`, `RAY`, `PYUSD`), and `Wallet Overview` card via production CoinGecko proxy and Wallet hooks.
- **Markets (`MarketsFeatureEntry`, `MarketsFeatureDetail`, `POPULAR_SOLANA_TOKENS`):**
  - Search (`enabled: trimmed.length >= 2`), category ecosystem feed (`per_page=50`), detail route (`/(tabs)/markets/[id]`), and verified Solana mint resolution (`resolveVerifiedSolanaMint`) before offering Scanner / Risk Intelligence / Watchlist navigation.
- **Scanner (`ScannerFeatureEntry`, `token-scanner-api.ts`, `useTokenScan`):**
  - Validates Base58 Solana mint addresses (`validateSolanaMintAddress`), fetches CoinGecko + GeckoTerminal via production proxy (`EXPO_PUBLIC_COINGECKO_PROXY_URL`) when configured (`getConfiguredProxyUrl()`), with fallback to public CoinGecko/GeckoTerminal endpoints if proxy env is absent in standalone JS tests. Note: because `EXPO_PUBLIC_COINGECKO_PROXY_URL` is baked into the release APK bundle, Scanner & Watchlist batch requests route through `https://solguard-coingecko-proxy.vercel.app`.
- **Risk Intelligence (`RiskFeatureEntry`, `risk-data-api.ts`, `risk-scoring-engine.ts`, `useTokenRisk`):**
  - Preserves 14 tracked signals, `PASS`/`WARN`/`CRITICAL`/`UNKNOWN` severities, `>= 65%` coverage threshold (`Insufficient Data` below 65%), deterministic score clamping (`0–100`), Token-2022 25-point cap, `controlContextNotice` for verified custodial issuers (e.g. USDC `35` Moderate Risk), and 90-day RugCheck staleness cutoff (`rc.isStale` marks `lpLockedPct` & `mutableMetadata` `UNKNOWN` with `'RugCheck ... report is stale and excluded.'`).
- **Watchlist (`WatchlistFeatureEntry`, `watchlist-store.ts`, `useWatchlistMarketData`, `useWatchlistTokenDetails`):**
  - Persisted in MMKV under `sol-guard-ai:watchlist`, sanitizes non-HTTP(S) `logoUrl`s, prevents duplicate mint entries, batches multi-token prices cleanly.
- **Settings (`SettingsFeatureEntry`, `SettingsFeatureCluster`, `ShellUiThemeSwitcher`):**
  - Includes **Network -> Cluster**, **Appearance -> Theme** (`Dark`, `Light`, `System`), and **About** (`SolGuard AI v1.0.0`).
  - **Language Settings:** No language/localization selector or i18n framework exists in the codebase (`N/A`).
  - **Theme Persistence (`LOW`):** `setTheme(theme)` calls `Uniwind.setTheme(theme)` in memory without writing the preference to `appStorage` (`MMKV`), so manual Light/Dark overrides rely on Uniwind runtime behavior rather than explicit MMKV persistence across cold app kills.
- **Routing (`src/app/`):**
  - Six bottom tabs confirmed: `Home`, `Markets`, `Scanner`, `Watchlist`, `Intelligence`, `Wallet`. Settings is a root stack screen (`settings`, `settings/cluster`) opened from header navigation.
  - Legacy template route `src/app/tools/` (`index.tsx`, `wallet-actions.tsx`) remains registered in `RootStack` (`src/app/_layout.tsx:28`) though unlinked from tabs/buttons (`create-sign-in-payload.tsx` references `/tools` only as a resource string).

---

## 4. Release Security Audit

### 4.1 Phase 3 Audit Summary Table

| Category           | Check                                                    | Observed Output / Evidence                                                                                                                                                                                 | Status | Severity |
| :----------------- | :------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----- | :------- |
| APK Identity       | Package ID & Version                                     | `com.anonymous.sol_guard_ai`, `versionCode=1`, `versionName=1.0.0`, `minSdkVersion=24`, `targetSdkVersion=36`                                                                                              | NOTE   | LOW      |
| APK Signature      | `apksigner verify --verbose --print-certs`               | Verified `true` (v2=true; v1/v3/v4=false); 1 RSA-2048 signer (`CN=Rejaul karim, O=SolGuard AI`); cert SHA-256 `0adb2d93348ffc43f8f208deb3686b8714dfe584d7f33446d0dbfa985b49149e`                           | PASS   | INFO     |
| APK Hash           | SHA-256 (`app-release.apk`, `46,668,201` bytes)          | `A2019329924B8DE5213BE93FAF5EAEBD84F31AE776AF4E20FB30EC6789D8630E`                                                                                                                                         | PASS   | INFO     |
| Bundle Secret Scan | `assets/index.android.bundle` (`6,163,756` bytes Hermes) | `solguard-coingecko-proxy.vercel.app: 1`; **0** matches for `COINGECKO_API_KEY`, `x-cg-pro-api-key`, `x-cg-demo-api-key`, `pro-api.coingecko.com`, `CG-`, `keystore`                                       | PASS   | INFO     |
| Production Proxy   | Auth & health                                            | `/health` -> `200` (`authenticated: true`, `plan: "analyst"`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`)                                                                                | PASS   | INFO     |
| Production Proxy   | Security controls                                        | `POST /health` -> `405`, `/api/coingecko/asset_platforms` -> `404`, `/.env.local` -> `404`, `/robots.txt` -> `200 Disallow: /`, traversal `coins/../../etc/passwd` -> `403`, evil `Origin` -> `ACAO: null` | PASS   | INFO     |
| Production Proxy   | Route regex bypass (`coins/:id`)                         | `GET /api/coingecko/coins/list` returned **`200`** (matched `coins/:id`); `GET /api/coingecko/coins/markets` without query returned **`200`**                                                              | WARN   | LOW      |
| Android Manifest   | Permissions & Exported Components                        | Only `INTERNET`, `VIBRATE`, `ACCESS_NETWORK_STATE`, `maxSdkVersion=32` storage permissions; `SYSTEM_ALERT_WINDOW` removed; only `MainActivity` & `DUMP`-guarded `ProfileInstallReceiver` exported          | PASS   | INFO     |
| Android Manifest   | Backup flag (`android:allowBackup`)                      | Merged manifest sets `android:allowBackup="true"` with no `fullBackupContent` / `dataExtractionRules` excluding `AsyncStorage` (`authorization-cache`) or MMKV                                             | WARN   | MEDIUM   |
| Gradle Config      | Release minification & dev flag                          | `enableMinifyInReleaseBuilds=true`, `enablePngCrunchInReleaseBuilds=true`, `shrinkResources` default `false`, `EX_DEV_CLIENT_NETWORK_INSPECTOR=true` in `gradle.properties`                                | NOTE   | LOW      |
| Repo Hygiene       | Git ignores & tracked secrets                            | `.gitignore` ignores `.env.local` and `android/keystore.properties`; `git ls-files ".env*" "*keystore*" "*.jks"` returned empty                                                                            | PASS   | INFO     |
| Dependencies       | `npm audit --omit=dev --json`                            | `0` critical, `0` high, `0` low, `3` moderate (`minimatch` GHSA-g3hv-75wg-m249 & GHSA-c859-jr93-m5j4 via `@expo/fingerprint` -> `expo`, tooling-only transitive)                                           | NOTE   | LOW      |

### 4.2 Detailed Security Analysis

1. **Signing & Keystore Protection:**
   - Release signing uses `D:\SolGuard-Keys\solguard-release.jks` (outside workspace, inaccessible to workspace sandbox) and untracked `android/keystore.properties` (verified ignored via `git check-ignore -v`).
   - `apksigner verify` confirms valid APK Signature Scheme v2 (`Verified using v2 scheme: true`). APK Signature Scheme v3/v3.1 is `false` (acceptable for initial release; v3 supports future key rotation).
2. **API Key & Credential Isolation:**
   - `COINGECKO_API_KEY` exists solely in Vercel environment / untracked `.env.local` and is injected server-side (`server/coingecko-proxy.mjs:547`) via `'x-cg-pro-api-key'`.
   - Scanning both `src/` and compiled Hermes bytecode (`assets/index.android.bundle`) confirms zero API keys, zero `pro-api.coingecko.com` hosts, and zero private key/seed handling in the app.
3. **Production Backend Security Probes (`https://solguard-coingecko-proxy.vercel.app`):**
   - Verified `POST` rejection (`405`), CORS origin restriction (`Origin: https://evil.example.com` omitted `Access-Control-Allow-Origin`), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` on `/health`, `403` on path traversal (`coins/../../etc/passwd`), and `404` on `/api/coingecko/asset_platforms` and `/.env.local`.
   - **Minor allowlist gap:** Because `coins/:id` matches any single path segment, `/api/coingecko/coins/list` (large CoinGecko full-coin catalog response) is proxied as `200`, and `/api/coingecko/coins/markets` succeeds with no query params (default top 100). Additionally, `server/coingecko-proxy.mjs`'s `DEFAULT_RATE_LIMIT_MAX = 120` counter lives in per-instance memory, so Vercel serverless horizontal scaling/cold starts reset buckets per instance.
4. **Android Manifest & Storage Security:**
   - Merged `AndroidManifest.xml` has minimal permissions (`INTERNET`, `VIBRATE`, `ACCESS_NETWORK_STATE`, and legacy `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE` capped at `maxSdkVersion="32"`). `SYSTEM_ALERT_WINDOW` is removed (`tools:node="remove"`).
   - `targetSdkVersion="36"` enforces Android's default prohibition on cleartext HTTP traffic.
   - `android:allowBackup="true"` exposes AsyncStorage (`authorization-cache` containing the MWA `authToken` & public account) and MMKV state to Android ADB/cloud backup unless disabled or restricted via `fullBackupContent` / `dataExtractionRules`.
5. **Working Tree Hygiene (`git status --short`):**
   - Repo currently has uncommitted Phase 7/8/signing changes (modified `app.json`, `package.json`, `.gitignore`, UI/feature files; deleted legacy `src/app/(wallet)/`; untracked `server/`, `api/`, `vercel.json`, `.vercelignore`, `public/`, `PROJECT_PROGRESS.md`, `src/features/{home,markets,scanner,watchlist,risk-intelligence}/`). No secret files are tracked or staged.

---

## 5. Confirmed Issues

| ID         | Severity   | Component                                                                                     | Confirmed Finding & Evidence                                                                                                                                                                                                                                                         |
| :--------- | :--------- | :-------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AUD-01** | **HIGH**   | Wallet / Cluster (`@wallet-ui/react-native-kit`, `app-providers.tsx`, `cluster-provider.tsx`) | Switching clusters in Settings -> Cluster changes `MobileWalletProvider` `chain` (`cluster.id`) without invalidating or scoping `AsyncStorageCache('authorization-cache')`. Old cluster `authToken` and `selectedAccount` stay `"Connected"` in UI state across cluster transitions. |
| **AUD-02** | **MEDIUM** | Android Security (`AndroidManifest.xml:57`)                                                   | Merged manifest sets `android:allowBackup="true"` without backup exclusion rules, permitting cloud/ADB backup of AsyncStorage (`authorization-cache` MWA `authToken`) and MMKV persistence.                                                                                          |
| **AUD-03** | **MEDIUM** | Cluster Defaults (`cluster-store.ts:57-60`)                                                   | `solana:mainnet` is configured in `DEFAULT_CLUSTERS` with `url: ''` (`isEnabled: false`), leaving Mainnet disabled until the user manually supplies a custom Mainnet RPC URL in Settings.                                                                                            |
| **AUD-04** | **LOW**    | Proxy Allowlist (`server/coingecko-proxy.mjs`, prod proxy)                                    | `coins/:id` matches `/api/coingecko/coins/list` (`HTTP 200`), and `/api/coingecko/coins/markets` responds (`HTTP 200`) with empty query string; rate limiting is warm-instance local memory only.                                                                                    |
| **AUD-05** | **LOW**    | Android Build & Identity (`app.json`, `android/gradle.properties`, `app-providers.tsx`)       | Placeholder package ID `com.anonymous.sol_guard_ai`; APK uses v2 signing only (no v3/v3.1); `shrinkResources` is `false`; `EX_DEV_CLIENT_NETWORK_INSPECTOR=true` in `gradle.properties`; `identity.name` is `'Sol Guard Ai'` (casing mismatch with `'SolGuard AI'`).                 |
| **AUD-06** | **LOW**    | Theme Persistence (`src/features/shell/data-access/use-theme.ts:96-98`)                       | `setTheme()` calls `Uniwind.setTheme(theme)` without writing to `appStorage` (`MMKV`), so manual theme choices are not explicitly persisted via app storage.                                                                                                                         |
| **AUD-07** | **INFO**   | Router Surface (`src/app/_layout.tsx:28`, `src/app/tools/`)                                   | Legacy template route `/tools` and `/tools/wallet-actions` remain registered in `RootStack` though unlinked in app navigation.                                                                                                                                                       |

---

## 6. Suspected Issues / Items Requiring Physical-Device Verification

- **MWA Wallet Session Restart Persistence:** Verified in `@wallet-ui/react-native-kit` source (`store.fetch()` on mount), requires cold app kill & relaunch on physical Android device to confirm `authorization-cache` rehydrates cleanly in release Hermes build.
- **Phantom Devnet vs. Mainnet Flow:** Real Phantom association, `Incorrect Mode` mismatch alert, and SOL balance + signature refresh after manual cluster switching could not be executed in this audit-only offline pass.
- **Seeker / `.skr` Domain & SGT Resolution Under Real Wallet:** Verified in hook source (`use-get-primary-skr-domain.ts`, `use-has-seeker-genesis-token.ts`); live end-to-end rendering depends on connecting a physical wallet holding `.skr` / SGT on Mainnet.
- **Android 13–16 Adaptive Icon, Splash, Keyboard & Navigation Bar Insets:** Requires physical device verification across Light and Dark system themes on target `app-release.apk`.
- **Unreachable External RPC Rate Limits:** Public `https://api.mainnet-beta.solana.com` aggressively rate-limits (`429`) rapid bursts; real-device Mainnet wallet + Risk Intelligence stress testing should verify UX error/retry recovery under `429`.

---

## 7. Known Limitations, Expected Behavior & Non-Blocking Warnings

- **Phantom `"This app's identity could not be verified."` (Non-Blocking Warning):** Expected when `identity.uri` is a custom scheme (`'sol-guard-ai://sol-guard-ai'`) without an `https://` origin serving `.well-known/assetlinks.json` for `com.anonymous.sol_guard_ai`. Does not block MWA authorization or signing.
- **Phantom `"Incorrect Mode"` on Cluster Mismatch (Expected Behavior):** Expected MWA protocol rejection when Phantom's active network (e.g., Mainnet) differs from the `chain` requested by SolGuard AI (e.g., `solana:devnet`).
- **Settings Language Control:** Multi-language / i18n localization is not an implemented feature in SolGuard AI (`N/A`); Settings manages Network Cluster, Theme, and About info.
- **Wallet Disconnect Scope:** Upstream `@wallet-ui/react-native-kit` `disconnect()` clears local authorization storage only (`deauthorizeSessions()`) and does not remotely revoke the authorization record inside Phantom.
- **`npm audit` 3 Moderate Advisories:** `minimatch` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`) inside `@expo/fingerprint` -> `expo` only affects build/CLI tooling and is not part of mobile runtime execution (`0` critical, `0` high).

---

## 8. Missing Test Coverage

1. **No `"test"` script in `package.json`:** Automated regression suites currently live outside the repository in scratch `.mjs` files and require Node `v24` `--experimental-transform-types` rather than a first-party Jest/Vitest workspace command.
2. **Zero React Native component / UI / navigation tests:** Screens (`Home`, `Markets`, `Scanner`, `Watchlist`, `Intelligence`, `Wallet`, `Settings`) lack automated Jest + React Native Testing Library render, theme, empty/error state, and route-transition tests.
3. **No MWA wallet session integration tests:** No automated unit or mocked-`transact` tests covering `AppWalletProviders` cluster switching, disconnect state clearing, canceled association recovery, or restart hydration.
4. **No automated Theme / Cluster UI persistence tests:** `SettingsFeatureCluster` validation/reset flows and `ShellUiThemeSwitcher` behavior have no component tests.
5. **No Android instrumented / Detox / Maestro E2E tests** running against the signed release APK on emulator/device.

---

## 9. Recommended Fixes (Prioritized — Not Applied)

1. **[HIGH] Invalidate or partition wallet authorization when `cluster.id` changes (`AUD-01`):**
   - Pass a cluster-scoped `cache` to `MobileWalletProvider` (e.g., `createAsyncStorageCache(\`authorization-cache:\${cluster.id}\`)`or reset authorization via`deauthorizeSessions()`when`cluster.id`changes in`AppWalletProviders`). Note: `MobileWalletProvider`already detects`storeState.cache !== cache`and rebuilds the store + re-fetches cleanly when`cache` identity changes per cluster.
2. **[MEDIUM] Disable Android backups or exclude sensitive caches (`AUD-02`):**
   - Set `android:allowBackup="false"` in `app.json` / `AndroidManifest.xml` (or add `android:dataExtractionRules` + `android:fullBackupContent` excluding AsyncStorage and MMKV files) so MWA `authToken` data is never backed up in plaintext.
3. **[MEDIUM] Decide on default Mainnet RPC availability (`AUD-03`):**
   - Either provide a default Mainnet RPC URL (ideally a dedicated/rate-limited Mainnet RPC or `https://api.mainnet-beta.solana.com` if acceptable) or add clear UI onboarding copy on Wallet / Settings explaining that users must configure a Mainnet RPC URL before Mainnet wallet connections become `Ready`.
4. **[LOW] Configure verifiable MWA `AppIdentity` for production release (Identity Warning):**
   - Host `https://<your-domain>/.well-known/assetlinks.json` containing package `com.anonymous.sol_guard_ai` (or final reverse-domain package ID) and release cert SHA-256 `0A:DB:2D:93:34:8F:FC:43:F8:F2:08:DE:B3:68:6B:87:14:DF:E5:84:D7:F3:34:46:D0:DB:FA:98:5B:49:14:9E`, update `identity` to `{ name: 'SolGuard AI', uri: 'https://<your-domain>', icon: 'favicon.png' }`, and re-test Phantom connection to eliminate the unverified identity warning.
5. **[LOW] Tighten CoinGecko proxy route allowlist (`AUD-04`):**
   - Explicitly deny `/api/coingecko/coins/list` (and validate non-empty `ids` or `category` query parameters on `/api/coingecko/coins/markets`) in `server/coingecko-proxy.mjs`, and consider Vercel KV / Upstash rate limiting if abuse protection is required across serverless instances.
6. **[LOW] Harden release packaging & persist theme (`AUD-05`, `AUD-06`, `AUD-07`):**
   - Persist theme preference in `appStorage` (`MMKV`) alongside cluster/watchlist, consider enabling `shrinkResources` + APK v3 signing, set `EX_DEV_CLIENT_NETWORK_INSPECTOR=false` for release config, adopt a branded package ID (e.g., `com.solguard.ai`) before first public dApp Store / Play Store upload (remembering package ID changes create a new app listing and require updating `assetlinks.json`), and remove or gate unused `/tools` routes if not intended for end users.
7. **[INFO] Commit/integrate regression suites into repo (`Missing Test Coverage`):**
   - Move regression suites into `tests/` and wire `"test"` in `package.json`, plus add MWA session + UI component tests.

---

## 10. Overall Release Readiness Assessment

- **Static Code Quality, Scoring Engine, CoinGecko Proxy Security & Secret Hygiene:** **READY**
- **Physical-Device Pre-Release Validation (`app-release.apk`):** **READY TO PROCEED** — No critical blockers prevent installing and running full on-device verification.
- **Public Store Release (Solana dApp Store / Google Play):** **HOLD FOR TARGETED HARDENING** — Recommend resolving **AUD-01** (cluster-scoped wallet session state), **AUD-02** (`allowBackup="false"`), deciding on **AUD-03** (default Mainnet RPC UX), hosting `.well-known/assetlinks.json` + HTTPS `AppIdentity` to clear Phantom's unverified warning, and finalizing package ID branding before publishing v1.0.0.
