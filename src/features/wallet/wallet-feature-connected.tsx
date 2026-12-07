import Ionicons from '@expo/vector-icons/Ionicons'
import type { Account, useMobileWallet } from '@wallet-ui/react-native-kit'
import { Link } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Text, View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'
import { WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'

export function WalletFeatureConnected({
  account,
  wallet,
}: {
  account: Account
  wallet: ReturnType<typeof useMobileWallet>
}) {
  const { colors } = useTheme()

  return (
    <View className="gap-4">
      <WalletFeatureAccount account={account} disconnect={wallet.disconnect} />
      <WalletFeatureBalance account={account} />
      <Card className="gap-3 border border-border bg-surface p-5">
        <Text className="text-xs font-bold uppercase tracking-wider text-muted">Wallet Actions &amp; Settings</Text>
        <View className="flex-row flex-wrap gap-2.5">
          <Link asChild href="/wallet/activity">
            <Button className="flex-1" variant="outline">
              <View className="flex-row items-center justify-center gap-2">
                <Ionicons color={colors.accent} name="time-outline" size={18} />
                <Button.Label>Activity</Button.Label>
              </View>
            </Button>
          </Link>
          <Link asChild href="/settings">
            <Button className="flex-1" variant="ghost">
              <View className="flex-row items-center justify-center gap-2">
                <Ionicons color={colors.muted} name="settings-outline" size={18} />
                <Button.Label>Settings</Button.Label>
              </View>
            </Button>
          </Link>
        </View>
      </Card>
    </View>
  )
}
