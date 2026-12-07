import { useLocalSearchParams } from 'expo-router'

import { ScannerFeatureEntry } from '@/features/scanner/scanner-feature-entry'

export default function Scanner() {
  const { address } = useLocalSearchParams<{ address?: string | string[] }>()
  const resolvedAddress = Array.isArray(address) ? address[0] : address

  return <ScannerFeatureEntry initialAddress={resolvedAddress} key={resolvedAddress ?? 'default'} />
}
