import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SRC_ROOT, repoUrl } from '../support/setup.mjs'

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

const { createClusterStore, DEFAULT_CLUSTERS } = await import(
  repoUrl('src/features/cluster/data-access/cluster-store.ts')
)

function createMemorySyncCache(initial) {
  let value = initial
  return {
    clear() {
      value = undefined
    },
    get() {
      return value
    },
    set(next) {
      value = next
    },
  }
}

// 1. Default configuration: Devnet & Testnet enabled; Mainnet & Localhost intentionally unconfigured/disabled
{
  const cache = createMemorySyncCache(undefined)
  const store = createClusterStore({ cache })
  const clusters = store.$clusters.get()

  assert.equal(store.$cluster.get().id, 'solana:devnet')
  assert.equal(clusters.find((c) => c.id === 'solana:devnet')?.isEnabled, true)
  assert.equal(clusters.find((c) => c.id === 'solana:testnet')?.isEnabled, true)
  assert.equal(clusters.find((c) => c.id === 'solana:mainnet')?.isEnabled, false)
  assert.equal(clusters.find((c) => c.id === 'solana:mainnet')?.url, '')
  assert.equal(clusters.find((c) => c.id === 'solana:localnet')?.isEnabled, false)
  assert.equal(DEFAULT_CLUSTERS.find((c) => c.id === 'solana:mainnet')?.url, '')

  assert.throws(() => store.setCluster('solana:mainnet'), /does not have an RPC URL/)
}

// 2. Rejects malformed / non-HTTP(S) RPC URLs without corrupting state
{
  const cache = createMemorySyncCache(undefined)
  const store = createClusterStore({ cache })

  for (const invalidUrl of ['not-a-url', 'ftp://rpc.example.com', 'wss://api.mainnet-beta.solana.com', 'https://']) {
    assert.throws(
      () => store.updateClusterUrl('solana:mainnet', invalidUrl),
      /Enter a valid http:\/\/ or https:\/\/ RPC URL\./,
    )
  }

  assert.equal(store.$clusters.get().find((c) => c.id === 'solana:mainnet')?.isEnabled, false)
}

// 3. Configures custom Mainnet RPC, switches across Devnet -> Testnet -> Mainnet, persists across restart
{
  const cache = createMemorySyncCache(undefined)
  const store1 = createClusterStore({ cache })
  const customMainnetUrl = 'https://custom-mainnet.rpc.example/v1/token'

  store1.updateClusterUrl('solana:mainnet', `  ${customMainnetUrl}  `)
  assert.equal(
    store1.$cluster.get().id,
    'solana:devnet',
    'Saving URL does not silently switch away without explicit selection',
  )
  assert.equal(store1.$clusters.get().find((c) => c.id === 'solana:mainnet')?.isEnabled, true)
  assert.equal(store1.$clusters.get().find((c) => c.id === 'solana:mainnet')?.url, customMainnetUrl)

  store1.setCluster('solana:testnet')
  assert.equal(store1.$cluster.get().id, 'solana:testnet')

  store1.setCluster('solana:mainnet')
  assert.equal(store1.$cluster.get().id, 'solana:mainnet')
  assert.equal(store1.$cluster.get().url, customMainnetUrl)

  // Simulated app restart preserves custom Mainnet RPC & active cluster
  const store2 = createClusterStore({ cache })
  assert.equal(store2.$cluster.get().id, 'solana:mainnet')
  assert.equal(store2.$cluster.get().url, customMainnetUrl)

  // Disabling active Mainnet safely falls back to Devnet
  store2.updateClusterUrl('solana:mainnet', '')
  assert.equal(store2.$clusters.get().find((c) => c.id === 'solana:mainnet')?.isEnabled, false)
  assert.equal(store2.$cluster.get().id, 'solana:devnet')

  // Cannot disable the very last enabled cluster
  store2.updateClusterUrl('solana:testnet', '')
  assert.throws(() => store2.updateClusterUrl('solana:devnet', ''), /At least one cluster must have an RPC URL\./)
  assert.equal(store2.$cluster.get().id, 'solana:devnet')

  // Reset restores defaults cleanly
  store2.resetClusters()
  assert.equal(store2.$cluster.get().id, 'solana:devnet')
  assert.equal(store2.$clusters.get().find((c) => c.id === 'solana:testnet')?.isEnabled, true)
  assert.equal(store2.$clusters.get().find((c) => c.id === 'solana:mainnet')?.isEnabled, false)
}

// 4. Corrupted persisted URL never enables an unusable cluster on hydrate
{
  const cache = createMemorySyncCache({
    clusterId: 'solana:mainnet',
    clusters: [{ id: 'solana:mainnet', url: 'corrupted-not-a-url' }],
  })
  const store = createClusterStore({ cache })
  assert.equal(store.$clusters.get().find((c) => c.id === 'solana:mainnet')?.isEnabled, false)
  assert.equal(store.$cluster.get().id, 'solana:devnet')
}

console.log('PASS Step 3 AUD-03 cluster RPC configuration, URL validation, Mainnet switching, and fallback tests')
