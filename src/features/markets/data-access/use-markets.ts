import { useQuery } from '@tanstack/react-query'

import {
  fetchCoinMarketDetails,
  fetchGlobalMarketOverview,
  fetchPopularSolanaTokens,
  fetchSolanaEcosystemMarkets,
  fetchSolMarketDetails,
  fetchSolPriceChart,
  MarketApiError,
  searchCoinGeckoMarkets,
  type ChartTimeframe,
} from '@/features/markets/data-access/coingecko-markets-api'

export function shouldRetryMarketApiRequest(failureCount: number, error: Error): boolean {
  if (error instanceof MarketApiError) {
    if (
      error.code === 'API_KEY_NOT_CONFIGURED' ||
      error.code === 'UPSTREAM_AUTH_ERROR' ||
      error.code === 'RATE_LIMITED' ||
      error.code === 'NOT_FOUND'
    ) {
      return false
    }
  }
  return failureCount < 1
}

export function useSolMarketDetails() {
  return useQuery({
    queryFn: ({ signal }) => fetchSolMarketDetails({ signal }),
    queryKey: ['coingecko-sol-market-details'],
    retry: shouldRetryMarketApiRequest,
    staleTime: 60_000,
  })
}

export function useSolPriceChart(timeframe: ChartTimeframe) {
  const staleTime = timeframe === '1H' ? 60_000 : timeframe === '24H' ? 120_000 : 300_000

  return useQuery({
    queryFn: ({ signal }) => fetchSolPriceChart(timeframe, { signal }),
    queryKey: ['coingecko-sol-chart', timeframe],
    retry: shouldRetryMarketApiRequest,
    staleTime,
  })
}

export function useGlobalMarketOverview() {
  return useQuery({
    queryFn: ({ signal }) => fetchGlobalMarketOverview({ signal }),
    queryKey: ['coingecko-global-market'],
    retry: shouldRetryMarketApiRequest,
    staleTime: 180_000,
  })
}

export function usePopularSolanaTokens() {
  return useQuery({
    queryFn: ({ signal }) => fetchPopularSolanaTokens({ signal }),
    queryKey: ['coingecko-popular-solana-tokens'],
    retry: shouldRetryMarketApiRequest,
    staleTime: 60_000,
  })
}

export function useSolanaEcosystemMarkets() {
  return useQuery({
    queryFn: ({ signal }) => fetchSolanaEcosystemMarkets({ signal }),
    queryKey: ['coingecko-solana-ecosystem-markets'],
    retry: shouldRetryMarketApiRequest,
    staleTime: 60_000,
  })
}

export function useSearchCoinGeckoMarkets(rawQuery: string) {
  const trimmed = rawQuery.trim()

  return useQuery({
    enabled: trimmed.length >= 2,
    queryFn: ({ signal }) => searchCoinGeckoMarkets(trimmed, { signal }),
    queryKey: ['coingecko-markets-search', trimmed.toLowerCase()],
    retry: shouldRetryMarketApiRequest,
    staleTime: 120_000,
  })
}

export function useCoinMarketDetails(coinId: string | undefined) {
  const normalized = coinId?.trim() ?? ''

  return useQuery({
    enabled: normalized.length > 0,
    queryFn: ({ signal }) => fetchCoinMarketDetails(normalized, { signal }),
    queryKey: ['coingecko-coin-details', normalized],
    retry: shouldRetryMarketApiRequest,
    staleTime: 60_000,
  })
}
