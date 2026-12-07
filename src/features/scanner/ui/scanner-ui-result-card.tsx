import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { GuardMetricTile, GuardSectionHeader } from '@/features/core/ui/guard-ui'
import { TokenLogo } from '@/features/core/ui/token-logo'
import { formatCompactUsd, formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import { useCachedTokenRisk } from '@/features/risk-intelligence/data-access/use-token-risk'
import { getRiskCategoryChipColor } from '@/features/risk-intelligence/ui/risk-ui-summary-card'
import type { ScannedTokenResult } from '@/features/scanner/data-access/token-scanner-api'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'

/** Displays retrieved Solana token identity, price, market metrics, and liquidity pools. */
export function ScannerUiResultCard({ onScanAgain, result }: { onScanAgain?: () => void; result: ScannedTokenResult }) {
  const { colors } = useTheme()
  const { addToken, removeToken, tokens } = useWatchlist()
  const cachedRisk = useCachedTokenRisk(result.address)
  const watched = tokens.some((item) => item.mintAddress === result.address)
  const change = result.priceChange24hPct !== null ? formatPercentChange(result.priceChange24hPct, ' (24h)') : null
  const changeLabel = change ? change.label : '24h change unavailable'

  function handleToggleWatchlist() {
    if (watched) {
      removeToken(result.address)
    } else {
      addToken({
        logoUrl: result.logoUrl,
        mintAddress: result.address,
        name: result.name,
        symbol: result.symbol,
      })
    }
  }

  return (
    <View className="gap-4">
      {/* Token Identity & Primary Actions */}
      <Card className="gap-4 border border-border bg-surface p-5">
        <View className="flex-row items-center gap-3.5">
          <TokenLogo key={result.address} logoUrl={result.logoUrl} size="lg" symbol={result.symbol} />
          <View className="flex-1 gap-1">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-xl font-bold tracking-tight text-foreground">{result.name}</Text>
              <Chip color="default" size="sm" variant="soft">
                {result.symbol}
              </Chip>
            </View>
            <Text className="font-mono text-xs text-muted" selectable>
              {ellipsify(result.address, 8)}
            </Text>
          </View>
        </View>

        <View className="flex-row flex-wrap items-center gap-2">
          <Chip color="accent" size="sm" variant="soft">
            {result.sources.join(' + ')}
          </Chip>
          {result.decimals !== null ? (
            <Chip color="default" size="sm" variant="soft">
              {`Decimals: ${result.decimals}`}
            </Chip>
          ) : null}
          {watched ? (
            <Chip color="success" size="sm" variant="soft">
              Saved in Watchlist
            </Chip>
          ) : null}
          {cachedRisk ? (
            <Chip color={getRiskCategoryChipColor(cachedRisk.assessment.category)} size="sm" variant="soft">
              {cachedRisk.assessment.score !== null
                ? `${cachedRisk.assessment.category} · ${cachedRisk.assessment.score}/100`
                : cachedRisk.assessment.category}
            </Chip>
          ) : null}
        </View>

        <View className="rounded-xl border border-border bg-surface-secondary px-3 py-2">
          <Text className="text-[11px] font-medium uppercase tracking-wider text-muted">Mint Address</Text>
          <Text className="mt-0.5 font-mono text-xs text-foreground" selectable>
            {result.address}
          </Text>
        </View>

        <View className="flex-row flex-wrap gap-2.5">
          <Link
            asChild
            href={{
              params: { address: result.address },
              pathname: '/intelligence',
            }}
          >
            <Button className="flex-1" size="sm">
              <View className="flex-row items-center justify-center gap-1.5">
                <Ionicons color={colors.accentForeground} name="shield-checkmark-outline" size={16} />
                <Button.Label>Analyze Risk</Button.Label>
              </View>
            </Button>
          </Link>
          <Button className="flex-1" onPress={handleToggleWatchlist} size="sm" variant="outline">
            {watched ? 'Remove from Watchlist' : 'Add to Watchlist'}
          </Button>
        </View>
      </Card>

      {/* Price Information */}
      <Card className="gap-3 border border-border bg-surface p-5">
        <GuardSectionHeader icon="pricetag-outline" title="Price Information" />
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="text-3xl font-bold tracking-tight text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {result.priceUsd !== null ? formatUsdPrice(result.priceUsd) : 'Unavailable'}
          </Text>
          <Chip color={change ? (change.isPositive ? 'success' : 'danger') : 'default'} size="sm" variant="soft">
            {changeLabel}
          </Chip>
        </View>
        <Text className="text-xs text-muted">{`Market feed: ${result.sources.join(' + ')}`}</Text>
      </Card>

      {/* Market Information */}
      <Card className="gap-3.5 border border-border bg-surface p-5">
        <GuardSectionHeader icon="stats-chart-outline" title="Market Information" />

        {!result.hasMarketData ? (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Market information unavailable</Alert.Title>
              <Alert.Description>
                Token identity was found, but no live price, volume, or market cap data was returned.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <View className="flex-row gap-3">
          <GuardMetricTile
            label="Market Cap"
            value={result.marketCapUsd !== null ? formatCompactUsd(result.marketCapUsd) : 'Unavailable'}
          />
          <GuardMetricTile
            label="24h Volume"
            value={result.volume24hUsd !== null ? formatCompactUsd(result.volume24hUsd) : 'Unavailable'}
          />
        </View>
        <View className="flex-row gap-3">
          <GuardMetricTile
            label="FDV"
            value={result.fdvUsd !== null ? formatCompactUsd(result.fdvUsd) : 'Unavailable'}
          />
          <GuardMetricTile
            label="DEX Liquidity"
            value={result.liquidityUsd !== null ? formatCompactUsd(result.liquidityUsd) : 'Unavailable'}
          />
        </View>
      </Card>

      {/* Pool Information */}
      <Card className="gap-3.5 border border-border bg-surface p-5">
        <GuardSectionHeader icon="water-outline" title="Top Liquidity Pools" />
        {result.topPools.length > 0 ? (
          <View className="gap-2.5">
            {result.topPools.map((pool) => (
              <View
                className="gap-1.5 rounded-xl border border-border bg-surface-secondary px-3.5 py-2.5"
                key={pool.id}
              >
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="flex-1 text-sm font-semibold text-foreground">{pool.name}</Text>
                  {pool.dex ? (
                    <Chip color="default" size="sm" variant="soft">
                      {pool.dex}
                    </Chip>
                  ) : null}
                </View>
                <View className="flex-row justify-between gap-2">
                  <Text className="text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                    {`Liquidity: ${pool.reserveUsd !== null ? formatCompactUsd(pool.reserveUsd) : 'Unavailable'}`}
                  </Text>
                  <Text className="text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                    {`24h Vol: ${pool.volume24hUsd !== null ? formatCompactUsd(pool.volume24hUsd) : 'Unavailable'}`}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text className="text-sm text-muted">Pool liquidity data is unavailable for this token.</Text>
        )}
      </Card>

      {onScanAgain ? (
        <Button onPress={onScanAgain} variant="outline">
          Scan Again
        </Button>
      ) : null}
    </View>
  )
}
