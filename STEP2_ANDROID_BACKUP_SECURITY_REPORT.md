# Step 2 Report — AUD-02: Android Backup Security

- **Status:** COMPLETED & VERIFIED
- **Severity Addressed:** MEDIUM
- **Files Created:**
  - `android/app/src/main/res/xml/backup_rules.xml`
  - `android/app/src/main/res/xml/data_extraction_rules.xml`
- **Files Modified:**
  - `android/app/src/main/AndroidManifest.xml`

## Storage & Data Sensitivity Audit

1. **Sensitive Wallet Session Data (`AsyncStorage`):**
   - `@wallet-ui/react-native-kit` and our cluster-scoped `async-storage-authorization-cache.ts` persist `WalletAuthorization` (`authToken`, `accounts`, `selectedAccount`) in Android AsyncStorage under `authorization-cache:*`.
   - Verified in `@react-native-async-storage/async-storage` (`ReactDatabaseSupplier.java` and `StorageSupplier.kt`) that Android stores AsyncStorage inside SQLite/Room databases at `databases/RKStorage` (classic) and `databases/AsyncStorage` (Storage vNext), along with WAL/journal sidecars (`-journal`, `-wal`, `-shm`).
2. **Non-Sensitive Application Preferences (`MMKV`):**
   - `appStorage` (`src/features/core/data-access/app-storage.ts`, id `'sol-guard-ai'`) stores cluster config (`wallet-ui:cluster`), watchlist mints (`sol-guard-ai:watchlist`), and UI theme preferences in `files/mmkv/` (`HybridMMKVPlatformContext.kt`).
   - _Design decision:_ Rather than blindly setting `android:allowBackup="false"` (which breaks Watchlist/Settings restoration across backups and device transfers), backup remains enabled for non-sensitive MMKV preferences while AsyncStorage wallet authorization databases are explicitly excluded from **both** cloud backup and device-to-device transfers.

## Technical Implementation

1. **`android/app/src/main/res/xml/backup_rules.xml` (Android 6–11 / API <= 30 `<full-backup-content>`):**
   - Excludes `domain="database"` paths `RKStorage`, `RKStorage-journal`, `RKStorage-wal`, `RKStorage-shm`, `AsyncStorage`, `AsyncStorage-journal`, `AsyncStorage-wal`, and `AsyncStorage-shm`.
2. **`android/app/src/main/res/xml/data_extraction_rules.xml` (Android 12+ / API 31+ `<data-extraction-rules>`):**
   - Applies the exact same `database` exclusions inside **both** `<cloud-backup>` and `<device-transfer>` so paired MWA `authToken`s cannot be extracted via cloud backup or copied implicitly to another physical device.
3. **`android/app/src/main/AndroidManifest.xml`:**
   - Added `android:fullBackupContent="@xml/backup_rules"` and `android:dataExtractionRules="@xml/data_extraction_rules"` to `<application>` while keeping `android:allowBackup="true"`.
   - _Expo Prebuild Note:_ Because `/android` is gitignored/maintained directly, running `expo prebuild --clean` in the future would regenerate `AndroidManifest.xml`; keep these two XML rules or add an Expo config plugin if prebuild regeneration is ever adopted.

## Validation Results

| Check                                                                                                                                         | Outcome                                                                                                                                                                      |
| :-------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merged Release Manifest Inspection (`android/app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml`) | PASS — confirms `android:allowBackup="true"`, `android:dataExtractionRules="@xml/data_extraction_rules"`, and `android:fullBackupContent="@xml/backup_rules"` merged cleanly |
| `.\gradlew.bat :app:processReleaseMainManifest :app:processReleaseResources --offline`                                                        | PASS (`BUILD SUCCESSFUL`, exit `0`)                                                                                                                                          |
| `npx tsc --noEmit`                                                                                                                            | PASS (`exit 0`)                                                                                                                                                              |
| `npm run lint:check`                                                                                                                          | PASS (`exit 0`)                                                                                                                                                              |
| `npm run format:check`                                                                                                                        | PASS (`exit 0`)                                                                                                                                                              |
| `test-step1-wallet-auth.mjs`                                                                                                                  | PASS (`exit 0`)                                                                                                                                                              |
