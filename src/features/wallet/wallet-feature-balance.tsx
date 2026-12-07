import Ionicons from '@expo/vector-icons/Ionicons'
import { Account } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Text, View } from 'react-native'

import { GuardSectionHeader } from '@/features/core/ui/guard-ui'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { useGetBalance } from '@/features/wallet/data-access/use-get-balance'
import { formatLamports } from '@/features/wallet/util/format-lamports'
import { formatError } from './util/format-error'
import { WalletUiStatusAlert } from './ui/wallet-ui-status-alert'

export function WalletFeatureBalance({ account }: { account: Account }) {
  const balance = useGetBalance(account.address)
  const { colors } = useTheme()
  const value = balance.data?.value
  const balanceText = value !== undefined ? formatLamports(value) : balance.isError ? 'Unable to load' : 'Loading...'
  // A failed refetch keeps the last value, so say so rather than passing it off as current.
  const isStale = value !== undefined && balance.isError

  return (
    <Card className="w-full gap-4 border border-border bg-surface p-5">
      <GuardSectionHeader
        icon="cash-outline"
        subtitle="Live native SOL balance from active cluster RPC."
        title="Balance"
        trailing={
          <Button
            accessibilityLabel="Refresh balance"
            isDisabled={balance.isFetching}
            isIconOnly
            onPress={() => void balance.refetch()}
            size="sm"
            variant="outline"
          >
            <Ionicons color={colors.accent} name={balance.isFetching ? 'sync-outline' : 'refresh-outline'} size={17} />
          </Button>
        }
      />

      <View className="rounded-xl border border-border bg-surface-secondary px-4 py-3">
        <Text className="text-[11px] font-medium uppercase tracking-wider text-muted">Available Balance</Text>
        <Text
          className="mt-1 text-3xl font-bold tracking-tight text-foreground"
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {balanceText}
        </Text>
        {isStale ? <Text className="mt-1 text-xs text-muted">Last known value; refresh failed</Text> : null}
      </View>

      {balance.isError ? (
        <WalletUiStatusAlert description={formatError(balance.error)} status="danger" title="Balance error" />
      ) : null}
    </Card>
  )
}
