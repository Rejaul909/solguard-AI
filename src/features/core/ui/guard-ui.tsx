import Ionicons from '@expo/vector-icons/Ionicons'
import { Card } from 'heroui-native/card'
import { Chip, type ChipProps } from 'heroui-native/chip'
import { cn } from 'heroui-native/utils'
import type { ComponentProps, ReactNode } from 'react'
import { ActivityIndicator, Image, Text, View } from 'react-native'

import type { RiskCategory, RiskFindingSeverity } from '@/features/risk-intelligence/data-access/risk-scoring-engine'
import { useTheme, type ThemePalette } from '@/features/shell/data-access/use-theme'

const SOLGUARD_LOGO = require('@/assets/images/solguard-logo.png')

/** Official SolGuard AI brand logo rendered cleanly across Dark and Light surfaces. */
export function SolGuardLogo({ size = 36 }: { size?: number }) {
  const borderRadius = Math.max(6, Math.round(size * 0.22))
  return (
    <Image
      accessibilityLabel="SolGuard AI logo"
      resizeMode="contain"
      source={SOLGUARD_LOGO}
      style={{ borderRadius, height: size, width: size }}
    />
  )
}

export type IoniconName = ComponentProps<typeof Ionicons>['name']

export interface RiskToneTokens {
  badgeText: string
  chipColor: ChipProps['color']
  hex: string
  icon: IoniconName
  softBg: string
}

/** Maps an overall RiskCategory to consistent colors, uppercase label, and icon across screens. */
export function getRiskToneTokens(category: RiskCategory, colors: ThemePalette): RiskToneTokens {
  switch (category) {
    case 'Low Risk':
      return {
        badgeText: 'LOW RISK',
        chipColor: 'success',
        hex: colors.success,
        icon: 'shield-checkmark',
        softBg: colors.successSoft,
      }
    case 'Moderate Risk':
      return {
        badgeText: 'MODERATE RISK',
        chipColor: 'warning',
        hex: colors.warning,
        icon: 'alert-circle',
        softBg: colors.warningSoft,
      }
    case 'High Risk':
      return {
        badgeText: 'HIGH RISK',
        chipColor: 'danger',
        hex: colors.danger,
        icon: 'warning',
        softBg: colors.dangerSoft,
      }
    case 'Critical Risk':
      return {
        badgeText: 'CRITICAL RISK',
        chipColor: 'danger',
        hex: colors.danger,
        icon: 'skull-outline',
        softBg: colors.dangerSoft,
      }
    case 'Insufficient Data':
      return {
        badgeText: 'INSUFFICIENT DATA',
        chipColor: 'default',
        hex: colors.neutral,
        icon: 'help-circle-outline',
        softBg: colors.neutralSoft,
      }
  }
}

/** Maps individual finding severity (CRITICAL, WARN, PASS, UNKNOWN) to consistent visual tokens. */
export function getSeverityToneTokens(severity: RiskFindingSeverity, colors: ThemePalette): RiskToneTokens {
  switch (severity) {
    case 'CRITICAL':
      return {
        badgeText: 'CRITICAL',
        chipColor: 'danger',
        hex: colors.danger,
        icon: 'alert-circle',
        softBg: colors.dangerSoft,
      }
    case 'WARN':
      return {
        badgeText: 'WARN',
        chipColor: 'warning',
        hex: colors.warning,
        icon: 'warning',
        softBg: colors.warningSoft,
      }
    case 'PASS':
      return {
        badgeText: 'PASS',
        chipColor: 'success',
        hex: colors.success,
        icon: 'checkmark-circle',
        softBg: colors.successSoft,
      }
    case 'UNKNOWN':
      return {
        badgeText: 'UNKNOWN',
        chipColor: 'default',
        hex: colors.neutral,
        icon: 'help-circle',
        softBg: colors.neutralSoft,
      }
  }
}

/** Shared section header with subtle circular icon badge and optional trailing metadata/action. */
export function GuardSectionHeader({
  icon,
  iconColor,
  subtitle,
  title,
  trailing,
}: {
  icon: IoniconName
  iconColor?: string
  subtitle?: string
  title: string
  trailing?: ReactNode
}) {
  const { colors } = useTheme()
  const activeColor = iconColor ?? colors.accent

  return (
    <View className="flex-row items-start gap-3">
      <View
        className="mt-0.5 h-9 w-9 items-center justify-center rounded-xl border border-border"
        style={{ backgroundColor: colors.surfaceSecondary }}
      >
        <Ionicons color={activeColor} name={icon} size={18} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-lg font-bold tracking-tight text-foreground">{title}</Text>
        {subtitle ? <Text className="text-xs leading-relaxed text-muted">{subtitle}</Text> : null}
      </View>
      {trailing}
    </View>
  )
}

/** Shared tabular-numeral metric box for prices, market cap, liquidity, FDV, and coverage stats. */
export function GuardMetricTile({
  className,
  label,
  subvalue,
  tone = 'default',
  value,
}: {
  className?: string
  label: string
  subvalue?: string
  tone?: 'accent' | 'danger' | 'default' | 'success' | 'warning'
  value: string
}) {
  const valueToneClass =
    tone === 'success'
      ? 'text-success'
      : tone === 'warning'
        ? 'text-warning'
        : tone === 'danger'
          ? 'text-danger'
          : tone === 'accent'
            ? 'text-accent'
            : 'text-foreground'

  return (
    <View className={cn('flex-1 rounded-xl border border-border bg-surface-secondary px-3.5 py-2.5', className)}>
      <Text className="text-[11px] font-medium uppercase tracking-wider text-muted">{label}</Text>
      <Text
        className={cn('mt-1 text-base font-bold', valueToneClass)}
        numberOfLines={1}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
      {subvalue ? <Text className="mt-0.5 text-xs text-muted">{subvalue}</Text> : null}
    </View>
  )
}

/** Consistent loading or empty-state card across Scanner, Risk Intelligence, Watchlist, and Activity. */
export function GuardStateCard({
  action,
  description,
  icon = 'shield-outline',
  loading = false,
  title,
}: {
  action?: ReactNode
  description: string
  icon?: IoniconName
  loading?: boolean
  title: string
}) {
  const { colors } = useTheme()

  return (
    <Card className="gap-3 border border-border bg-surface p-5">
      <View className="flex-row items-center gap-3">
        <View
          className="h-10 w-10 items-center justify-center rounded-xl border border-border"
          style={{ backgroundColor: colors.surfaceSecondary }}
        >
          {loading ? (
            <ActivityIndicator color={colors.accent} size="small" />
          ) : (
            <Ionicons color={colors.accent} name={icon} size={20} />
          )}
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-bold text-foreground">{title}</Text>
          <Text className="text-sm leading-relaxed text-muted">{description}</Text>
        </View>
      </View>
      {action ? <View className="flex-row flex-wrap gap-2.5 pt-1">{action}</View> : null}
    </Card>
  )
}

/** Compact status pill wrapping HeroUI Chip with consistent uppercase weight. */
export function GuardStatusChip({ color = 'default', label }: { color?: ChipProps['color']; label: string }) {
  return (
    <Chip color={color} size="sm" variant="soft">
      {label}
    </Chip>
  )
}
