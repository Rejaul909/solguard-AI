# Step 3 Report — AUD-03: Mainnet RPC Configuration

- **Status:** COMPLETED & VERIFIED
- **Severity Addressed:** MEDIUM
- **Files Modified:**
  - `src/features/cluster/data-access/cluster-store.ts`
  - `src/features/settings/settings-feature-cluster.tsx`

## Findings & Design Rationale

1. **Why Mainnet Starts with an Empty Default RPC URL (`url: ''`):**
   - Inherited intentionally from the Solana Mobile / Wallet-UI Expo starter design (`DEFAULT_CLUSTERS` in `cluster-store.ts`): `Devnet` (`https://api.devnet.solana.com`) and `Testnet` (`https://api.testnet.solana.com`) are pre-enabled, whereas `Mainnet` (`solana:mainnet`) and `Localhost` (`solana:localnet`) intentionally start empty (`isEnabled: false`) so wallet RPC traffic does not silently hit shared rate-limited public Mainnet endpoints.
   - Independently, Risk Intelligence (`resolveMainnetRpcUrl()` in `risk-data-api.ts`) and `.skr`/Seeker Genesis Token hooks (`mainnet-rpc.ts`) always run against Mainnet (`useTokenRisk` automatically prefers a user-configured enabled `solana:mainnet` RPC when present and falls back to `DEFAULT_MAINNET_RPC_URL`).
2. **Identified UX & Validation Gaps:**
   - `updateClusterUrl()` previously persisted any non-empty string without URL syntax/scheme validation (`isEnabled: url.trim().length > 0`), which could store a malformed URL in MMKV and crash `@solana/kit` `createSolanaClient`.
   - `SettingsFeatureCluster` gave no dedicated explanation when `Mainnet` was disabled or reminder to tap `Mainnet` in the cluster list after saving a new URL to make it active.

## Technical Implementation

1. **RPC URL Validation & Sanitization (`src/features/cluster/data-access/cluster-store.ts`):**
   - Added `isValidClusterRpcUrl()` requiring a valid `http://` or `https://` URL with non-empty hostname before storing or enabling any cluster.
   - Invalid URLs throw `'Enter a valid http:// or https:// RPC URL.'` without mutating MMKV; corrupted persisted entries hydrate safely as disabled (`isEnabled: false`) and fall back cleanly.
   - Preserved `DEFAULT_CLUSTERS` Mainnet empty string (`url: ''`) so no unreliable shared public RPC is silently introduced.
2. **Clear Disabled-Cluster & Activation Messaging (`src/features/settings/settings-feature-cluster.tsx`):**
   - When the selected cluster has `!selectedCluster.isEnabled`, renders an explicit status notice (`"${selectedCluster.label} has no RPC URL configured and is currently disabled."`) and, for `solana:mainnet`, guides the user to enter their preferred HTTPS Mainnet RPC URL.
   - When saving a URL for a non-active cluster, status explicitly guides: `"<Cluster> URL saved. Tap <Cluster> above to make it active."`

## Validation Results

| Check                                                                                            | Outcome                                                                                                                                                                                                                                    |
| :----------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Targeted Step 3 test (`test-step3-mainnet-config.mjs` via `node --experimental-transform-types`) | PASS (`exit 0`) — verified Devnet/Testnet/Mainnet defaults, invalid URL rejection, custom Mainnet RPC persistence across restart, switching across all clusters, disable fallback, last-cluster guard, reset, and corrupted state recovery |
| Regression (`test-step1-wallet-auth.mjs`)                                                        | PASS (`exit 0`)                                                                                                                                                                                                                            |
| `npx tsc --noEmit`                                                                               | PASS (`exit 0`)                                                                                                                                                                                                                            |
| `npm run lint:check`                                                                             | PASS (`exit 0`)                                                                                                                                                                                                                            |
| `npm run format:check`                                                                           | PASS (`exit 0`)                                                                                                                                                                                                                            |
