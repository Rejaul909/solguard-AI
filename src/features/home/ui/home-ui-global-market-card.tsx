import { Card } from 'heroui-native/card'
import { ActivityIndicator, Text, View } from 'react-native'

import { formatCompactUsd, formatPercentChange } from '@/features/core/util/format-usd'
import { HomeUiSectionTitle } from '@/features/home/ui/home-ui-section-title'
import { useGlobalMarketOverview } from '@/features/markets/data-access/use-markets'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { formatError } from '@/features/wallet/util/format-error'

function Cell({ label, sub, subColor, value }: { label: string; sub?: string; subColor?: string; value: string }) {
  return (
    <View className="flex-1 gap-1 px-4 py-3.5">
      <Text className="text-[11px] uppercase tracking-wider text-muted">{label}</Text>
      <Text
        className="text-base font-semibold text-foreground"
        numberOfLines={1}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
      {sub ? (
        <Text className="text-xs font-medium" style={{ color: subColor, fontVariant: ['tabular-nums'] }}>
          {sub}
        </Text>
      ) : null}
    </View>
  )
}

/** Whole-market CoinGecko statistics in a 2×2 grid. */
export function HomeUiGlobalMarketCard() {
  const globalQuery = useGlobalMarketOverview()
  const { colors } = useTheme()
  const data = globalQuery.data
  const change =
    data?.marketCapChange24hPct !== null && data?.marketCapChange24hPct !== undefined
      ? formatPercentChange(data.marketCapChange24hPct, ' 24h')
      : null

  return (
    <View className="gap-2.5">
      <HomeUiSectionTitle title="Crypto market" />
      <Card className="border border-border bg-surface p-0">
        {globalQuery.isLoading ? (
          <View className="flex-row items-center gap-2.5 px-4 py-5">
            <ActivityIndicator color={colors.accent} size="small" />
            <Text className="text-xs text-muted">Loading market stats…</Text>
          </View>
        ) : data ? (
          <>
            <View className="flex-row">
              <Cell
                label="Market cap"
                sub={change?.label}
                subColor={change ? (change.isPositive ? colors.success : colors.danger) : undefined}
                value={data.totalMarketCapUsd !== null ? formatCompactUsd(data.totalMarketCapUsd) : '—'}
              />
              <View className="w-px bg-border" />
              <Cell
                label="24h volume"
                value={data.totalVolume24hUsd !== null ? formatCompactUsd(data.totalVolume24hUsd) : '—'}
              />
            </View>
            <View className="h-px bg-border" />
            <View className="flex-row">
              <Cell
                label="BTC dominance"
                value={data.btcDominancePct !== null ? `${data.btcDominancePct.toFixed(1)}%` : '—'}
              />
              <View className="w-px bg-border" />
              <Cell
                label="Active assets"
                value={data.activeCryptocurrencies !== null ? data.activeCryptocurrencies.toLocaleString() : '—'}
              />
            </View>
          </>
        ) : (
          <View className="gap-1 px-4 py-4">
            <Text className="text-sm font-semibold text-foreground">Market stats unavailable</Text>
            <Text className="text-xs text-muted">{formatError(globalQuery.error)}</Text>
          </View>
        )}
      </Card>
    </View>
  )
}
