# Step 1 Report — AUD-01: Wallet Authorization and Cluster Isolation

- **Status:** COMPLETED & VERIFIED
- **Severity Addressed:** HIGH
- **Files Created:**
  - `src/features/wallet/data-access/cluster-authorization-cache.ts`
  - `src/features/wallet/data-access/async-storage-authorization-cache.ts`
- **Files Modified:**
  - `src/features/core/data-access/app-providers.tsx`

## Root Cause Analysis

`@wallet-ui/react-native-kit` (`MobileWalletProvider`) initializes an internal `AuthorizationStore` using a single unscoped `AsyncStorageCache('authorization-cache')` when no `cache` prop is supplied. When the user switches clusters in Settings -> Cluster (`ClusterProvider` updates `cluster.id`), `AppWalletProviders` updated `cluster`, which updated `chain` inside `MobileWalletProvider`, **but** the `AuthorizationStore` and `authorization-cache` key remained unchanged. As a result, a Devnet `authToken` and `selectedAccount` continued rendering as `"Connected"` on Mainnet or Testnet.

## Technical Implementation

1. **Cluster-Scoped Cache Registry (`src/features/wallet/data-access/cluster-authorization-cache.ts`):**
   - Keys each cluster's persisted session under `authorization-cache:${clusterId}` (for example, `authorization-cache:solana:devnet`, `authorization-cache:solana:mainnet`, `authorization-cache:solana:testnet`).
   - Returns a stable `WalletAuthorizationCache` object instance per `clusterId` so `MobileWalletProvider` (`storeState.cache !== cache`) avoids unnecessary resets on unrelated renders while immediately creating a fresh `AuthorizationStore` when `cluster.id` changes.
   - Implements a safe one-time migration (`ensureLegacyMigrated`) for legacy unscoped `'authorization-cache'` data: moves it once into `'authorization-cache:solana:devnet'` only if no Devnet scoped session exists yet, and clears the ambiguous unscoped key so it cannot leak into Mainnet or Testnet. On transient storage errors, `legacyMigrationPromise` resets so later operations retry safely.
2. **AsyncStorage Backing Adapter (`src/features/wallet/data-access/async-storage-authorization-cache.ts`):**
   - Matches `@wallet-ui/react-native-kit`'s internal JSON revival contract using `address()` from `@solana/kit` and `@react-native-async-storage/async-storage` (used by `@wallet-ui/react-native-kit` directly, since `createAsyncStorageCache` is not re-exported from `@wallet-ui/react-native-kit` top-level `exports`).
3. **Provider Wiring (`src/features/core/data-access/app-providers.tsx`):**
   - `AppWalletProviders` resolves `walletCache = useMemo(() => walletAuthCacheRegistry.getCache(cluster.id), [cluster.id])` and passes `cache={walletCache}` to `<MobileWalletProvider>`.

## Validation Results

| Check                                                                                         | Outcome                                                                                                                                                                                                                                                |
| :-------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Targeted Step 1 test (`test-step1-wallet-auth.mjs` via `node --experimental-transform-types`) | PASS (`exit 0`) — verified stable cache refs, Devnet/Mainnet/Testnet isolation, disconnect scoping, safe legacy migration without overwriting scoped sessions, cluster switch store reset, restart rehydration, and migration retry on transient error |
| `npx tsc --noEmit`                                                                            | PASS (`exit 0`)                                                                                                                                                                                                                                        |
| `npm run lint:check`                                                                          | PASS (`exit 0`)                                                                                                                                                                                                                                        |
| `npm run format:check`                                                                        | PASS (`exit 0`)                                                                                                                                                                                                                                        |

_Physical device testing of live Phantom Devnet <-> Mainnet switching remains deferred until all audit steps complete._
