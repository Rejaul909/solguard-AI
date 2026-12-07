import { isAddress } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import {
  fetchSolanaTokensMarketBatch,
  scanSolanaToken,
  TokenScanError,
} from '@/features/scanner/data-access/token-scanner-api'

function shouldRetryMarketRequest(failureCount: number, error: Error) {
  if (error instanceof TokenScanError) {
    if (error.code === 'RATE_LIMITED' || error.code === 'EMPTY_ADDRESS' || error.code === 'INVALID_ADDRESS') {
      return false
    }
  }
  return failureCount < 1
}

/** Query batched live USD prices and 24h changes for all Watchlist mint addresses. */
export function useWatchlistMarketData(mintAddresses: string[]) {
  const sortedAddresses = useMemo(() => Array.from(new Set(mintAddresses)).sort(), [mintAddresses])

  return useQuery({
    enabled: sortedAddresses.length > 0,
    queryFn: ({ signal }) => fetchSolanaTokensMarketBatch(sortedAddresses, { signal }),
    queryKey: ['watchlist-market-data', sortedAddresses],
    retry: shouldRetryMarketRequest,
    staleTime: 60_000,
  })
}

/** Query full live token identity, price, market metrics, and top pools for a saved Watchlist token. */
export function useWatchlistTokenDetails(mintAddress: string | undefined) {
  const normalized = mintAddress?.trim() ?? ''
  const isValid = normalized.length > 0 && isAddress(normalized)

  return useQuery({
    enabled: isValid,
    queryFn: ({ signal }) => scanSolanaToken(normalized, { signal }),
    queryKey: ['watchlist-token-details', normalized],
    retry: shouldRetryMarketRequest,
    staleTime: 60_000,
  })
}
