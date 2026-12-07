import Constants from 'expo-constants'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { GuardSectionHeader, SolGuardLogo } from '@/features/core/ui/guard-ui'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { ShellUiThemeSwitcher } from '@/features/shell/ui/shell-ui-theme-switcher'
import packageJson from '../../../package.json'

export function SettingsFeatureEntry() {
  const { cluster } = useAppCluster()
  const { colors } = useTheme()
  const appName = Constants.expoConfig?.name ?? 'SolGuard AI'
  const appVersion = packageJson.version

  return (
    <ShellUiPage contentClassName="flex-1 justify-between gap-6">
      <View className="gap-5">
        <View className="gap-2.5">
          <Text className="px-1 text-xs font-bold uppercase tracking-widest text-muted">Network</Text>
          <Link asChild href="/settings/cluster">
            <Pressable accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
              <Card className="gap-3 border border-border bg-surface p-5">
                <GuardSectionHeader
                  icon="server-outline"
                  subtitle="RPC endpoint and wallet authorization target."
                  title="Cluster"
                  trailing={
                    <View className="flex-row items-center gap-2">
                      <Chip color={cluster.id === 'solana:mainnet' ? 'success' : 'default'} size="sm" variant="soft">
                        {cluster.label}
                      </Chip>
                      <Ionicons color={colors.muted} name="chevron-forward" size={18} />
                    </View>
                  }
                />
                {cluster.url ? (
                  <View className="rounded-xl border border-border bg-surface-secondary px-3 py-2">
                    <Text className="font-mono text-xs text-muted" numberOfLines={1}>
                      {cluster.url}
                    </Text>
                  </View>
                ) : null}
              </Card>
            </Pressable>
          </Link>
        </View>

        <View className="gap-2.5">
          <Text className="px-1 text-xs font-bold uppercase tracking-widest text-muted">Appearance</Text>
          <Card className="gap-3.5 border border-border bg-surface p-5">
            <GuardSectionHeader
              icon="color-palette-outline"
              subtitle="Choose Dark, Light, or follow your Android system theme."
              title="Theme"
            />
            <ShellUiThemeSwitcher />
          </Card>
        </View>

        <View className="gap-2.5">
          <Text className="px-1 text-xs font-bold uppercase tracking-widest text-muted">About</Text>
          <Card className="gap-2.5 border border-border bg-surface p-5">
            <View className="flex-row items-center gap-3">
              <SolGuardLogo size={40} />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-lg font-bold tracking-tight text-foreground">SolGuard AI</Text>
                <Text className="text-xs leading-relaxed text-muted">
                  Scan Before You Buy — Solana SPL &amp; Token-2022 Risk Intelligence.
                </Text>
              </View>
            </View>
            <Text className="pt-0.5 text-xs leading-relaxed text-muted">
              Market analytics powered by CoinGecko via a server-side proxy. On-chain authority checks run directly
              against Solana Mainnet RPC.
            </Text>
          </Card>
        </View>
      </View>

      <Text className="w-full py-2 text-center text-xs font-medium text-muted">{`${appName} v${appVersion}`}</Text>
    </ShellUiPage>
  )
}
