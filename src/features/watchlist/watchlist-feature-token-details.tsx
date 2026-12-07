import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { GuardSectionHeader, GuardStateCard } from '@/features/core/ui/guard-ui'
import { TokenLogo } from '@/features/core/ui/token-logo'
import { TokenScanError, validateSolanaMintAddress } from '@/features/scanner/data-access/token-scanner-api'
import { ScannerUiResultCard } from '@/features/scanner/ui/scanner-ui-result-card'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { formatError } from '@/features/wallet/util/format-error'
import { useWatchlistTokenDetails } from '@/features/watchlist/data-access/use-watchlist-market-data'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'

function validateRouteAddress(rawAddress: string | undefined) {
  if (!rawAddress) {
    return {
      error: new TokenScanError('EMPTY_ADDRESS', 'Address required', 'No token mint address was provided.'),
      mintAddress: undefined,
    }
  }

  try {
    return {
      error: null,
      mintAddress: validateSolanaMintAddress(rawAddress),
    }
  } catch (error) {
    return {
      error:
        error instanceof TokenScanError
          ? error
          : new TokenScanError('INVALID_ADDRESS', 'Invalid Solana address', formatError(error)),
      mintAddress: undefined,
    }
  }
}

/** Detailed live market view for a Watchlist token, reusing Scanner result cards and Watchlist toggle actions. */
export function WatchlistFeatureTokenDetails({ address }: { address?: string }) {
  const { colors } = useTheme()
  const { error: addressError, mintAddress } = validateRouteAddress(address)
  const { removeToken, tokens } = useWatchlist()
  const detailsQuery = useWatchlistTokenDetails(mintAddress)

  const savedToken = mintAddress ? tokens.find((item) => item.mintAddress === mintAddress) : undefined
  const watched = Boolean(savedToken)

  const activeError = addressError ?? (detailsQuery.isError ? detailsQuery.error : null)
  const errorTitle = activeError instanceof TokenScanError ? activeError.title : 'Unable to load token details'
  const errorDescription = activeError ? formatError(activeError) : ''

  return (
    <ShellUiPage>
      <Card className="gap-4 border border-border bg-surface p-5">
        <GuardSectionHeader
          icon="information-circle-outline"
          title="Token Details"
          trailing={
            mintAddress ? (
              <Chip color={watched ? 'success' : 'default'} size="sm" variant="soft">
                {watched ? 'Saved' : 'Not Saved'}
              </Chip>
            ) : null
          }
        />

        <View className="flex-row flex-wrap gap-2.5">
          {mintAddress ? (
            <Button
              isDisabled={detailsQuery.isFetching}
              onPress={() => {
                void detailsQuery.refetch()
              }}
              size="sm"
            >
              <View className="flex-row items-center justify-center gap-1.5">
                <Ionicons
                  color={colors.accentForeground}
                  name={detailsQuery.isFetching ? 'sync-outline' : 'refresh-outline'}
                  size={15}
                />
                <Button.Label>{detailsQuery.isFetching ? 'Refreshing...' : 'Refresh Market Data'}</Button.Label>
              </View>
            </Button>
          ) : null}
          {mintAddress ? (
            <Link
              asChild
              href={{
                params: { address: mintAddress },
                pathname: '/intelligence',
              }}
            >
              <Button size="sm" variant="outline">
                Analyze Risk
              </Button>
            </Link>
          ) : null}
          <Link asChild href="/watchlist">
            <Button size="sm" variant="ghost">
              Back to Watchlist
            </Button>
          </Link>
        </View>
        {detailsQuery.data?.fetchedAt ? (
          <Text className="text-xs text-muted">
            {`Last updated: ${new Date(detailsQuery.data.fetchedAt).toLocaleTimeString()}`}
          </Text>
        ) : null}
      </Card>

      {detailsQuery.isLoading ? (
        <GuardStateCard
          description="Loading live CoinGecko token identity and DEX liquidity pools..."
          loading
          title="Loading Token Details"
        />
      ) : null}

      {activeError && !detailsQuery.isFetching ? (
        <Alert
          status={activeError instanceof TokenScanError && activeError.code === 'RATE_LIMITED' ? 'warning' : 'danger'}
        >
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{errorTitle}</Alert.Title>
            <Alert.Description>{errorDescription}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      {!detailsQuery.data && savedToken ? (
        <Card className="gap-3.5 border border-border bg-surface p-5">
          <View className="flex-row items-center gap-3">
            <TokenLogo logoUrl={savedToken.logoUrl} size="lg" symbol={savedToken.symbol} />
            <View className="flex-1 gap-0.5">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="text-lg font-bold text-foreground">{savedToken.name}</Text>
                <Chip color="default" size="sm" variant="soft">
                  {savedToken.symbol}
                </Chip>
              </View>
              <Text className="font-mono text-xs text-muted" selectable>
                {savedToken.mintAddress}
              </Text>
            </View>
          </View>
          <Text className="text-sm text-muted">Live market data: Unavailable</Text>
          <View>
            <Button
              onPress={() => {
                removeToken(savedToken.mintAddress)
              }}
              size="sm"
              variant="outline"
            >
              Remove from Watchlist
            </Button>
          </View>
        </Card>
      ) : null}

      {detailsQuery.data ? <ScannerUiResultCard result={detailsQuery.data} /> : null}
    </ShellUiPage>
  )
}
