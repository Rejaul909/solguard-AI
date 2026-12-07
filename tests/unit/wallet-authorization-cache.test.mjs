import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'
import { SRC_ROOT, repoPath, repoUrl } from '../support/setup.mjs'

const workspaceRequire = createRequire(repoPath('package.json'))

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const relative = specifier.slice(2)
      const candidates = [path.resolve(SRC_ROOT, `${relative}.ts`), path.resolve(SRC_ROOT, `${relative}.tsx`)]
      const found = candidates.find((candidate) => existsSync(candidate))
      if (found) {
        return nextResolve(pathToFileURL(found).href, context)
      }
    }
    return nextResolve(specifier, context)
  },
})

const { createClusterAuthorizationCacheRegistry, getClusterAuthorizationCacheKey, LEGACY_AUTHORIZATION_CACHE_KEY } =
  await import(repoUrl('src/features/wallet/data-access/cluster-authorization-cache.ts'))
const { createClusterStore } = await import(repoUrl('src/features/cluster/data-access/cluster-store.ts'))
const { atom, computed } = workspaceRequire('nanostores')

function createMemoryBackingStore(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    snapshot: () => Object.fromEntries(map.entries()),
    createBackingCache(storageKey) {
      return {
        async clear() {
          map.delete(storageKey)
        },
        async get() {
          return map.get(storageKey)
        },
        async set(value) {
          map.set(storageKey, value)
        },
      }
    },
  }
}

function makeAuth(address, authToken) {
  return {
    accounts: [{ address, addressBase64: `${address}-b64`, label: address.slice(0, 6) }],
    authToken,
    selectedAccount: { address, addressBase64: `${address}-b64`, label: address.slice(0, 6) },
  }
}

// 1. Cache instance reference stability & cluster isolation
{
  const backing = createMemoryBackingStore()
  const registry = createClusterAuthorizationCacheRegistry({
    createBackingCache: backing.createBackingCache,
  })

  const devCacheA = registry.getCache('solana:devnet')
  const devCacheB = registry.getCache('solana:devnet')
  const mainnetCache = registry.getCache('solana:mainnet')
  const testnetCache = registry.getCache('solana:testnet')

  assert.equal(devCacheA, devCacheB, 'Cache reference for same cluster must stay stable')
  assert.notEqual(devCacheA, mainnetCache, 'Devnet and Mainnet cache references must differ')
  assert.notEqual(mainnetCache, testnetCache, 'Mainnet and Testnet cache references must differ')

  const devAuth = makeAuth('DevnetWallet111111111111111111111111111111111', 'dev-token-1')
  const mainAuth = makeAuth('MainnetWallet11111111111111111111111111111111', 'main-token-2')

  await devCacheA.set(devAuth)
  assert.deepEqual(await devCacheA.get(), devAuth)
  assert.equal(await mainnetCache.get(), undefined, 'Devnet authorization must not appear on Mainnet')
  assert.equal(await testnetCache.get(), undefined, 'Devnet authorization must not appear on Testnet')

  await mainnetCache.set(mainAuth)
  assert.deepEqual(await mainnetCache.get(), mainAuth)
  assert.deepEqual(await devCacheA.get(), devAuth, 'Mainnet auth must not overwrite Devnet auth')

  await mainnetCache.clear()
  assert.equal(await mainnetCache.get(), undefined, 'Disconnect on Mainnet clears Mainnet cache')
  assert.deepEqual(await devCacheA.get(), devAuth, 'Disconnect on Mainnet preserves Devnet cache')
}

// 2. Legacy unscoped 'authorization-cache' safe migration
{
  const legacyAuth = makeAuth('LegacyWallet11111111111111111111111111111111', 'legacy-token')

  // Case A: Boot directly on Mainnet when legacy unscoped session exists
  const backingMainFirst = createMemoryBackingStore({
    [LEGACY_AUTHORIZATION_CACHE_KEY]: legacyAuth,
  })
  const registryA = createClusterAuthorizationCacheRegistry({
    createBackingCache: backingMainFirst.createBackingCache,
  })

  assert.equal(
    await registryA.getCache('solana:mainnet').get(),
    undefined,
    'Unscoped legacy session must never leak onto Mainnet',
  )
  assert.deepEqual(
    await registryA.getCache('solana:devnet').get(),
    legacyAuth,
    'Unscoped legacy session should safely migrate once to default Devnet cluster',
  )
  assert.equal(
    backingMainFirst.snapshot()[LEGACY_AUTHORIZATION_CACHE_KEY],
    undefined,
    'Legacy unscoped key must be cleared after migration',
  )

  // Case B: Existing scoped Devnet session is preserved (not overwritten by legacy key)
  const newerDevAuth = makeAuth('NewerDevWallet111111111111111111111111111111', 'newer-dev-token')
  const backingPreserve = createMemoryBackingStore({
    [LEGACY_AUTHORIZATION_CACHE_KEY]: legacyAuth,
    [getClusterAuthorizationCacheKey('solana:devnet')]: newerDevAuth,
  })
  const registryB = createClusterAuthorizationCacheRegistry({
    createBackingCache: backingPreserve.createBackingCache,
  })
  assert.deepEqual(await registryB.getCache('solana:devnet').get(), newerDevAuth)
  assert.equal(backingPreserve.snapshot()[LEGACY_AUTHORIZATION_CACHE_KEY], undefined)
}

