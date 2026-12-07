import type { Cache, SolanaClusterId, WalletAuthorization, WalletAuthorizationCache } from '@wallet-ui/react-native-kit'

export const LEGACY_AUTHORIZATION_CACHE_KEY = 'authorization-cache'
export const DEFAULT_MIGRATION_TARGET_CLUSTER_ID = 'solana:devnet' as SolanaClusterId

export function getClusterAuthorizationCacheKey(clusterId: SolanaClusterId): string {
  return `${LEGACY_AUTHORIZATION_CACHE_KEY}:${clusterId}`
}

export interface ClusterAuthorizationCacheRegistryConfig {
  createBackingCache: (storageKey: string) => Cache<WalletAuthorization | undefined>
  legacyMigrationTargetClusterId?: SolanaClusterId
}

export interface ClusterAuthorizationCacheRegistry {
  getCache: (clusterId: SolanaClusterId) => WalletAuthorizationCache
}

/**
 * Provides stable per-cluster WalletAuthorizationCache instances so MobileWalletProvider
 * isolates authorization state across Devnet, Testnet, Localhost, and Mainnet switches.
 */
export function createClusterAuthorizationCacheRegistry({
  createBackingCache,
  legacyMigrationTargetClusterId = DEFAULT_MIGRATION_TARGET_CLUSTER_ID,
}: ClusterAuthorizationCacheRegistryConfig): ClusterAuthorizationCacheRegistry {
  const backingCaches = new Map<string, WalletAuthorizationCache>()
  const clusterCaches = new Map<SolanaClusterId, WalletAuthorizationCache>()
  let legacyMigrationPromise: Promise<void> | null = null

  function getBackingCache(storageKey: string): WalletAuthorizationCache {
    const existing = backingCaches.get(storageKey)
    if (existing) {
      return existing
    }

    const created = createBackingCache(storageKey)
    backingCaches.set(storageKey, created)
    return created
  }

  function ensureLegacyMigrated(): Promise<void> {
    if (!legacyMigrationPromise) {
      legacyMigrationPromise = (async () => {
        const legacyCache = getBackingCache(LEGACY_AUTHORIZATION_CACHE_KEY)
        const legacyAuth = await legacyCache.get()

        if (!legacyAuth) {
          return
        }

        const targetScopedCache = getBackingCache(getClusterAuthorizationCacheKey(legacyMigrationTargetClusterId))
        const targetExisting = await targetScopedCache.get()

        // Preserve any already-scoped target session; otherwise carry forward legacy auth once.
        if (!targetExisting) {
          await targetScopedCache.set(legacyAuth)
        }

        // Remove the ambiguous unscoped entry so it cannot leak into other clusters.
        await legacyCache.clear()
      })().catch((error) => {
        legacyMigrationPromise = null
        throw error
      })
    }

    return legacyMigrationPromise
  }

  function getCache(clusterId: SolanaClusterId): WalletAuthorizationCache {
    const cachedAdapter = clusterCaches.get(clusterId)
    if (cachedAdapter) {
      return cachedAdapter
    }

    const scopedCache = getBackingCache(getClusterAuthorizationCacheKey(clusterId))
    const adapter: WalletAuthorizationCache = {
      clear: async () => {
        await ensureLegacyMigrated()
        await scopedCache.clear()
      },
      get: async () => {
        await ensureLegacyMigrated()
        return await scopedCache.get()
      },
      set: async (value) => {
        await ensureLegacyMigrated()
        await scopedCache.set(value)
      },
    }

    clusterCaches.set(clusterId, adapter)
    return adapter
  }

  return { getCache }
}
