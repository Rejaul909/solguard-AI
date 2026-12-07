import { useLocalSearchParams } from 'expo-router'

import { RiskFeatureEntry } from '@/features/risk-intelligence/risk-feature-entry'

export default function IntelligenceTabScreen() {
  const { address } = useLocalSearchParams<{ address?: string | string[] }>()
  const resolvedAddress = Array.isArray(address) ? address[0] : address

  return <RiskFeatureEntry initialAddress={resolvedAddress} key={resolvedAddress ?? 'default'} />
}
