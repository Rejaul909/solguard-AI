import { Link } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Fragment } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'

import { TokenLogo } from '@/features/core/ui/token-logo'
import { formatCompactUsd, formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import { HomeUiSectionTitle } from '@/features/home/ui/home-ui-section-title'
import { usePopularSolanaTokens } from '@/features/markets/data-access/use-markets'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { formatError } from '@/features/wallet/util/format-error'

/** Curated Solana tokens (SOL, USDC, BONK, JUP, RAY, PYUSD) as a compact price list. */
export function HomeUiPopularTokensCard() {
  const popular = usePopularSolanaTokens()
  const { colors } = useTheme()
  const tokens = popular.data ?? []

  return (
    <View className="gap-2.5">
      <HomeUiSectionTitle href="/markets" linkLabel="See all" title="Solana tokens" />

      <Card className="border border-border bg-surface p-0">
        {popular.isLoading ? (
          <View className="flex-row items-center gap-2.5 px-4 py-5">
            <ActivityIndicator color={colors.accent} size="small" />
            <Text className="text-xs text-muted">Loading prices…</Text>
          </View>
        ) : popular.isError ? (
          <View className="gap-3 px-4 py-4">
            <View className="gap-1">
              <Text className="text-sm font-semibold text-foreground">Token prices unavailable</Text>
              <Text className="text-xs text-muted">{formatError(popular.error)}</Text>
            </View>
            <Button className="self-start" onPress={() => void popular.refetch()} size="sm" variant="outline">
              Try again
            </Button>
          </View>
        ) : (
          tokens.map((token, index) => {
            const change = token.change24hPct !== null ? formatPercentChange(token.change24hPct) : null
            return (
              <Fragment key={token.coingeckoId}>
                {index > 0 ? <View className="ml-16 h-px bg-border" /> : null}
                <Link asChild href={{ params: { id: token.coingeckoId }, pathname: '/markets/[id]' }}>
                  <Pressable
                    accessibilityLabel={`${token.name}, ${token.priceUsd !== null ? formatUsdPrice(token.priceUsd) : 'price unavailable'}${change ? `, ${change.label} in 24 hours` : ''}`}
                    accessibilityRole="button"
                    className="flex-row items-center gap-3 px-4 py-3"
                    style={({ pressed }) => ({ backgroundColor: pressed ? colors.surfaceSecondary : 'transparent' })}
                  >
                    <TokenLogo logoUrl={token.logoUrl} size="sm" symbol={token.symbol} />
                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text className="text-sm font-semibold text-foreground">{token.symbol}</Text>
                      <Text className="text-xs text-muted" numberOfLines={1}>
                        {token.marketCapUsd !== null
                          ? `${token.name} · ${formatCompactUsd(token.marketCapUsd)}`
                          : token.name}
                      </Text>
                    </View>
                    <View className="items-end gap-0.5">
                      <Text className="text-sm font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                        {token.priceUsd !== null ? formatUsdPrice(token.priceUsd) : '—'}
                      </Text>
                      <Text
                        className="text-xs font-medium"
                        style={{
                          color: change ? (change.isPositive ? colors.success : colors.danger) : colors.muted,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {change ? change.label : '—'}
                      </Text>
                    </View>
                  </Pressable>
                </Link>
              </Fragment>
            )
          })
        )}
      </Card>
    </View>
  )
}
