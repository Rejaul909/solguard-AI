import { useLocalSearchParams } from 'expo-router'

import { WatchlistFeatureTokenDetails } from '@/features/watchlist/watchlist-feature-token-details'

export default function WatchlistTokenDetailsRoute() {
  const { address } = useLocalSearchParams<{ address?: string | string[] }>()
  const resolvedAddress = Array.isArray(address) ? address[0] : address

  return <WatchlistFeatureTokenDetails address={resolvedAddress} />
}
