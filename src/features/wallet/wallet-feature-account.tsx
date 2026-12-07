import Ionicons from '@expo/vector-icons/Ionicons'
import { Account } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useToast } from 'heroui-native/toast'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { GuardSectionHeader } from '@/features/core/ui/guard-ui'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { formatError } from '@/features/wallet/util/format-error'

const WALLET_DISCONNECT_TOAST_ID = 'wallet-disconnect-error'

export function WalletFeatureAccount({ account, disconnect }: { account: Account; disconnect: () => Promise<void> }) {
  const label = account.label ?? 'Mobile wallet'
  const { cluster } = useAppCluster()
  const { colors } = useTheme()
  const { toast } = useToast()
  const [isDisconnecting, setIsDisconnecting] = useState(false)
  const { data: skrDomain } = useGetPrimarySkrDomain(account.address)
  const { data: isSeekerVerified } = useHasSeekerGenesisToken(account.address)

  async function handleDisconnect() {
    if (isDisconnecting) {
      return
    }

    setIsDisconnecting(true)
    try {
      toast.hide(WALLET_DISCONNECT_TOAST_ID)
      await disconnect()
    } catch (error) {
      toast.show({
        description: formatError(error),
        id: WALLET_DISCONNECT_TOAST_ID,
        label: 'Could not disconnect wallet',
        placement: 'bottom',
        variant: 'danger',
      })
    } finally {
      setIsDisconnecting(false)
    }
  }

  return (
    <Card className="gap-4 border border-border bg-surface p-5">
      <GuardSectionHeader
        icon="wallet-outline"
        subtitle={skrDomain ? `${skrDomain} · ${ellipsify(account.address)}` : ellipsify(account.address)}
        title={label}
        trailing={
          <Chip color={cluster.id === 'solana:mainnet' ? 'success' : 'default'} size="sm" variant="soft">
            {cluster.label}
          </Chip>
        }
      />

      <View className="rounded-xl border border-border bg-surface-secondary px-3.5 py-2.5">
        <Text className="text-[11px] font-medium uppercase tracking-wider text-muted">Public Address</Text>
        <Text className="mt-0.5 font-mono text-xs text-foreground" selectable>
          {account.address}
        </Text>
      </View>

      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row flex-wrap items-center gap-2">
          <Chip color="success" size="sm" variant="soft">
            Connected
          </Chip>
          {isSeekerVerified ? (
            <Chip color="success" size="sm" variant="soft">
              Seeker verified
            </Chip>
          ) : null}
        </View>
        <Button
          accessibilityLabel="Disconnect wallet"
          isDisabled={isDisconnecting}
          onPress={() => void handleDisconnect()}
          size="sm"
          variant="outline"
        >
          <View className="flex-row items-center gap-1.5">
            <Ionicons color={colors.danger} name="power-outline" size={15} />
            <Button.Label>{isDisconnecting ? 'Disconnecting...' : 'Disconnect'}</Button.Label>
          </View>
        </Button>
      </View>
    </Card>
  )
}
