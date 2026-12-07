import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useMemo } from 'react'
import { Text, View } from 'react-native'

import { GuardSectionHeader, GuardStateCard } from '@/features/core/ui/guard-ui'
import { TokenScanError } from '@/features/scanner/data-access/token-scanner-api'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { formatError } from '@/features/wallet/util/format-error'
import { useWatchlistMarketData } from '@/features/watchlist/data-access/use-watchlist-market-data'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'
import { WatchlistUiTokenCard } from '@/features/watchlist/ui/watchlist-ui-token-card'

function getMarketErrorDetails(error: unknown) {
  if (error instanceof TokenScanError) {
    return {
      description: error.message,
      status: error.code === 'RATE_LIMITED' ? ('warning' as const) : ('danger' as const),
      title: error.title,
    }
  }
  return {
    description: formatError(error),
    status: 'danger' as const,
    title: 'Market refresh failed',
  }
}

/** Functional Solana Token Watchlist screen backed by persistent MMKV storage and live market queries. */
export function WatchlistFeatureEntry() {
  const { colors } = useTheme()
  const { removeToken, tokens } = useWatchlist()
  const mintAddresses = useMemo(() => tokens.map((item) => item.mintAddress), [tokens])
  const marketQuery = useWatchlistMarketData(mintAddresses)

  const errorDetails = marketQuery.isError ? getMarketErrorDetails(marketQuery.error) : null
  const partialWarning =
    !marketQuery.isError && marketQuery.data?.partialError ? getMarketErrorDetails(marketQuery.data.partialError) : null

  return (
    <ShellUiPage>
      <Card className="gap-4 border border-border bg-surface p-5">
        <GuardSectionHeader
          icon="eye-outline"
          subtitle="Track saved Solana tokens, live CoinGecko prices, 24h changes, and cached risk ratings."
          title="Watchlist"
          trailing={
            <Chip color={tokens.length > 0 ? 'accent' : 'default'} size="sm" variant="soft">
              {tokens.length > 0 ? `${tokens.length} Saved` : 'Empty'}
            </Chip>
          }
        />

        {tokens.length > 0 ? (
          <View className="gap-2.5">
            <View className="flex-row flex-wrap gap-2.5">
              <Button
                className="flex-1"
                isDisabled={marketQuery.isFetching}
                onPress={() => {
                  void marketQuery.refetch()
                }}
                size="sm"
              >
                <View className="flex-row items-center justify-center gap-1.5">
                  <Ionicons
                    color={colors.accentForeground}
                    name={marketQuery.isFetching ? 'sync-outline' : 'refresh-outline'}
                    size={16}
                  />
                  <Button.Label>{marketQuery.isFetching ? 'Refreshing...' : 'Refresh'}</Button.Label>
                </View>
              </Button>
              <Link asChild href="/scanner">
                <Button className="flex-1" size="sm" variant="outline">
                  Scan Token
                </Button>
              </Link>
            </View>
            {marketQuery.data?.fetchedAt ? (
              <Text className="text-xs text-muted">
                {`Last updated: ${new Date(marketQuery.data.fetchedAt).toLocaleTimeString()} • CoinGecko`}
              </Text>
            ) : null}
          </View>
        ) : null}
      </Card>

      {tokens.length === 0 ? (
        <GuardStateCard
          action={
            <>
              <Link asChild href="/scanner">
                <Button size="sm">Scan a Token</Button>
              </Link>
              <Link asChild href="/">
                <Button size="sm" variant="outline">
                  Back to Home
                </Button>
              </Link>
            </>
          }
          description="No saved tokens yet. Scan any Solana token and tap Add to Watchlist to persist it across app restarts."
          icon="bookmark-outline"
          title="No Saved Tokens"
        />
      ) : null}

      {tokens.length > 0 && marketQuery.isLoading ? (
        <GuardStateCard
          description="Fetching live CoinGecko USD quotes and 24h changes for saved tokens..."
          loading
          title="Updating Watchlist Market Data"
        />
      ) : null}

      {errorDetails && !marketQuery.isFetching ? (
        <Alert status={errorDetails.status}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{errorDetails.title}</Alert.Title>
            <Alert.Description>{errorDetails.description}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      {partialWarning && !marketQuery.isFetching ? (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{partialWarning.title}</Alert.Title>
            <Alert.Description>{`Showing available onchain prices. ${partialWarning.description}`}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      {tokens.map((token) => (
        <WatchlistUiTokenCard
          isLoadingMarket={marketQuery.isLoading || marketQuery.isFetching}
          key={token.mintAddress}
          onRemove={(mint) => {
            removeToken(mint)
          }}
          snapshot={marketQuery.data?.snapshots[token.mintAddress]}
          token={token}
        />
      ))}
    </ShellUiPage>
  )
}
