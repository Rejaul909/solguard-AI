import Ionicons from '@expo/vector-icons/Ionicons'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { getSeverityToneTokens } from '@/features/core/ui/guard-ui'
import type {
  RiskFinding,
  RiskFindingSeverity,
  TokenRiskAssessment,
} from '@/features/risk-intelligence/data-access/risk-scoring-engine'
import { useTheme } from '@/features/shell/data-access/use-theme'

function FindingItem({ finding, showPoints }: { finding: RiskFinding; showPoints: boolean }) {
  const { colors } = useTheme()
  const tone = getSeverityToneTokens(finding.severity, colors)

  return (
    <View
      className="gap-2 rounded-xl border border-border bg-surface-secondary px-3.5 py-3"
      style={{ borderLeftColor: tone.hex, borderLeftWidth: 3 }}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-1 flex-row items-center gap-2">
          <Ionicons color={tone.hex} name={tone.icon} size={16} />
          <Text className="flex-1 text-sm font-semibold text-foreground">{finding.title}</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          {showPoints ? (
            <Chip color={finding.points > 0 ? tone.chipColor : 'default'} size="sm" variant="soft">
              {`+${finding.points} pts`}
            </Chip>
          ) : null}
          <Chip color={tone.chipColor} size="sm" variant="soft">
            {finding.severity}
          </Chip>
        </View>
      </View>
      <Text className="shrink text-xs leading-relaxed text-muted" selectable>
        {finding.evidence}
      </Text>
      {finding.source ? (
        <Text className="text-[11px] font-medium text-muted">{`Source: ${finding.source}`}</Text>
      ) : null}
    </View>
  )
}

function FindingsSection({
  defaultExpanded = true,
  emptyText,
  findings,
  severity,
  showPoints,
  title,
}: {
  defaultExpanded?: boolean
  emptyText: string
  findings: RiskFinding[]
  severity: RiskFindingSeverity
  showPoints: boolean
  title: string
}) {
  const { colors } = useTheme()
  const tone = getSeverityToneTokens(severity, colors)
  const [expanded, setExpanded] = useState(defaultExpanded)

  return (
    <Card className="gap-3 border border-border bg-surface p-5">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        className="flex-row items-center justify-between gap-2"
        onPress={() => setExpanded((prev) => !prev)}
      >
        <View className="flex-1 flex-row items-center gap-2.5">
          <View
            className="h-8 w-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: findings.length > 0 ? tone.softBg : colors.surfaceSecondary }}
          >
            <Ionicons color={findings.length > 0 ? tone.hex : colors.muted} name={tone.icon} size={18} />
          </View>
          <Text className="flex-1 text-base font-bold text-foreground">{title}</Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Chip color={findings.length > 0 ? tone.chipColor : 'default'} size="sm" variant="soft">
            {`${findings.length}`}
          </Chip>
          <Ionicons color={colors.muted} name={expanded ? 'chevron-up' : 'chevron-down'} size={18} />
        </View>
      </Pressable>

      {expanded ? (
        findings.length > 0 ? (
          <View className="gap-2.5 pt-1">
            {findings.map((finding) => (
              <FindingItem finding={finding} key={finding.id} showPoints={showPoints} />
            ))}
          </View>
        ) : (
          <Text className="text-sm text-muted">{emptyText}</Text>
        )
      ) : findings.length > 0 ? (
        <Pressable onPress={() => setExpanded(true)}>
          <Text className="text-xs font-semibold text-accent">{`Tap to expand ${findings.length} item${findings.length === 1 ? '' : 's'}`}</Text>
        </Pressable>
      ) : (
        <Text className="text-sm text-muted">{emptyText}</Text>
      )}
    </Card>
  )
}

/** Renders separated Critical, Warning, Verified, and Unknown risk findings with exact point breakdowns. */
export function RiskUiFindingsList({ assessment }: { assessment: TokenRiskAssessment }) {
  const hasAlerts = assessment.criticalFindings.length > 0 || assessment.warnings.length > 0

  return (
    <View className="gap-4">
      <FindingsSection
        defaultExpanded
        emptyText="No critical risk indicators detected across verified signals."
        findings={assessment.criticalFindings}
        severity="CRITICAL"
        showPoints
        title="Critical Findings"
      />

      <FindingsSection
        defaultExpanded
        emptyText="No warning indicators detected across verified signals."
        findings={assessment.warnings}
        severity="WARN"
        showPoints
        title="Warnings"
      />

      <FindingsSection
        defaultExpanded={!hasAlerts}
        emptyText="No verified checks passed for this token."
        findings={assessment.verifiedChecks}
        severity="PASS"
        showPoints={false}
        title="Verified Information"
      />

      <FindingsSection
        defaultExpanded={assessment.category === 'Insufficient Data' || assessment.unknownChecks.length <= 4}
        emptyText="All 14 tracked risk signals were verified."
        findings={assessment.unknownChecks}
        severity="UNKNOWN"
        showPoints={false}
        title="Unknown / Unavailable"
      />
    </View>
  )
}