// 3. Simulated MobileWalletProvider store switching + restart rehydration + ClusterStore switching
{
  let persistedClusterState
  const clusterStore = createClusterStore({
    cache: {
      clear() {
        persistedClusterState = undefined
      },
      get() {
        return persistedClusterState
      },
      set(val) {
        persistedClusterState = val
      },
    },
  })

  // Enable mainnet with custom URL so switching is valid
  clusterStore.updateClusterUrl('solana:mainnet', 'https://mainnet.example-rpc.invalid')

  const sharedBacking = createMemoryBackingStore()
  const registry1 = createClusterAuthorizationCacheRegistry({
    createBackingCache: sharedBacking.createBackingCache,
  })

  // Emulate MobileWalletProvider createAuthorizationStore behavior
  function createStoreFor(cache) {
    const $authorization = atom(null)
    return {
      $accounts: computed($authorization, (auth) => auth?.accounts ?? null),
      $authToken: computed($authorization, (auth) => auth?.authToken),
      $selectedAccount: computed($authorization, (auth) => auth?.selectedAccount),
      async fetch() {
        const auth = (await cache.get()) ?? null
        $authorization.set(auth)
        return auth
      },
      async persist(auth) {
        if (auth) await cache.set(auth)
        else await cache.clear()
        $authorization.set(auth)
      },
    }
  }

  // Connect on Devnet
  const devStore = createStoreFor(registry1.getCache(clusterStore.$cluster.get().id))
  await devStore.fetch()
  assert.equal(devStore.$selectedAccount.get(), undefined)
  await devStore.persist(makeAuth('DevAcct11111111111111111111111111111111111', 'dev-auth'))
  assert.equal(devStore.$selectedAccount.get()?.address, 'DevAcct11111111111111111111111111111111111')

  // Switch to Mainnet -> brand-new store starts disconnected & fetches only Mainnet
  clusterStore.setCluster('solana:mainnet')
  const mainStore = createStoreFor(registry1.getCache(clusterStore.$cluster.get().id))
  assert.equal(mainStore.$selectedAccount.get(), undefined, 'Before fetch, switched store starts unauthenticated')
  await mainStore.fetch()
  assert.equal(mainStore.$selectedAccount.get(), undefined, 'Mainnet has no session yet')

  // Switch back to Devnet -> rehydrates Devnet session; Mainnet stays unauthenticated
  clusterStore.setCluster('solana:devnet')
  const devRehydrated = createStoreFor(registry1.getCache(clusterStore.$cluster.get().id))
  await devRehydrated.fetch()
  assert.equal(devRehydrated.$selectedAccount.get()?.address, 'DevAcct11111111111111111111111111111111111')

  // Simulated app restart with persisted ClusterStore + Backing store on Mainnet after connecting Mainnet
  clusterStore.setCluster('solana:mainnet')
  await mainStore.persist(makeAuth('MainAcct2222222222222222222222222222222222', 'main-auth'))

  const restartedClusterStore = createClusterStore({
    cache: {
      clear() {
        persistedClusterState = undefined
      },
      get() {
        return persistedClusterState
      },
      set(val) {
        persistedClusterState = val
      },
    },
  })
  const restartedRegistry = createClusterAuthorizationCacheRegistry({
    createBackingCache: sharedBacking.createBackingCache,
  })
  assert.equal(restartedClusterStore.$cluster.get().id, 'solana:mainnet')
  const restartedMainStore = createStoreFor(restartedRegistry.getCache(restartedClusterStore.$cluster.get().id))
  await restartedMainStore.fetch()
  assert.equal(restartedMainStore.$selectedAccount.get()?.address, 'MainAcct2222222222222222222222222222222222')
}

// 4. Migration retry recovery on transient backing error
{
  let shouldFail = true
  const backing = createMemoryBackingStore()
  const registry = createClusterAuthorizationCacheRegistry({
    createBackingCache: (key) => {
      const base = backing.createBackingCache(key)
      return {
        ...base,
        async get() {
          if (shouldFail) {
            throw new Error('Transient AsyncStorage error')
          }
          return base.get()
        },
      }
    },
  })

  await assert.rejects(() => registry.getCache('solana:devnet').get(), /Transient AsyncStorage error/)
  shouldFail = false
  assert.equal(await registry.getCache('solana:devnet').get(), undefined, 'Subsequent get recovers cleanly')
}

console.log('PASS Step 1 AUD-01 cluster-scoped authorization cache, migration, isolation, and restart hydration tests')
