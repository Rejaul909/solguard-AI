# Step 5 Report — AUD-05: Android Release Packaging Review

- **Status:** COMPLETED & VERIFIED (No risky build-flag modifications made; existing safe release settings retained)
- **Severity Addressed:** LOW
- **Files Inspected:**
  - `android/gradle.properties`
  - `android/app/build.gradle`
  - `android/app/proguard-rules.pro`
  - `android/app/build/outputs/apk/release/app-release.apk`
  - `node_modules/expo-dev-launcher/expo-dev-launcher-gradle-plugin/src/main/kotlin/expo/modules/devlauncher/DevLauncherPlugin.kt`
  - `node_modules/expo-dev-launcher/android/build.gradle` & `node_modules/expo-dev-menu/android/build.gradle`

## Packaging & Release Tooling Findings

1. **Development-Only Tooling (`expo-dev-client` & `EX_DEV_CLIENT_NETWORK_INSPECTOR`):**
   - Verified directly in `DevLauncherPlugin.kt`: bytecode instrumentation for `OkHttpClient.Builder` (`ExpoNetworkInspectOkHttpAppInterceptor` / `ExpoNetworkInspectOkHttpNetworkInterceptor`) runs **only** on debug variants (`if (!isDebugVariant(variant, reactExtension)) return@onVariants`). `EX_DEV_CLIENT_NETWORK_INSPECTOR=true` in `android/gradle.properties` has **zero effect** on release APKs while keeping dev-client debugging functional.
   - Verified directly in `expo-dev-launcher/android/build.gradle` and `expo-dev-menu/android/build.gradle`: unless `expo.devlauncher.configureInRelease=true` / `expo.devmenu.configureInRelease=true` are set (neither is set), release builds compile `src/disableInRelease/java` and `src/disableInRelease/res` no-op stubs. Only harmless metadata flags (`EXDevMenuIsOnboardingFinished=true`, `EXDevMenuShowsAtLaunch=false`) appear in the merged manifest.
2. **Release APK Size & Native Breakdown (`46,668,201` bytes / `44.50` MiB):**
   - `lib/arm64-v8a/`: `32.56` MB (`~73%` of APK, uncompressed due to `expo.useLegacyPackaging=false` / `extractNativeLibs="false"`, allowing direct memory-mapping without copying `.so` files onto internal flash). Primary native contributors: `libQuickCrypto.so` (`9.01` MB), `libreactnative.so` (`6.72` MB), `libhermesvm.so` (`2.58` MB), `libreanimated.so` (`1.59` MB), `libexpo-modules-core.so` (`1.52` MB), `libappmodules.so` (`1.29` MB), `libc++_shared.so` (`1.23` MB), `libworklets.so` (`1.23` MB), `libNitroModules.so` (`0.93` MB), `libreact_codegen_rnscreens.so` (`0.93` MB).
   - `assets/index.android.bundle`: `5.88` MB (`6,163,756` bytes compressed).
   - `classes.dex` & Java/Kotlin resources: `3.80` MB.
   - `res/`: **`1.75` MB** (`1.20` MB `resources.arsc` + drawables/mipmaps/XML).
3. **Resource Shrinking & R8/ProGuard Evaluation:**
   - `android.enableMinifyInReleaseBuilds=true` (R8 code shrinking/obfuscation with `proguard-android-optimize.txt` + `proguard-rules.pro` keep rules for Reanimated/TurboModules), `android.enablePngCrunchInReleaseBuilds=true`, `hermesEnabled=true`, and single-ABI `reactNativeArchitectures=arm64-v8a` are already active.
   - Keeping `android.enableShrinkResourcesInReleaseBuilds` at `false` is intentional and lower-risk: total `res/` is only `1.75` MB, so resource shrinking offers negligible size reduction (`< 1 MB`) while risking unintended removal of dynamically looked-up splash/drawable resources if enabled without a verified `res/raw/keep.xml` and physical-device test pass.
4. **Package ID & Signing Preservation:**
   - Preserved `com.anonymous.sol_guard_ai`, `versionCode 1`, `versionName "1.0.0"`, and `signingConfigs.release` untouched per Rules 8 and 9. Note that adopting an AAB (`bundleRelease`) for Google Play or a reverse-domain package ID before first public listing remains an optional pre-store step.

## Decision & Validation

No unnecessary or speculative edits were applied to `android/gradle.properties` or `android/app/build.gradle`.

| Check                               | Outcome                                                                      |
| :---------------------------------- | :--------------------------------------------------------------------------- |
| `npx tsc --noEmit`                  | PASS (`exit 0`)                                                              |
| `npm run lint:check`                | PASS (`exit 0`)                                                              |
| `npm run format:check`              | PASS (`exit 0`)                                                              |
| APK entry audit (`app-release.apk`) | PASS — verified native, DEX, Hermes bundle, and resource footprint breakdown |
