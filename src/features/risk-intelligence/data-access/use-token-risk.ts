import { isAddress } from '@solana/kit'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useMemo, useRef } from 'react'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import {
  fetchTokenRiskSignals,
  resolveMainnetRpcUrl,
  type FetchTokenRiskSignalsOptions,
  type RawTokenRiskSignals,
} from '@/features/risk-intelligence/data-access/risk-data-api'
import {
  evaluateTokenRisk,
  type TokenRiskAssessment,
} from '@/features/risk-intelligence/data-access/risk-scoring-engine'
import { TokenScanError, validateSolanaMintAddress } from '@/features/scanner/data-access/token-scanner-api'

export interface TokenRiskReport {
  assessment: TokenRiskAssessment
  signals: RawTokenRiskSignals
}

const RISK_STALE_TIME_MS = 60_000

/** Determine whether a failed risk-analysis request should be retried automatically. */
export function shouldRetryRiskRequest(failureCount: number, error: Error): boolean {
  if (error instanceof TokenScanError) {
    if (error.code === 'RATE_LIMITED' || error.code === 'EMPTY_ADDRESS' || error.code === 'INVALID_ADDRESS') {
      return false
    }
  }
  return failureCount < 1
}

/** Build the deterministic React Query key for a token risk report. */
export function getTokenRiskQueryKey(mintAddress: string, mainnetRpcUrl: string) {
  return ['token-risk-assessment', mintAddress, mainnetRpcUrl] as const
}

/** Fetch live Phase 5.2 risk signals and evaluate them with the Phase 5.3 deterministic scoring engine. */
export async function analyzeTokenRisk(
  rawMintAddress: string,
  options: FetchTokenRiskSignalsOptions = {},
): Promise<TokenRiskReport> {
  const mintAddress = validateSolanaMintAddress(rawMintAddress)
  const signals = await fetchTokenRiskSignals(mintAddress, options)
  const assessment = evaluateTokenRisk(signals)
  return { assessment, signals }
}

function useResolvedMainnetRpcUrl(): string {
  const { clusters } = useAppCluster()
  return useMemo(() => {
    const customMainnet = clusters.find((cluster) => cluster.id === 'solana:mainnet' && cluster.isEnabled)?.url
    return resolveMainnetRpcUrl(customMainnet)
  }, [clusters])
}

export interface UseTokenRiskResult {
  data: TokenRiskReport | undefined
  error: Error | null
  isError: boolean
  isFetching: boolean
  isLoading: boolean
  query: UseQueryResult<TokenRiskReport, Error>
  refresh: () => Promise<UseQueryResult<TokenRiskReport, Error>>
}

/**
 * Query and score Solana token security signals with caching, duplicate-request prevention,
 * and explicit cache-bypassing refresh support.
 */
export function useTokenRisk(mintAddress: string | undefined): UseTokenRiskResult {
  const mainnetRpcUrl = useResolvedMainnetRpcUrl()
  const normalized = mintAddress?.trim() ?? ''
  const isValidMint = normalized.length > 0 && isAddress(normalized)
  const bypassNextCacheRef = useRef(false)

  const query = useQuery<TokenRiskReport, Error>({
    enabled: isValidMint,
    queryFn: ({ signal }) => {
      const bypassCache = bypassNextCacheRef.current
      bypassNextCacheRef.current = false
      return analyzeTokenRisk(normalized, {
        bypassCache,
        customMainnetRpcUrl: mainnetRpcUrl,
        signal,
      })
    },
    queryKey: getTokenRiskQueryKey(normalized, mainnetRpcUrl),
    retry: shouldRetryRiskRequest,
    staleTime: RISK_STALE_TIME_MS,
  })

  async function refresh() {
    bypassNextCacheRef.current = true
    try {
      return await query.refetch()
    } finally {
      bypassNextCacheRef.current = false
    }
  }

  return {
    data: query.data,
    error: query.error,
    isError: query.isError,
    isFetching: query.isFetching,
    isLoading: query.isLoading,
    query,
    refresh,
  }
}

/**
 * Subscribe to any already-cached risk report for a token without triggering new network requests.
 * Useful on Watchlist cards to surface previously analyzed risk category/score safely.
 */
export function useCachedTokenRisk(mintAddress: string | undefined): TokenRiskReport | undefined {
  const mainnetRpcUrl = useResolvedMainnetRpcUrl()
  const normalized = mintAddress?.trim() ?? ''

  const query = useQuery<TokenRiskReport, Error>({
    enabled: false,
    queryFn: () => analyzeTokenRisk(normalized, { customMainnetRpcUrl: mainnetRpcUrl }),
    queryKey: getTokenRiskQueryKey(normalized, mainnetRpcUrl),
    staleTime: RISK_STALE_TIME_MS,
  })

  return query.data
}
