import { DEFAULT_MAINNET_RPC_URL, resolveMainnetRpcUrl } from '@/features/risk-intelligence/data-access/risk-data-api'

/**
 * SolGuard AI reads two different networks, and screens must not mix their labels:
 * - Market data, the Scanner and Risk Intelligence always read Solana Mainnet (CoinGecko,
 *   DEX data and a Mainnet RPC), whatever cluster the wallet is on.
 * - The wallet (balance, activity, signing) follows the cluster chosen in the header.
 */
export interface DataNetworkInfo {
  /** Short label for the network that market, scanner and risk data come from. */
  label: 'Mainnet'
  /** Whether the Mainnet RPC is the user's own enabled Mainnet cluster URL or the public endpoint. */
  rpcSource: 'custom' | 'public'
  rpcUrl: string
}

interface ClusterLike {
  id: string
  isEnabled: boolean
  url: string
}

/** Describe the Mainnet endpoint data screens use, from the same rule the risk engine applies. */
export function describeDataNetwork(clusters: readonly ClusterLike[]): DataNetworkInfo {
  const customMainnet = clusters.find((cluster) => cluster.id === 'solana:mainnet' && cluster.isEnabled)?.url
  const rpcUrl = resolveMainnetRpcUrl(customMainnet)
  return {
    label: 'Mainnet',
    rpcSource: rpcUrl === DEFAULT_MAINNET_RPC_URL ? 'public' : 'custom',
    rpcUrl,
  }
}

/** Label for the network the wallet is using, so it is never mistaken for the data network. */
export function formatWalletNetworkLabel(clusterLabel: string): string {
  return `Wallet: ${clusterLabel}`
}
