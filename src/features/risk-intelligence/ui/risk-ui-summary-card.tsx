import Ionicons from '@expo/vector-icons/Ionicons'
import { Alert } from 'heroui-native'
import { Card } from 'heroui-native/card'
import { Chip, type ChipProps } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { getRiskToneTokens } from '@/features/core/ui/guard-ui'
import { TokenLogo } from '@/features/core/ui/token-logo'
import type { RawTokenRiskSignals, RiskSourceFetchStatus } from '@/features/risk-intelligence/data-access/risk-data-api'
import type { RiskCategory, TokenRiskAssessment } from '@/features/risk-intelligence/data-access/risk-scoring-engine'
import { RiskUiScoreGauge } from '@/features/risk-intelligence/ui/risk-ui-score-gauge'
import { useTheme, type ThemePalette } from '@/features/shell/data-access/use-theme'
import { ellipsify } from '@/features/wallet/util/ellipsify'

export function getRiskCategoryChipColor(category: RiskCategory): ChipProps['color'] {
  switch (category) {
    case 'Low Risk':
      return 'success'
    case 'Moderate Risk':
      return 'warning'
    case 'High Risk':
    case 'Critical Risk':
      return 'danger'
    case 'Insufficient Data':
      return 'default'
  }
}

function getSourceDotColor(status: RiskSourceFetchStatus, colors: ThemePalette): string {
  switch (status) {
    case 'ok':
      return colors.success
    case 'not_found':
    case 'stale':
      return colors.neutral
    case 'rate_limited':
      return colors.warning
    case 'network_error':
    case 'unavailable':
    case 'unexpected_response':
      return colors.danger
  }
}

function formatSourceStatusValue(status: RiskSourceFetchStatus): string {
  switch (status) {
    case 'ok':
      return 'OK'
    case 'not_found':
      return 'Unindexed'
    case 'stale':
      return 'Stale'
    case 'rate_limited':
      return 'Rate limited'
    case 'network_error':
      return 'Network error'
    case 'unexpected_response':
      return 'Invalid data'
    case 'unavailable':
      return 'Unavailable'
  }
}

function formatTokenProgramLabel(tokenProgram: RawTokenRiskSignals['onChain']['tokenProgram']): string {
  switch (tokenProgram) {
    case 'spl-token':
      return 'SPL Token'
    case 'spl-token-2022':
      return 'Token-2022'
    case 'other':
      return 'Non-Mint / Other'
    case null:
      return 'Program Unknown'
  }
}

