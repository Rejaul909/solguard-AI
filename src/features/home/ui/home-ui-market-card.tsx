import Ionicons from '@expo/vector-icons/Ionicons'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Text, View } from 'react-native'

import { TokenLogo } from '@/features/core/ui/token-logo'
import { formatCompactUsd, formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import { HomeUiSolChart } from '@/features/home/ui/home-ui-sol-chart'
import { absoluteChangeUsd, dayRangePosition, formatQuoteTimestamp } from '@/features/core/util/market-format'
import { usePopularSolanaTokens, useSolMarketDetails } from '@/features/markets/data-access/use-markets'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { formatError } from '@/features/wallet/util/format-error'

function SkeletonBlock({ className }: { className: string }) {
  const { colors } = useTheme()
  return <View className={className} style={{ backgroundColor: colors.surfaceSecondary }} />
}

function DayRangeBar({ high, low, price }: { high: number | null; low: number | null; price: number }) {
  const { colors } = useTheme()
  const position = dayRangePosition(price, low, high)

  if (position === null) {
    return null
  }

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text className="text-[11px] uppercase tracking-wider text-muted">24h range</Text>
        <Text className="text-[11px] text-muted">{`${Math.round(position * 100)}% of range`}</Text>
      </View>
      <View
        accessibilityLabel={`24 hour range ${formatUsdPrice(low!)} to ${formatUsdPrice(high!)}`}
        className="h-1.5 justify-center rounded-full"
        style={{ backgroundColor: colors.surfaceSecondary }}
      >
        <View
          className="absolute h-1.5 rounded-full"
          style={{ backgroundColor: colors.accentSoft, left: 0, width: `${position * 100}%` }}
        />
        <View
          className="absolute h-3.5 w-3.5 rounded-full"
          style={{
            backgroundColor: colors.accent,
            borderColor: colors.surface,
            borderWidth: 2,
            left: `${position * 100}%`,
            marginLeft: -7,
          }}
        />
      </View>
      <View className="flex-row justify-between">
        <Text className="text-xs text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {formatUsdPrice(low!)}
        </Text>
        <Text className="text-xs text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {formatUsdPrice(high!)}
        </Text>
      </View>
    </View>
  )
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 gap-1">
      <Text className="text-[11px] uppercase tracking-wider text-muted">{label}</Text>
      <Text
        className="text-base font-semibold text-foreground"
        numberOfLines={1}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
    </View>
  )
}

/** Home hero: live SOL quote, price chart, 24h range and market stats in one card. */
export function HomeUiMarketCard() {
  const market = useSolMarketDetails()
  const popular = usePopularSolanaTokens()
  const { colors } = useTheme()
  const data = market.data
  const solLogo = popular.data?.find((token) => token.symbol === 'SOL')?.logoUrl ?? null

  const change = data && data.change24hPct !== null ? formatPercentChange(data.change24hPct) : null
  const changeUsd = data ? absoluteChangeUsd(data.priceUsd, data.change24hPct) : null
  const changeColor = change ? (change.isPositive ? colors.success : colors.danger) : colors.muted
  const changeBg = change ? (change.isPositive ? colors.successSoft : colors.dangerSoft) : colors.neutralSoft

  return (
    <Card className="gap-5 border border-border bg-surface p-5">
      <View className="flex-row items-center gap-3">
        <TokenLogo logoUrl={solLogo} size="sm" symbol="SOL" />
        <View className="flex-1">
          <Text className="text-base font-semibold text-foreground">Solana</Text>
          <Text className="text-xs text-muted">SOL · USD</Text>
        </View>
        {change ? (
          <View className="flex-row items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: changeBg }}>
            <Ionicons color={changeColor} name={change.isPositive ? 'arrow-up' : 'arrow-down'} size={12} />
            <Text className="text-xs font-semibold" style={{ color: changeColor, fontVariant: ['tabular-nums'] }}>
              {change.label.replace(/^[+-]/, '')}
            </Text>
          </View>
        ) : null}
      </View>

      {market.isLoading ? (
        <View className="gap-2">
          <SkeletonBlock className="h-10 w-44 rounded-lg" />
          <SkeletonBlock className="h-4 w-28 rounded-md" />
        </View>
      ) : data ? (
        <View className="gap-1">
          <Text
            accessibilityRole="header"
            className="text-4xl font-semibold tracking-tight text-foreground"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {formatUsdPrice(data.priceUsd)}
          </Text>
          {changeUsd !== null && change ? (
            <Text className="text-sm" style={{ color: changeColor, fontVariant: ['tabular-nums'] }}>
              {`${change.isPositive ? '+' : '-'}${formatUsdPrice(Math.abs(changeUsd))} (${change.label}) · 24h`}
            </Text>
          ) : null}
        </View>
      ) : (
        <View className="gap-3">
          <View className="gap-1">
            <Text className="text-base font-semibold text-foreground">SOL price unavailable</Text>
            <Text className="text-xs text-muted">{formatError(market.error)}</Text>
          </View>
          <Button className="self-start" onPress={() => void market.refetch()} size="sm" variant="outline">
            Try again
          </Button>
        </View>
      )}

      <HomeUiSolChart />

      {data ? (
        <>
          <DayRangeBar high={data.high24hUsd} low={data.low24hUsd} price={data.priceUsd} />

          <View className="flex-row gap-4 border-t border-border pt-4">
            <StatCell
              label="Market cap"
              value={data.marketCapUsd !== null ? formatCompactUsd(data.marketCapUsd) : '—'}
            />
            <View className="w-px bg-border" />
            <StatCell
              label="24h volume"
              value={data.volume24hUsd !== null ? formatCompactUsd(data.volume24hUsd) : '—'}
            />
          </View>

          <Text className="text-[11px] text-muted">
            {market.isError
              ? `Showing the last quote; refresh failed (${formatError(market.error)}).`
              : formatQuoteTimestamp(data.priceUpdatedAt, data.fetchedAt)}
          </Text>
        </>
      ) : null}
    </Card>
  )
}
