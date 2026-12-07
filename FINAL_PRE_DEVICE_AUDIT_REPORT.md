# SolGuard AI — Final Pre-Device Audit Report

- **Project:** SolGuard AI (`D:\sol-guard-ai`)
- **Audit Mode:** Controlled Sequential Pre-Release Hardening, Signed Release Build & APK Security Verification
- **Android Package ID (Unchanged):** `com.anonymous.sol_guard_ai` (`versionCode 1`, `versionName 1.0.0`, `minSdkVersion 24`, `targetSdkVersion 36`, `application-label 'SolGuard AI'`)
- **Release Signing Configuration:** `D:\SolGuard-Keys\solguard-release.jks` / alias `solguard-release`
- **Production CoinGecko Proxy (Not Redeployed):** `https://solguard-coingecko-proxy.vercel.app`
- **Verified Release APK:** `android/app/build/outputs/apk/release/app-release.apk` (`46,643,941` bytes, built `12/6/2026 9:50:16 PM`, SHA-256 `CCE3100DE6471865E7FC78D1BA8EC6507F721F25A11BD67646E19FCB8DBAE8BF`)
- **Git Status:** Uncommitted working tree changes on `9351f1a chore: initial commit`; zero commits or pushes performed; APK not installed on physical device

---

## 1. Original Findings & Final Status

