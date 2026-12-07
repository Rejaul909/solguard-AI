import { useLocalSearchParams } from 'expo-router'

import { MarketsFeatureDetail } from '@/features/markets/markets-feature-detail'

export default function MarketDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>()
  const resolvedId = Array.isArray(id) ? id[0] : id

  return <MarketsFeatureDetail coinId={resolvedId} key={resolvedId ?? 'default'} />
}
