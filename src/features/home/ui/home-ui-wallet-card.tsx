import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet, type Account } from '@wallet-ui/react-native-kit'
import { Link } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { WalletNetworkChip } from '@/features/cluster/ui/network-ui-chips'
import { HomeUiSectionTitle } from '@/features/home/ui/home-ui-section-title'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { useGetBalance } from '@/features/wallet/data-access/use-get-balance'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { formatError } from '@/features/wallet/util/format-error'
import { formatLamports } from '@/features/wallet/util/format-lamports'

/** Wallet summary on Home: balance when connected, a single connect action when not. */
export function HomeUiWalletCard() {
  const { account, connect } = useMobileWallet()
  const { cluster } = useAppCluster()
  const { colors } = useTheme()

  return (
    <View className="gap-2.5">
      <HomeUiSectionTitle href="/wallet" linkLabel="Open" title="Wallet" />
      <Card className="gap-4 border border-border bg-surface p-4">
        {account ? (
          <HomeWalletConnectedDetails account={account} />
        ) : (
          <View className="gap-4">
            <View className="flex-row items-center gap-3">
              <View
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: colors.accentSoft }}
              >
                <Ionicons color={colors.accent} name="wallet-outline" size={18} />
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-semibold text-foreground">No wallet connected</Text>
                <Text className="text-xs text-muted">
                  {`Connect with Mobile Wallet Adapter to see your ${cluster.label} balance and activity.`}
                </Text>
              </View>
            </View>
            <View className="flex-row items-center justify-between gap-3">
              <WalletNetworkChip />
              <WalletUiConnectButton connect={connect} size="sm">
                Connect Wallet
              </WalletUiConnectButton>
            </View>
          </View>
        )}
      </Card>
    </View>
  )
}

function HomeWalletConnectedDetails({ account }: { account: Account }) {
  const balance = useGetBalance(account.address)
  const { data: skrDomain } = useGetPrimarySkrDomain(account.address)
  const { data: isSeekerVerified } = useHasSeekerGenesisToken(account.address)
  const lamports = balance.data?.value
  const balanceText = lamports !== undefined ? formatLamports(lamports) : balance.isError ? 'Unavailable' : 'Loading…'

  return (
    <View className="gap-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          <Text className="text-[11px] uppercase tracking-wider text-muted">Available balance</Text>
          <Text
            className="text-2xl font-semibold tracking-tight text-foreground"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {balanceText}
          </Text>
          {balance.isError ? <Text className="text-xs text-danger">{formatError(balance.error)}</Text> : null}
        </View>
        <WalletNetworkChip />
      </View>

      <View className="flex-row items-center justify-between gap-3 border-t border-border pt-3">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-sm font-medium text-foreground" numberOfLines={1}>
            {account.label ?? 'Mobile wallet'}
          </Text>
          <Text className="font-mono text-xs text-muted" numberOfLines={1}>
            {skrDomain ? `${skrDomain} · ${ellipsify(account.address)}` : ellipsify(account.address)}
          </Text>
        </View>
        {isSeekerVerified ? (
          <Chip color="success" size="sm" variant="soft">
            Seeker verified
          </Chip>
        ) : null}
        <Link asChild href="/wallet/activity">
          <Button size="sm" variant="outline">
            Activity
          </Button>
        </Link>
      </View>
    </View>
  )
}