| Audit ID         | Original Severity      | Finding                                                                                        | Final Status                                                                                                                                                          | Step Report                                                                                                |
| :--------------- | :--------------------- | :--------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| **AUD-01**       | **HIGH**               | MWA authorization session persisted globally across cluster switches                           | **RESOLVED & BUNDLED** (cluster-scoped AsyncStorage cache + safe legacy migration verified inside release bundle)                                                     | [STEP1_WALLET_AUTH_REPORT.md](file:///D:/sol-guard-ai/STEP1_WALLET_AUTH_REPORT.md)                         |
| **AUD-02**       | **MEDIUM**             | `android:allowBackup="true"` lacked exclusions for AsyncStorage MWA `authToken` DBs            | **RESOLVED & COMPILED INTO APK** (`res/Qq.xml` `@xml/backup_rules` & `res/4j.xml` `@xml/data_extraction_rules` verified inside APK via `aapt2`)                       | [STEP2_ANDROID_BACKUP_SECURITY_REPORT.md](file:///D:/sol-guard-ai/STEP2_ANDROID_BACKUP_SECURITY_REPORT.md) |
| **AUD-03**       | **MEDIUM**             | Mainnet empty default URL & missing cluster RPC validation / disabled UX notice                | **RESOLVED & BUNDLED** (safe empty Mainnet default retained without unreliable public RPC; `http/https` validation & disabled/activation guidance in Settings)        | [STEP3_MAINNET_CONFIGURATION_REPORT.md](file:///D:/sol-guard-ai/STEP3_MAINNET_CONFIGURATION_REPORT.md)     |
| **AUD-04**       | **LOW**                | Proxy `coins/:id` matched `/api/coingecko/coins/list` & lacked safe percent-decode error guard | **RESOLVED LOCALLY** (`list`/`categories` blocked -> `404` & `safeDecodePathSegment` -> `400`; **Vercel production NOT redeployed** — optional separate deploy later) | [STEP4_PROXY_SECURITY_REPORT.md](file:///D:/sol-guard-ai/STEP4_PROXY_SECURITY_REPORT.md)                   |
| **AUD-05**       | **LOW**                | Release packaging review (`EX_DEV_CLIENT_NETWORK_INSPECTOR`, `shrinkResources`, R8)            | **VERIFIED IN APK** (`ExpoNetworkInspect: 0` inside release bundle; R8 minification, PNG crunching, `arm64-v8a` retained without risky resource shrinking)            | [STEP5_RELEASE_PACKAGING_REPORT.md](file:///D:/sol-guard-ai/STEP5_RELEASE_PACKAGING_REPORT.md)             |
| **AUD-06**       | **LOW**                | UI theme choice was not persisted across restarts                                              | **RESOLVED & BUNDLED** (`sol-guard-ai:theme` verified in Hermes release bundle; MMKV-backed pre-render synchronous hydration)                                         | [STEP6_THEME_PERSISTENCE_REPORT.md](file:///D:/sol-guard-ai/STEP6_THEME_PERSISTENCE_REPORT.md)             |
| **AUD-07**       | **INFO**               | Unused starter `/tools` routes & template UI                                                   | **RESOLVED & VERIFIED ABSENT FROM APK** (`src/app/tools` & `src/features/tools` removed; `/tools/wallet-actions: 0` in release bundle)                                | [STEP7_LEGACY_ROUTES_REPORT.md](file:///D:/sol-guard-ai/STEP7_LEGACY_ROUTES_REPORT.md)                     |
| **MWA Identity** | **LOW (Non-Blocking)** | Phantom warning: `"This app's identity could not be verified."`                                | **INVESTIGATED & DOCUMENTED** (requires `https://` `AppIdentity.uri`, `icon`, `.well-known/assetlinks.json`, and App Link filter before store release)                | [MWA_IDENTITY_INVESTIGATION.md](file:///D:/sol-guard-ai/MWA_IDENTITY_INVESTIGATION.md)                     |

---

## 2. Files Modified, Created & Removed Across Steps 1–7

- **Created (Source & Android XML):**
  - `src/features/wallet/data-access/cluster-authorization-cache.ts`
  - `src/features/wallet/data-access/async-storage-authorization-cache.ts`
  - `src/features/shell/data-access/theme-store.ts`
  - `android/app/src/main/res/xml/backup_rules.xml`
  - `android/app/src/main/res/xml/data_extraction_rules.xml`
- **Modified (Source & Config):**
  - `src/features/core/data-access/app-providers.tsx`
  - `src/features/cluster/data-access/cluster-store.ts`
  - `src/features/settings/settings-feature-cluster.tsx`
  - `src/features/shell/data-access/use-theme.ts`
  - `src/app/_layout.tsx`
  - `src/features/wallet/util/create-sign-in-payload.tsx`
  - `android/app/src/main/AndroidManifest.xml`
  - `server/coingecko-proxy.mjs`
- **Removed (Dead Legacy Code):**
  - `src/app/tools/{_layout.tsx, index.tsx, wallet-actions.tsx}`
  - `src/features/tools/{tools-feature-*.tsx, ui/tools-ui-*.tsx}`

---

## 3. Static, Regression & Live Backend Verification Results

| Check / Suite                          | Command                                                                    | Outcome             |
| :------------------------------------- | :------------------------------------------------------------------------- | :------------------ |
| TypeScript                             | `npx tsc --noEmit`                                                         | **PASS** (exit `0`) |
| ESLint                                 | `npm run lint:check`                                                       | **PASS** (exit `0`) |
| Prettier                               | `npm run format:check`                                                     | **PASS** (exit `0`) |
| Phase 8 Branding & Polish              | `node .../test-phase8-polish.mjs`                                          | **PASS** (exit `0`) |
| Vercel Proxy Adapter                   | `node --experimental-transform-types .../test-vercel-proxy-adaptation.mjs` | **PASS** (exit `0`) |
| Markets API & Source Security          | `node --experimental-transform-types .../test-markets-proxy-upgrade.mjs`   | **PASS** (exit `0`) |
| Live Production Proxy Verification     | `node --experimental-transform-types .../live-verify-vercel-prod.mjs`      | **PASS** (exit `0`) |
| Step 1 Wallet Auth & Cluster Isolation | `node --experimental-transform-types .../test-step1-wallet-auth.mjs`       | **PASS** (exit `0`) |
| Step 3 Mainnet Config                  | `node --experimental-transform-types .../test-step3-mainnet-config.mjs`    | **PASS** (exit `0`) |
| Step 4 Proxy Security                  | `node --experimental-transform-types .../test-step4-proxy-security.mjs`    | **PASS** (exit `0`) |
| Step 6 Theme Persistence               | `node --experimental-transform-types .../test-step6-theme-persistence.mjs` | **PASS** (exit `0`) |
| Step 7 Legacy Routes                   | `node .../test-step7-navigation-routes.mjs`                                | **PASS** (exit `0`) |
| Watchlist Store & Batch                | `node --experimental-transform-types .../test-watchlist-phase4.mjs`        | **PASS** (exit `0`) |
| Scanner API                            | `node --experimental-transform-types .../test-scanner-api.mjs`             | **PASS** (exit `0`) |
| Risk Data Acquisition (Phase 5.2)      | `node --experimental-transform-types .../test-risk-data-phase5_2.mjs`      | **PASS** (exit `0`) |
| Risk Scoring Engine (Phase 5.3)        | `node --experimental-transform-types .../test-risk-scoring-phase5_3.mjs`   | **PASS** (exit `0`) |
| Risk UI Hook (Phase 5.4)               | `node --experimental-transform-types .../test-risk-ui-hook-phase5_4.mjs`   | **PASS** (exit `0`) |

---

## 4. Rebuilt Signed APK Verification Results (Step 5)

| Verification Check         | Tool / Method                                                                | Result   | Observed Output                                                                                                                                                                                                                                                                                                 |
| :------------------------- | :--------------------------------------------------------------------------- | :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APK Existence & Size       | `Get-Item app-release.apk`                                                   | **PASS** | `D:\sol-guard-ai\android\app\build\outputs\apk\release\app-release.apk` (`46,643,941` bytes, modified `12/6/2026 9:50:16 PM`, `1,201` ZIP entries)                                                                                                                                                              |
| APK SHA-256                | `Get-FileHash -Algorithm SHA256`                                             | **PASS** | `CCE3100DE6471865E7FC78D1BA8EC6507F721F25A11BD67646E19FCB8DBAE8BF`                                                                                                                                                                                                                                              |
| APK Signature Verification | `apksigner.bat verify --verbose --print-certs`                               | **PASS** | `Verifies`, v2 scheme `true` (1 RSA-2048 signer: `CN=Rejaul karim, OU=Engineering, O=SolGuard AI, L=Sylhet, ST=sylhet, C=BD`), cert SHA-256 `0adb2d93348ffc43f8f208deb3686b8714dfe584d7f33446d0dbfa985b49149e`                                                                                                  |
| Package ID & Version       | `aapt2.exe dump badging`                                                     | **PASS** | `name='com.anonymous.sol_guard_ai' versionCode='1' versionName='1.0.0'`, `minSdkVersion='24'`, `targetSdkVersion='36'`, `application-label:'SolGuard AI'`                                                                                                                                                       |
| Permissions                | `aapt2.exe dump permissions`                                                 | **PASS** | `INTERNET`, `ACCESS_NETWORK_STATE`, `VIBRATE`, `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE` (`maxSdkVersion='32'`), `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` (`SYSTEM_ALERT_WINDOW` absent)                                                                                                               |
| Backup Exclusions in APK   | `aapt2.exe dump xmltree` (`AndroidManifest.xml`, `res/Qq.xml`, `res/4j.xml`) | **PASS** | `allowBackup=true`, `fullBackupContent=@0x7f130000` (`res/Qq.xml`), `dataExtractionRules=@0x7f130001` (`res/4j.xml`), excluding `RKStorage*` and `AsyncStorage*` from `<full-backup-content>`, `<cloud-backup>`, and `<device-transfer>`                                                                        |
| Production Proxy in Bundle | Scan `assets/index.android.bundle` (`6,138,384` bytes Hermes)                | **PASS** | `https://solguard-coingecko-proxy.vercel.app: 1`; `sol-guard-ai:theme: 1`; `authorization-cache: 1`                                                                                                                                                                                                             |
| Secret & Dev Scan in APK   | Scan APK ZIP entries & Hermes bundle                                         | **PASS** | `0` hits for `COINGECKO_API_KEY`, `x-cg-pro-api-key`, `x-cg-demo-api-key`, `pro-api.coingecko.com`, `CG-`, `http://127.0.0.1:8787`, `SOLGUARD_KEYSTORE_PASSWORD`, `solguard-release`, `storePassword`, `keyPassword`, `/tools/wallet-actions`, `ExpoNetworkInspect`; `0` `.jks`/`.keystore`/`.env` files in APK |

---

## 5. Remaining Warnings, Risks & Vercel Deployment Status

1. **Vercel Backend Deployment:** **Not required** for physical-device APK testing (`https://solguard-coingecko-proxy.vercel.app` is live and serving all required client endpoints with HTTP `200`). A separate approved Vercel redeploy of `server/coingecko-proxy.mjs` is only needed if you want AUD-04 hardening (`404` on `/api/coingecko/coins/list` and `400` on invalid `%` encodings) active on production.
2. **Phantom MWA Identity Warning (`LOW`, Non-Blocking):** Until `identity.uri` is moved to an `https://` origin hosting `.well-known/assetlinks.json` and `identity.icon` (`MWA_IDENTITY_INVESTIGATION.md`), Phantom displays `"This app's identity could not be verified."` while allowing authorization/signing cleanly.
3. **Public Mainnet RPC Rate Limits:** Public `https://api.mainnet-beta.solana.com` enforces burst `429` limits on Risk Intelligence authority lookups (handled safely as `Insufficient Data`, never fabricated).
4. **Placeholder Package ID & v2-Only Signing:** `com.anonymous.sol_guard_ai` and APK Signature Scheme v2 remain unchanged as instructed; consider adopting a branded reverse-domain package ID and v3 signing before public dApp Store / Play Store submission.

---

## 6. Manual Physical-Device Verification Checklist (Next Step After Approval)

1. Install rebuilt `android/app/build/outputs/apk/release/app-release.apk` on physical device (only after user approval).
2. Connect Phantom on **Devnet**, switch to **Mainnet** (after configuring a custom Mainnet RPC in Settings -> Cluster), confirm UI shows Disconnected for un-authorized Mainnet cleanly, then switch back to Devnet to confirm Devnet session persistence.
3. Cold-restart app and verify persisted cluster session, Watchlist, Cluster URLs, and **Theme preference** (`Dark` / `Light` / `System`) restore cleanly without flicker.
4. Verify live Markets, Home charts, Scanner, Risk Intelligence (`USDC`, `BONK`, `PYUSD`), `.skr` / SGT badges, and Wallet Balance/Activity on device.
5. Verify `sol-guard-ai://` deep link and confirm `/tools` is no longer reachable.

---

## 7. Final Release Readiness Verdict

- **Signed Release APK Built & Cryptographically Verified:** **YES (`PASS`)**
- **All Static, Security & Regression Checks:** **PASS**
- **Ready for Physical-Device Installation & Testing (Awaiting Approval):** **YES**
