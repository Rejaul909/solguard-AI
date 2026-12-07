import Ionicons from '@expo/vector-icons/Ionicons'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useEffect, useMemo, useState } from 'react'
import { Text, View } from 'react-native'

import { DataNetworkChip } from '@/features/cluster/ui/network-ui-chips'

import { GuardSectionHeader, GuardStateCard } from '@/features/core/ui/guard-ui'
import {
  usePopularSolanaTokens,
  useSearchCoinGeckoMarkets,
  useSolanaEcosystemMarkets,
} from '@/features/markets/data-access/use-markets'
import { MarketsUiTokenRow } from '@/features/markets/ui/markets-ui-token-row'
import { formatQuoteTimestamp } from '@/features/core/util/market-format'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { formatError } from '@/features/wallet/util/format-error'

type MarketsFilter = 'ecosystem' | 'popular'

function MarketsSkeletonRows() {
  return (
    <View className="gap-2.5">
      {[0, 1, 2, 3, 4].map((index) => (
        <View
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3.5 py-3"
          key={index}
        >
          <View className="h-9 w-9 rounded-full bg-surface-secondary" />
          <View className="flex-1 gap-2">
            <View className="h-3.5 w-32 rounded-md bg-surface-secondary" />
            <View className="h-2.5 w-20 rounded-md bg-surface-secondary" />
          </View>
          <View className="items-end gap-1.5">
            <View className="h-3.5 w-16 rounded-md bg-surface-secondary" />
            <View className="h-4 w-12 rounded-full bg-surface-secondary" />
          </View>
        </View>
      ))}
    </View>
  )
}

/** CoinGecko-backed Solana Markets screen with search, filtering, skeletons, and detail drilldown. */
export function MarketsFeatureEntry() {
  const { colors } = useTheme()
  const [filter, setFilter] = useState<MarketsFilter>('ecosystem')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
    }, 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const ecosystemQuery = useSolanaEcosystemMarkets()
  const popularQuery = usePopularSolanaTokens()
  const searchQuery = useSearchCoinGeckoMarkets(debouncedQuery)

  const isSearching = debouncedQuery.length >= 2
  const baseRows = useMemo(
    () => (filter === 'popular' ? (popularQuery.data ?? []) : (ecosystemQuery.data ?? [])),
    [ecosystemQuery.data, filter, popularQuery.data],
  )

  const filteredLocal = useMemo(() => {
    const q = searchInput.trim().toLowerCase()
    if (!q) {
      return baseRows
    }
    return baseRows.filter((item) => item.name.toLowerCase().includes(q) || item.symbol.toLowerCase().includes(q))
  }, [baseRows, searchInput])

  const displayedRows = useMemo(() => {
    if (!isSearching) {
      return filteredLocal
    }
    const remoteRows = searchQuery.data ?? []
    const merged = new Map(filteredLocal.map((item) => [item.coingeckoId, item]))
    for (const remote of remoteRows) {
      if (!merged.has(remote.coingeckoId)) {
        merged.set(remote.coingeckoId, remote)
      }
    }
    return Array.from(merged.values())
  }, [filteredLocal, isSearching, searchQuery.data])

  const activeBaseQuery = filter === 'popular' ? popularQuery : ecosystemQuery
  const isLoading = isSearching ? searchQuery.isLoading && displayedRows.length === 0 : activeBaseQuery.isLoading
  const isFetching = activeBaseQuery.isFetching || (isSearching && searchQuery.isFetching)
  const activeError = isSearching ? (searchQuery.error ?? activeBaseQuery.error) : activeBaseQuery.error
  const latestFetchedAt = displayedRows[0]?.fetchedAt ?? activeBaseQuery.data?.[0]?.fetchedAt

  function handleRefresh() {
    void activeBaseQuery.refetch()
    if (isSearching) {
      void searchQuery.refetch()
    }
  }

  return (
    <ShellUiPage keyboardAware>
      <Card className="gap-3.5 border border-border bg-surface p-4">
        <GuardSectionHeader
          icon="stats-chart-outline"
          subtitle="Authenticated CoinGecko Solana markets, spot prices, and market cap rankings."
          title="Markets"
          trailing={
            <View className="flex-row items-center gap-2">
              <DataNetworkChip />
              <Button
                accessibilityLabel="Refresh markets"
                isDisabled={isFetching}
                isIconOnly
                onPress={handleRefresh}
                size="sm"
                variant="outline"
              >
                <Ionicons color={colors.accent} name={isFetching ? 'sync-outline' : 'refresh-outline'} size={16} />
              </Button>
            </View>
          }
        />

        <Input
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setSearchInput}
          placeholder="Search token name or symbol (e.g. JUP, BONK)"
          returnKeyType="search"
          value={searchInput}
        />

        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <View className="flex-row gap-2">
            <Button
              onPress={() => setFilter('ecosystem')}
              size="sm"
              variant={filter === 'ecosystem' ? 'primary' : 'outline'}
            >
              Solana Ecosystem
            </Button>
            <Button
              onPress={() => setFilter('popular')}
              size="sm"
              variant={filter === 'popular' ? 'primary' : 'outline'}
            >
              Popular
            </Button>
          </View>
          {searchInput.length > 0 ? (
            <Button onPress={() => setSearchInput('')} size="sm" variant="ghost">
              Clear
            </Button>
          ) : null}
        </View>

        {latestFetchedAt ? (
          <Text className="text-[11px] text-muted">{formatQuoteTimestamp(null, latestFetchedAt)}</Text>
        ) : null}
      </Card>

      {isLoading ? <MarketsSkeletonRows /> : null}

      {activeError && !isFetching ? (
        <View className="gap-2.5">
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Market data unavailable</Alert.Title>
              <Alert.Description>{formatError(activeError)}</Alert.Description>
            </Alert.Content>
          </Alert>
          <Button onPress={handleRefresh} size="sm" variant="outline">
            Retry Markets
          </Button>
        </View>
      ) : null}

      {!isLoading && !activeError && displayedRows.length === 0 ? (
        <GuardStateCard
          description={
            isSearching
              ? `No CoinGecko market listings matched "${debouncedQuery}".`
              : 'No market listings are currently available.'
          }
          icon="search-outline"
          title="No Tokens Found"
        />
      ) : null}

      {!isLoading ? (
        <View className="gap-2.5">
          {displayedRows.map((item) => (
            <MarketsUiTokenRow item={item} key={item.coingeckoId} />
          ))}
        </View>
      ) : null}
    </ShellUiPage>
  )
}
