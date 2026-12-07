import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { GuardMetricTile, GuardSectionHeader, GuardStateCard } from '@/features/core/ui/guard-ui'
import { TokenLogo } from '@/features/core/ui/token-logo'
import { formatCompactUsd, formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import { useCoinMarketDetails } from '@/features/markets/data-access/use-markets'
import { formatQuoteTimestamp } from '@/features/core/util/market-format'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { formatError } from '@/features/wallet/util/format-error'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'

function formatSupply(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return 'Unavailable'
  }
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  }
  return value.toLocaleString(undefined, { maximumFractionDigits: 0 })
}

/** CoinGecko market detail view that surfaces verified Solana mint actions only when contract metadata exists. */
export function MarketsFeatureDetail({ coinId }: { coinId?: string }) {
  const { colors } = useTheme()
  const detailQuery = useCoinMarketDetails(coinId)
  const { addToken, removeToken, tokens } = useWatchlist()
  const data = detailQuery.data

  const verifiedMint = data?.verifiedMintAddress ?? null
  const isWatched = Boolean(verifiedMint && tokens.some((item) => item.mintAddress === verifiedMint))

  function handleToggleWatchlist() {
    if (!data || !verifiedMint) {
      return
    }
    if (isWatched) {
      removeToken(verifiedMint)
    } else {
      addToken({
        logoUrl: data.logoUrl,
        mintAddress: verifiedMint,
        name: data.name,
        symbol: data.symbol,
      })
    }
  }

  return (
    <ShellUiPage>
      {detailQuery.isLoading ? (
        <GuardStateCard
          description="Loading authenticated CoinGecko asset metrics and Solana contract metadata..."
          loading
          title="Loading Market Details"
        />
      ) : detailQuery.isError || !data ? (
        <View className="gap-3">
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Unable to load asset details</Alert.Title>
              <Alert.Description>{formatError(detailQuery.error)}</Alert.Description>
            </Alert.Content>
          </Alert>
          <Button onPress={() => void detailQuery.refetch()} size="sm" variant="outline">
            Retry Details
          </Button>
        </View>
      ) : (
        <View className="gap-4">
          {/* Asset Header */}
          <Card className="gap-4 border border-border bg-surface p-4">
            <View className="flex-row items-center gap-3.5">
              <TokenLogo logoUrl={data.logoUrl} size="lg" symbol={data.symbol} />
              <View className="flex-1 gap-1">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="text-lg font-bold text-foreground">{data.name}</Text>
                  <Chip color="default" size="sm" variant="soft">
                    {data.symbol}
                  </Chip>
                  {data.marketCapRank !== null ? (
                    <Chip color="accent" size="sm" variant="soft">
                      {`Rank #${data.marketCapRank}`}
                    </Chip>
                  ) : null}
                </View>
                <Text className="text-xs text-muted">{`CoinGecko ID: ${data.coingeckoId}`}</Text>
              </View>
              <Button
                accessibilityLabel="Refresh asset details"
                isDisabled={detailQuery.isFetching}
                isIconOnly
                onPress={() => void detailQuery.refetch()}
                size="sm"
                variant="outline"
              >
                <Ionicons
                  color={colors.accent}
                  name={detailQuery.isFetching ? 'sync-outline' : 'refresh-outline'}
                  size={16}
                />
              </Button>
            </View>

            <View className="flex-row items-center justify-between gap-2">
              <Text
                className="text-3xl font-bold tracking-tight text-foreground"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {data.priceUsd !== null ? formatUsdPrice(data.priceUsd) : 'Unavailable'}
              </Text>
              {data.change24hPct !== null
                ? (() => {
                    const change = formatPercentChange(data.change24hPct, ' (24h)')
                    return (
                      <Chip color={change.isPositive ? 'success' : 'danger'} size="sm" variant="soft">
                        {change.label}
                      </Chip>
                    )
                  })()
                : null}
            </View>

            <Text className="text-[11px] text-muted">{formatQuoteTimestamp(data.priceUpdatedAt, data.fetchedAt)}</Text>
          </Card>

          {/* Market Metrics */}
          <Card className="gap-3.5 border border-border bg-surface p-4">
            <GuardSectionHeader icon="stats-chart-outline" title="Market Statistics" />
            <View className="flex-row gap-2.5">
              <GuardMetricTile
                label="24h High"
                tone="success"
                value={data.high24hUsd !== null ? formatUsdPrice(data.high24hUsd) : 'Unavailable'}
              />
              <GuardMetricTile
                label="24h Low"
                tone="danger"
                value={data.low24hUsd !== null ? formatUsdPrice(data.low24hUsd) : 'Unavailable'}
              />
            </View>
            <View className="flex-row gap-2.5">
              <GuardMetricTile
                label="Market Cap"
                value={data.marketCapUsd !== null ? formatCompactUsd(data.marketCapUsd) : 'Unavailable'}
              />
              <GuardMetricTile
                label="24h Volume"
                value={data.volume24hUsd !== null ? formatCompactUsd(data.volume24hUsd) : 'Unavailable'}
              />
            </View>
            <View className="flex-row gap-2.5">
              <GuardMetricTile
                label="FDV"
                value={data.fdvUsd !== null ? formatCompactUsd(data.fdvUsd) : 'Unavailable'}
              />
              <GuardMetricTile label="Circulating" value={formatSupply(data.circulatingSupply)} />
            </View>
          </Card>

          {/* Verified Solana Contract Actions */}
          <Card className="gap-3.5 border border-border bg-surface p-4">
            <GuardSectionHeader icon="shield-checkmark-outline" title="Solana On-Chain Verification" />

            {verifiedMint ? (
              <View className="gap-3">
                <View className="rounded-xl border border-border bg-surface-secondary px-3 py-2.5">
                  <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Verified Solana Mint Address
                  </Text>
                  <Text className="mt-0.5 font-mono text-xs text-foreground" selectable>
                    {verifiedMint}
                  </Text>
                </View>

                <View className="flex-row gap-2.5">
                  <Link asChild href={{ params: { address: verifiedMint }, pathname: '/scanner' }}>
                    <Button className="flex-1" size="sm">
                      <View className="flex-row items-center justify-center gap-1.5">
                        <Ionicons color={colors.accentForeground} name="scan" size={15} />
                        <Button.Label>Scan Mint</Button.Label>
                      </View>
                    </Button>
                  </Link>
                  <Link asChild href={{ params: { address: verifiedMint }, pathname: '/intelligence' }}>
                    <Button className="flex-1" size="sm" variant="outline">
                      <View className="flex-row items-center justify-center gap-1.5">
                        <Ionicons color={colors.accent} name="analytics-outline" size={15} />
                        <Button.Label>Analyze Risk</Button.Label>
                      </View>
                    </Button>
                  </Link>
                </View>

                <Button onPress={handleToggleWatchlist} size="sm" variant={isWatched ? 'outline' : 'ghost'}>
                  {isWatched ? 'Remove from Watchlist' : 'Add to Watchlist'}
                </Button>
              </View>
            ) : (
              <Text className="text-xs leading-relaxed text-muted">
                No verified Solana SPL contract address is listed on CoinGecko for this asset (native L1 SOL or
                non-Solana asset). Scanner and Watchlist actions require a verified SPL or Token-2022 mint address.
              </Text>
            )}
          </Card>
        </View>
      )}
    </ShellUiPage>
  )
}
