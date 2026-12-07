// Network labels: data screens always read Mainnet; the wallet cluster is labelled separately.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { repoPath, repoUrl } from '../support/setup.mjs'

const { describeDataNetwork, formatWalletNetworkLabel } = await import(
  repoUrl('src/features/cluster/data-access/data-network.ts')
)
const { DEFAULT_MAINNET_RPC_URL } = await import(repoUrl('src/features/risk-intelligence/data-access/risk-data-api.ts'))

const devnet = { id: 'solana:devnet', isEnabled: true, url: 'https://api.devnet.solana.com' }

// Wallet on Devnet, Mainnet cluster disabled -> data still Mainnet via the public RPC
assert.deepEqual(describeDataNetwork([devnet, { id: 'solana:mainnet', isEnabled: false, url: '' }]), {
  label: 'Mainnet',
  rpcSource: 'public',
  rpcUrl: DEFAULT_MAINNET_RPC_URL,
})

// Custom enabled Mainnet RPC is used and reported as custom
const custom = describeDataNetwork([devnet, { id: 'solana:mainnet', isEnabled: true, url: 'https://rpc.example.com' }])
assert.equal(custom.label, 'Mainnet')
assert.equal(custom.rpcSource, 'custom')
assert.equal(custom.rpcUrl, 'https://rpc.example.com')

// A "mainnet" cluster pointed at Devnet never makes data screens read Devnet
const misconfigured = describeDataNetwork([
  { id: 'solana:mainnet', isEnabled: true, url: 'https://api.devnet.solana.com' },
])
assert.equal(misconfigured.rpcSource, 'public')
assert.equal(misconfigured.rpcUrl, DEFAULT_MAINNET_RPC_URL)

assert.equal(formatWalletNetworkLabel('Devnet'), 'Wallet: Devnet')

// Screens use the shared chips rather than hardcoded or cluster-derived network text
const read = (rel) => readFileSync(repoPath(rel), 'utf8')
for (const rel of [
  'src/features/risk-intelligence/risk-feature-entry.tsx',
  'src/features/scanner/scanner-feature-entry.tsx',
  'src/features/markets/markets-feature-entry.tsx',
  'src/features/home/home-feature-entry.tsx',
]) {
  assert.match(read(rel), /<DataNetworkChip \/>/, `${rel} shows the data network chip`)
}
assert.doesNotMatch(read('src/features/risk-intelligence/risk-feature-entry.tsx'), />\s*Mainnet\s*</)
assert.match(read('src/features/home/ui/home-ui-wallet-card.tsx'), /<WalletNetworkChip \/>/)
assert.match(read('src/app/(tabs)/(home)/_layout.tsx'), /name="risk-intelligence"[\s\S]*headerRight/)

console.log('network-labels: PASS')
