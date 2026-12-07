# MWA Identity Investigation — Phantom "This app's identity could not be verified."

- **Status:** INVESTIGATED & DOCUMENTED (No speculative identity edits made)
- **Severity:** LOW (Non-blocking warning; wallet authorization and connection succeed normally)
- **Observed Prompt in Phantom:** `"This app's identity could not be verified."`

## Root Cause Verification

Inspected `src/features/core/data-access/app-providers.tsx`:

```ts
const identity: AppIdentity = { name: 'Sol Guard Ai', uri: 'sol-guard-ai://sol-guard-ai' }
```

Inspected `@solana-mobile/mobile-wallet-adapter-protocol` (`AppIdentity = Readonly<{ uri?: string; icon?: string; name?: string }>`), `app.json`, and the merged release `AndroidManifest.xml`:

1. **Custom URI Scheme Instead of Verifiable `https://` Origin:**
   - `identity.uri` is currently set to `'sol-guard-ai://sol-guard-ai'`, a custom deep-link scheme rather than an `https://` origin.
   - MWA wallet apps (including Phantom on Android) verify app identity by pairing `identity.uri` (`https://<domain>`) with Android Digital Asset Links (`https://<domain>/.well-known/assetlinks.json`) and Android `intent-filter` / package signature verification. A custom scheme cannot be verified over HTTPS against Digital Asset Links.
2. **Missing `assetlinks.json` / Verified Domain Hosting:**
   - No verified HTTPS domain hosts `/.well-known/assetlinks.json` binding `com.anonymous.sol_guard_ai` and the release signing certificate SHA-256 fingerprint (`0A:DB:2D:93:34:8F:FC:43:F8:F2:08:DE:B3:68:6B:87:14:DF:E5:84:D7:F3:34:46:D0:DB:FA:98:5B:49:14:9E`) yet.
   - Additionally, `app.json` / `AndroidManifest.xml` currently register only custom scheme intent filters (`sol-guard-ai`, `exp+sol-guard-ai`), without an `autoVerify="true"` HTTPS App Link `intent-filter` matching a verified domain.
3. **Missing `identity.icon` and Name Casing Mismatch:**
   - `identity.icon` is omitted (under the MWA specification, `icon` is a relative path resolved against `identity.uri`, e.g., `'favicon.png'`, when `uri` is HTTPS).
   - `identity.name` is `'Sol Guard Ai'` instead of `'SolGuard AI'`.

## Exact Requirements to Eliminate the Warning in Production

1. **Finalize Android Package ID (Recommended Before Store Launch):**
   - Replace `com.anonymous.sol_guard_ai` with the final branded reverse-domain package ID if intended for Play Store / dApp Store publication (changing package ID later creates a new store listing and invalidates old `assetlinks.json` bindings).
2. **Host Digital Asset Links (`https://<domain>/.well-known/assetlinks.json`):**
   - Serve `application/json` over HTTPS (no redirects) on a controlled brand domain (for example, `https://solguard.app/.well-known/assetlinks.json` or an app landing domain — avoid sharing a raw API-proxy origin unless intentionally serving public static assets):
     ```json
     [
       {
         "relation": ["delegate_permission/common.handle_all_urls"],
         "target": {
           "namespace": "android_app",
           "package_name": "com.anonymous.sol_guard_ai",
           "sha256_cert_fingerprints": [
             "0A:DB:2D:93:34:8F:FC:43:F8:F2:08:DE:B3:68:6B:87:14:DF:E5:84:D7:F3:34:46:D0:DB:FA:98:5B:49:14:9E"
           ]
         }
       }
     ]
     ```
   - _(Note: If Play App Signing is later enabled on Google Play, also include Play's app-signing certificate SHA-256 fingerprint alongside the upload/release keystore fingerprint.)_
3. **Host App Icon at `${identity.uri}/${identity.icon}` & Configure App Identity:**
   - Ensure `https://<domain>/favicon.png` (or `/icon.png`) resolves with HTTP `200` over HTTPS.
   - Update `app-providers.tsx`:
     ```ts
     const identity: AppIdentity = {
       icon: 'favicon.png',
       name: 'SolGuard AI',
       uri: 'https://<domain>',
     }
     ```
4. **Add Verified HTTPS Android App Link Intent Filter (If Required for App Link Verification):**
   - Register an `https` `intent-filter` with `android:autoVerify="true"` for `<data android:scheme="https" android:host="<domain>" />` in `app.json` (`android.intentFilters`) / `AndroidManifest.xml`, then verify on physical Android device via `adb shell pm get-app-links <package_id>`.

## Current Impact Assessment

- **Does NOT break or block** Phantom Mobile Wallet Adapter authorization, connection, balance queries, or transaction activity.
- Classified as **non-blocking `LOW` / informational** for physical-device testing, and recommended before public v1.0.0 store release once an official domain is chosen.
