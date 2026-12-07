import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Link } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { GuardSectionHeader } from '@/features/core/ui/guard-ui'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletFeatureConnected } from '@/features/wallet/wallet-feature-connected'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

export function WalletFeatureEntry() {
  const wallet = useMobileWallet()
  const { account, connect } = wallet
  const { cluster } = useAppCluster()
  const { colors } = useTheme()

  return (
    <ShellUiPage>
      {account ? (
        <WalletFeatureConnected account={account} wallet={wallet} />
      ) : (
        <View className="gap-4">
          <Card className="gap-4 border border-border bg-surface p-5">
            <GuardSectionHeader
              icon="wallet-outline"
              subtitle="Connect an Android Solana wallet via Mobile Wallet Adapter."
              title="Wallet Connection"
              trailing={
                <Chip color={cluster.id === 'solana:mainnet' ? 'success' : 'default'} size="sm" variant="soft">
                  {cluster.label}
                </Chip>
              }
            />

            <View className="gap-2 rounded-xl border border-border bg-surface-secondary p-3.5">
              <View className="flex-row items-center gap-2">
                <Ionicons color={colors.accent} name="shield-checkmark-outline" size={16} />
                <Text className="text-xs font-semibold text-foreground">Non-Custodial Authorization</Text>
              </View>
              <Text className="text-xs leading-relaxed text-muted">
                SolGuard AI requests only your public wallet address and read-only cluster visibility. Private keys stay
                inside Phantom, Solflare, or Seed Vault.
              </Text>
            </View>

            <View className="gap-2.5">
              <WalletUiConnectButton connect={connect} size="lg">
                Connect Wallet
              </WalletUiConnectButton>
              <Link asChild href="/settings/cluster">
                <Button size="sm" variant="outline">
                  Configure Cluster ({cluster.label})
                </Button>
              </Link>
            </View>
          </Card>
        </View>
      )}
    </ShellUiPage>
  )
}