/** Overall risk summary card showing circular risk gauge, category, coverage bar, control context, and source status. */
export function RiskUiSummaryCard({
  assessment,
  signals,
}: {
  assessment: TokenRiskAssessment
  signals: RawTokenRiskSignals
}) {
  const { colors } = useTheme()
  const displayName = signals.identity.name ?? ellipsify(signals.mintAddress, 6)
  const displaySymbol = signals.identity.symbol ?? 'TOKEN'
  const tone = getRiskToneTokens(assessment.category, colors)
  const coverageColor = assessment.coverage.percentage >= 65 ? colors.accent : colors.neutral

  const sourceEntries: { label: string; status: RiskSourceFetchStatus }[] = [
    { label: 'Mainnet RPC', status: signals.sourceStatuses.solanaRpc.status },
    { label: 'CoinGecko/GT', status: signals.sourceStatuses.marketData.status },
    { label: 'Jupiter', status: signals.sourceStatuses.jupiter.status },
    { label: 'RugCheck', status: signals.sourceStatuses.rugCheck.status },
  ]

  return (
    <View className="gap-4">
      <Card className="gap-4 border border-border bg-surface p-5">
        {/* Token Identity */}
        <View className="flex-row items-start gap-3.5">
          <TokenLogo logoUrl={signals.identity.logoUrl} size="lg" symbol={displaySymbol} />
          <View className="min-w-0 flex-1 gap-1">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="shrink text-xl font-bold tracking-tight text-foreground">{displayName}</Text>
              <Chip color="default" size="sm" variant="soft">
                {displaySymbol}
              </Chip>
              <Chip color="accent" size="sm" variant="soft">
                {formatTokenProgramLabel(signals.onChain.tokenProgram)}
              </Chip>
            </View>
            <Text className="font-mono text-xs text-muted" selectable>
              {signals.mintAddress}
            </Text>
          </View>
        </View>

        {/* Risk Score Visualization */}
        <View className="flex-row items-center gap-3.5 rounded-2xl border border-border bg-surface-secondary p-4">
          <RiskUiScoreGauge category={assessment.category} score={assessment.score} />
          <View className="flex-1 gap-1.5">
            <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted" numberOfLines={1}>
              Overall Risk Rating
            </Text>
            <View
              className="flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-1"
              style={{ backgroundColor: tone.softBg }}
            >
              <Ionicons color={tone.hex} name={tone.icon} size={13} />
              <Text className="text-[11px] font-bold tracking-wider" numberOfLines={1} style={{ color: tone.hex }}>
                {tone.badgeText}
              </Text>
            </View>
            <Text className="text-xs leading-relaxed text-muted">
              {assessment.score !== null
                ? 'Higher score indicates more detected risk indicators (0–100 scale).'
                : `Insufficient coverage for numeric rating. Partial points detected: ${assessment.partialRiskPoints}`}
            </Text>
          </View>
        </View>

        {/* Coverage Meter */}
        <View className="gap-2 rounded-xl border border-border bg-surface-secondary px-3.5 py-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2">
              <Ionicons color={colors.accent} name="shield-half-outline" size={17} />
              <Text className="text-sm font-semibold text-foreground">Data Coverage</Text>
            </View>
            <Text className="text-sm font-bold text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {`${assessment.coverage.percentage}% (${assessment.coverage.availableSignals}/${assessment.coverage.totalSignals} signals)`}
            </Text>
          </View>
          <View className="h-2 w-full overflow-hidden rounded-full bg-default">
            <View
              className="h-2 rounded-full"
              style={{
                backgroundColor: coverageColor,
                width: `${Math.max(4, Math.min(100, assessment.coverage.percentage))}%`,
              }}
            />
          </View>
        </View>

        {assessment.category === 'Insufficient Data' && assessment.missingBaselineReasons.length > 0 ? (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Insufficient data for full classification</Alert.Title>
              <Alert.Description>{assessment.missingBaselineReasons.join(' ')}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        {assessment.controlContextNotice ? (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Issuer Control Context (Not Proof of Fraud)</Alert.Title>
              <Alert.Description>{assessment.controlContextNotice}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        {/* Source Diagnostics Grid */}
        <View className="gap-2.5">
          <Text className="text-xs font-bold uppercase tracking-wider text-muted">Data Source Availability</Text>
          <View className="flex-row flex-wrap gap-2">
            {sourceEntries.map((entry) => {
              const dotHex = getSourceDotColor(entry.status, colors)
              return (
                <View
                  className="min-w-[46%] flex-1 flex-row items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary px-3 py-2"
                  key={entry.label}
                >
                  <View className="flex-row items-center gap-2">
                    <View className="h-2 w-2 rounded-full" style={{ backgroundColor: dotHex }} />
                    <Text className="text-xs font-medium text-foreground">{entry.label}</Text>
                  </View>
                  <Text className="text-xs font-semibold" style={{ color: dotHex }}>
                    {formatSourceStatusValue(entry.status)}
                  </Text>
                </View>
              )
            })}
          </View>
          <Text className="text-xs text-muted">
            {`Last updated: ${new Date(signals.fetchedAt).toLocaleTimeString()}${signals.fromCache ? ' (cached)' : ''} • Mainnet RPC`}
          </Text>
        </View>

        <View className="rounded-xl border border-border bg-surface-secondary px-3.5 py-2.5">
          <Text className="text-xs leading-relaxed text-muted">{assessment.disclaimer}</Text>
        </View>
      </Card>
    </View>
  )
}
