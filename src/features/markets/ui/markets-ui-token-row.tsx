import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Chip } from 'heroui-native/chip'
import { Pressable, Text, View } from 'react-native'

import { TokenLogo } from '@/features/core/ui/token-logo'
import { formatCompactUsd, formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import type { MarketTokenItem } from '@/features/markets/data-access/coingecko-markets-api'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'

/** Compact market row displaying logo, name, symbol, USD price, 24h change, and optional market cap. */
export function MarketsUiTokenRow({ item }: { item: MarketTokenItem }) {
  const { colors } = useTheme()
  const { tokens: watchlistTokens } = useWatchlist()
  const change = item.change24hPct !== null ? formatPercentChange(item.change24hPct) : null
  const isWatched = Boolean(item.mintAddress && watchlistTokens.some((saved) => saved.mintAddress === item.mintAddress))

  return (
    <Link asChild href={{ params: { id: item.coingeckoId }, pathname: '/markets/[id]' }}>
      <Pressable
        accessibilityRole="button"
        className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3.5 py-3"
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        <TokenLogo logoUrl={item.logoUrl} size="sm" symbol={item.symbol} />

        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-center gap-1.5">
            <Text className="shrink text-sm font-bold text-foreground" numberOfLines={1}>
              {item.name}
            </Text>
            <Text className="text-xs font-semibold text-muted">{item.symbol}</Text>
            {isWatched ? <Ionicons color={colors.accent} name="eye" size={13} /> : null}
          </View>
          <View className="flex-row items-center gap-2">
            {item.marketCapRank !== null ? (
              <Text className="text-[11px] font-semibold text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                {`#${item.marketCapRank}`}
              </Text>
            ) : null}
            {item.marketCapUsd !== null ? (
              <Text className="text-[11px] text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                {`MCap ${formatCompactUsd(item.marketCapUsd)}`}
              </Text>
            ) : null}
          </View>
        </View>

        <View className="items-end gap-1">
          <Text className="text-sm font-bold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {item.priceUsd !== null ? formatUsdPrice(item.priceUsd) : 'Unavailable'}
          </Text>
          {change ? (
            <Chip color={change.isPositive ? 'success' : 'danger'} size="sm" variant="soft">
              {change.label}
            </Chip>
          ) : (
            <Text className="text-[11px] text-muted">24h —</Text>
          )}
        </View>

        <Ionicons color={colors.muted} name="chevron-forward" size={16} />
      </Pressable>
    </Link>
  )
}
