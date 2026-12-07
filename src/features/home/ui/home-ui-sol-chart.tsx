import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'

import { formatPercentChange, formatUsdPrice } from '@/features/core/util/format-usd'
import type { ChartPricePoint, ChartTimeframe } from '@/features/markets/data-access/coingecko-markets-api'
import { useSolPriceChart } from '@/features/markets/data-access/use-markets'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { formatError } from '@/features/wallet/util/format-error'

const TIMEFRAMES: readonly ChartTimeframe[] = ['1H', '24H', '7D', '30D']
const CHART_HEIGHT = 148

export function formatPointTimestamp(timestampMs: number, timeframe: ChartTimeframe): string {
  const date = new Date(timestampMs)
  if (timeframe === '1H' || timeframe === '24H') {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  }
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

function buildChartGeometry(
  points: ChartPricePoint[],
  width: number,
  height: number,
  minPrice: number,
  maxPrice: number,
) {
  const padY = 10
  const innerHeight = Math.max(1, height - padY * 2)
  const priceSpan = maxPrice - minPrice
  const safeSpan = priceSpan > 0 ? priceSpan : 1

  const coords = points.map((pt, index) => {
    const x = points.length <= 1 ? 0 : (index / (points.length - 1)) * width
    const ratio = priceSpan > 0 ? (pt.priceUsd - minPrice) / safeSpan : 0.5
    const y = padY + (1 - ratio) * innerHeight
    return { x, y }
  })

  const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`).join(' ')

  const lastCoord = coords[coords.length - 1]
  const areaPath =
    coords.length >= 2 && lastCoord
      ? `${linePath} L ${lastCoord.x.toFixed(2)} ${height.toFixed(2)} L 0 ${height.toFixed(2)} Z`
      : ''

  return { areaPath, coords, linePath }
}

/**
 * SOL/USD price history (1H, 24H, 7D, 30D) drawn edge to edge inside the Home hero card.
 * Touch and drag to read a point; the readout above the chart shows the period's change and range otherwise.
 */
export function HomeUiSolChart() {
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('24H')
  const [chartWidth, setChartWidth] = useState(280)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const { colors } = useTheme()
  const chart = useSolPriceChart(timeframe)

  const data = chart.data
  const points = data?.points ?? []
  const change = data?.changePct !== null && data?.changePct !== undefined ? formatPercentChange(data.changePct) : null
  const isPositive = change ? change.isPositive : true
  const strokeColor = isPositive ? colors.success : colors.danger

  const activeIndex =
    selectedIndex !== null && points.length > 0 ? Math.max(0, Math.min(points.length - 1, selectedIndex)) : null
  const activePoint = activeIndex !== null ? points[activeIndex] : null

  const { areaPath, coords, linePath } =
    data && chartWidth > 0
      ? buildChartGeometry(points, chartWidth, CHART_HEIGHT, data.minPriceUsd, data.maxPriceUsd)
      : { areaPath: '', coords: [], linePath: '' }

  const activeCoord = activeIndex !== null ? coords[activeIndex] : null

  function updateScrubFromTouch(locationX: number) {
    if (points.length < 2 || chartWidth <= 0) {
      return
    }
    const clamped = Math.max(0, Math.min(chartWidth, locationX))
    setSelectedIndex(Math.round((clamped / chartWidth) * (points.length - 1)))
  }

  return (
    <View className="gap-3">
      {/* Readout: scrubbed point, or the period's change and range */}
      <View className="min-h-9 flex-row items-end justify-between gap-2">
        {activePoint ? (
          <>
            <Text className="text-xs text-muted">{formatPointTimestamp(activePoint.timestampMs, timeframe)}</Text>
            <Text className="text-sm font-semibold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {formatUsdPrice(activePoint.priceUsd)}
            </Text>
          </>
        ) : data ? (
          <>
            <View className="gap-0.5">
              <Text className="text-[11px] uppercase tracking-wider text-muted">{`${timeframe} change`}</Text>
              <Text
                className="text-sm font-semibold"
                style={{ color: change ? strokeColor : colors.muted, fontVariant: ['tabular-nums'] }}
              >
                {change ? change.label : '—'}
              </Text>
            </View>
            <View className="items-end gap-0.5">
              <Text className="text-[11px] uppercase tracking-wider text-muted">{`${timeframe} range`}</Text>
              <Text className="text-xs text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                {`${formatUsdPrice(data.minPriceUsd)} – ${formatUsdPrice(data.maxPriceUsd)}`}
              </Text>
            </View>
          </>
        ) : null}
      </View>

      <View
        onLayout={(event) => {
          const nextW = Math.floor(event.nativeEvent.layout.width)
          if (nextW > 0 && nextW !== chartWidth) {
            setChartWidth(nextW)
          }
        }}
        style={{ height: CHART_HEIGHT, width: '100%' }}
      >
        {chart.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={colors.accent} size="small" />
          </View>
        ) : chart.isError || !data ? (
          <Pressable
            accessibilityLabel="Retry loading the SOL price chart"
            accessibilityRole="button"
            className="flex-1 items-center justify-center gap-1 rounded-xl"
            onPress={() => void chart.refetch()}
            style={{ backgroundColor: colors.surfaceSecondary }}
          >
            <Text className="text-sm font-medium text-foreground">Chart unavailable</Text>
            <Text className="px-6 text-center text-xs text-muted" numberOfLines={2}>
              {formatError(chart.error)}
            </Text>
            <Text className="pt-1 text-xs font-semibold text-accent">Tap to retry</Text>
          </Pressable>
        ) : (
          <View
            accessibilityHint="Touch and drag to read prices"
            accessibilityLabel={`SOL price chart, ${timeframe}`}
            onResponderGrant={(e) => updateScrubFromTouch(e.nativeEvent.locationX)}
            onResponderMove={(e) => updateScrubFromTouch(e.nativeEvent.locationX)}
            onResponderRelease={() => setSelectedIndex(null)}
            onResponderTerminate={() => setSelectedIndex(null)}
            onStartShouldSetResponder={() => true}
            style={{ flex: 1 }}
          >
            <Svg height={CHART_HEIGHT} width={chartWidth}>
              <Defs>
                <LinearGradient id="solChartFill" x1="0" x2="0" y1="0" y2="1">
                  <Stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
                  <Stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
                </LinearGradient>
              </Defs>

              {areaPath ? <Path d={areaPath} fill="url(#solChartFill)" /> : null}
              {linePath ? (
                <Path
                  d={linePath}
                  fill="none"
                  stroke={strokeColor}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                />
              ) : null}

              {activeCoord ? (
                <>
                  <Line
                    stroke={colors.muted}
                    strokeOpacity={0.5}
                    strokeWidth={1}
                    x1={activeCoord.x}
                    x2={activeCoord.x}
                    y1={0}
                    y2={CHART_HEIGHT}
                  />
                  <Circle
                    cx={activeCoord.x}
                    cy={activeCoord.y}
                    fill={strokeColor}
                    r={4.5}
                    stroke={colors.surface}
                    strokeWidth={2}
                  />
                </>
              ) : null}
            </Svg>
          </View>
        )}
      </View>

      {/* Timeframe segmented control */}
      <View className="flex-row rounded-full p-1" style={{ backgroundColor: colors.surfaceSecondary }}>
        {TIMEFRAMES.map((tf) => {
          const isSelected = timeframe === tf
          return (
            <Pressable
              accessibilityLabel={`Show ${tf} chart`}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              className="flex-1 items-center justify-center rounded-full py-1.5"
              key={tf}
              onPress={() => {
                setSelectedIndex(null)
                setTimeframe(tf)
              }}
              style={{ backgroundColor: isSelected ? colors.surface : 'transparent' }}
            >
              <Text className="text-xs font-semibold" style={{ color: isSelected ? colors.foreground : colors.muted }}>
                {tf}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}
