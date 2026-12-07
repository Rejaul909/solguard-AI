import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Pressable, Text, View } from 'react-native'

import { getRiskToneTokens } from '@/features/core/ui/guard-ui'
import { TokenLogo } from '@/features/core/ui/token-logo'
import { formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import { useCachedTokenRisk } from '@/features/risk-intelligence/data-access/use-token-risk'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import type { WatchlistToken } from '@/features/watchlist/data-access/watchlist-store'
import type { TokenMarketSnapshot } from '@/features/scanner/data-access/token-scanner-api'

export interface WatchlistUiTokenCardProps {
  isLoadingMarket: boolean
  onRemove: (mintAddress: string) => void
  snapshot?: TokenMarketSnapshot
  token: WatchlistToken
}

/** Card displaying a persisted Watchlist token with live USD price, 24h change, cached risk badge, and actions. */
export function WatchlistUiTokenCard({ isLoadingMarket, onRemove, snapshot, token }: WatchlistUiTokenCardProps) {
  const { colors } = useTheme()
  const cachedRisk = useCachedTokenRisk(token.mintAddress)
  const displayName = snapshot?.name ?? token.name
  const displaySymbol = snapshot?.symbol ?? token.symbol
  const displayLogo = snapshot?.logoUrl ?? token.logoUrl

  const hasPrice = snapshot?.priceUsd !== null && snapshot?.priceUsd !== undefined
  const priceLabel = hasPrice
    ? formatUsdPrice(snapshot.priceUsd!)
    : isLoadingMarket && !snapshot
      ? 'Loading...'
      : 'Unavailable'

  const change =
    snapshot?.priceChange24hPct !== null && snapshot?.priceChange24hPct !== undefined
      ? formatPercentChange(snapshot.priceChange24hPct, ' (24h)')
      : null
  const changeLabel = change ? change.label : isLoadingMarket && !snapshot ? 'Loading 24h...' : '24h unavailable'

  const detailsHref = {
    params: { address: token.mintAddress },
    pathname: '/watchlist/token/[address]' as const,
  }
  const riskHref = {
    params: { address: token.mintAddress },
    pathname: '/intelligence' as const,
  }

  const riskTone = cachedRisk ? getRiskToneTokens(cachedRisk.assessment.category, colors) : null

  return (
    <Card className="gap-3.5 border border-border bg-surface p-4">
      <Link asChild href={detailsHref}>
        <Pressable accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
          <View className="flex-row items-center gap-3">
            <TokenLogo logoUrl={displayLogo} symbol={displaySymbol} />
            <View className="min-w-0 flex-1 gap-0.5">
              <View className="flex-row items-center gap-2">
                <Text className="shrink text-base font-bold text-foreground" numberOfLines={1}>
                  {displayName}
                </Text>
                <Chip color="default" size="sm" variant="soft">
                  {displaySymbol}
                </Chip>
              </View>
              <Text className="font-mono text-xs text-muted">{ellipsify(token.mintAddress, 6)}</Text>
            </View>
            <View className="items-end gap-1">
              <Text className="text-base font-bold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {priceLabel}
              </Text>
              <Chip color={change ? (change.isPositive ? 'success' : 'danger') : 'default'} size="sm" variant="soft">
                {changeLabel}
              </Chip>
            </View>
          </View>
        </Pressable>
      </Link>

      {/* Cached Risk Indicator */}
      <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary px-3 py-2">
        {cachedRisk && riskTone ? (
          <>
            <View className="flex-row items-center gap-1.5">
              <Ionicons color={riskTone.hex} name={riskTone.icon} size={15} />
              <Text className="text-xs font-bold" style={{ color: riskTone.hex }}>
                {cachedRisk.assessment.score !== null
                  ? `${cachedRisk.assessment.category} · ${cachedRisk.assessment.score}/100`
                  : cachedRisk.assessment.category}
              </Text>
            </View>
            <Text className="text-[11px] font-medium text-muted">Cached analysis</Text>
          </>
        ) : (
          <>
            <View className="flex-row items-center gap-1.5">
              <Ionicons color={colors.muted} name="shield-outline" size={14} />
              <Text className="text-xs text-muted">Risk not analyzed yet</Text>
            </View>
            <Text className="text-[11px] font-medium text-accent">Tap Analyze Risk</Text>
          </>
        )}
      </View>

      <View className="flex-row items-center gap-2">
        <Link asChild href={riskHref}>
          <Button className="flex-1" size="sm">
            Analyze Risk
          </Button>
        </Link>
        <Link asChild href={detailsHref}>
          <Button size="sm" variant="outline">
            Details
          </Button>
        </Link>
        <Button
          accessibilityLabel={`Remove ${displaySymbol}`}
          onPress={() => onRemove(token.mintAddress)}
          size="sm"
          variant="ghost"
        >
          Remove
        </Button>
      </View>
    </Card>
  )
}
