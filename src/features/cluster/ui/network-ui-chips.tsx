import { Chip } from 'heroui-native/chip'
import { useMemo } from 'react'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { describeDataNetwork, formatWalletNetworkLabel } from '@/features/cluster/data-access/data-network'

/** The network market, scanner and risk data come from. Always Mainnet, independent of the wallet cluster. */
export function useDataNetwork() {
  const { clusters } = useAppCluster()
  return useMemo(() => describeDataNetwork(clusters), [clusters])
}

/** Chip for data screens: "Mainnet data". */
export function DataNetworkChip() {
  const network = useDataNetwork()
  return (
    <Chip
      accessibilityLabel={`Data from Solana ${network.label}, ${network.rpcSource === 'custom' ? 'custom' : 'public'} RPC`}
      color="accent"
      size="sm"
      variant="soft"
    >
      {`${network.label} data`}
    </Chip>
  )
}

/** Chip for wallet surfaces: "Wallet: Devnet". */
export function WalletNetworkChip() {
  const { cluster } = useAppCluster()
  return (
    <Chip color={cluster.id === 'solana:mainnet' ? 'success' : 'default'} size="sm" variant="soft">
      {formatWalletNetworkLabel(cluster.label)}
    </Chip>
  )
}
