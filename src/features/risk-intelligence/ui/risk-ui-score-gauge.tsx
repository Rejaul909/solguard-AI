import { Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { getRiskToneTokens } from '@/features/core/ui/guard-ui'
import type { RiskCategory } from '@/features/risk-intelligence/data-access/risk-scoring-engine'
import { useTheme } from '@/features/shell/data-access/use-theme'

const GAUGE_SIZE = 104
const STROKE_WIDTH = 9
const RADIUS = (GAUGE_SIZE - STROKE_WIDTH) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Circular SVG risk score gauge with proportional progress ring or dashed N/A state when data is insufficient. */
export function RiskUiScoreGauge({ category, score }: { category: RiskCategory; score: number | null }) {
  const { colors } = useTheme()
  const tone = getRiskToneTokens(category, colors)
  const clampedScore = score === null ? 0 : Math.max(0, Math.min(100, score))
  const progressLength = score === null ? 0 : (clampedScore / 100) * CIRCUMFERENCE
  const dashOffset = CIRCUMFERENCE - progressLength

  return (
    <View className="items-center justify-center" style={{ height: GAUGE_SIZE, width: GAUGE_SIZE }}>
      <Svg height={GAUGE_SIZE} viewBox={`0 0 ${GAUGE_SIZE} ${GAUGE_SIZE}`} width={GAUGE_SIZE}>
        <Circle
          cx={GAUGE_SIZE / 2}
          cy={GAUGE_SIZE / 2}
          fill="none"
          r={RADIUS}
          stroke={colors.border}
          strokeDasharray={score === null ? '6 6' : undefined}
          strokeWidth={STROKE_WIDTH}
        />
        {score !== null ? (
          <Circle
            cx={GAUGE_SIZE / 2}
            cy={GAUGE_SIZE / 2}
            fill="none"
            originX={GAUGE_SIZE / 2}
            originY={GAUGE_SIZE / 2}
            r={RADIUS}
            rotation={-90}
            stroke={tone.hex}
            strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            strokeWidth={STROKE_WIDTH}
          />
        ) : null}
      </Svg>
      <View className="absolute items-center justify-center">
        <Text
          className="text-3xl font-bold tracking-tight"
          style={{ color: score !== null ? tone.hex : colors.muted, fontVariant: ['tabular-nums'] }}
        >
          {score !== null ? `${score}` : 'N/A'}
        </Text>
        <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          {score !== null ? '/ 100' : 'Coverage'}
        </Text>
      </View>
    </View>
  )
}
