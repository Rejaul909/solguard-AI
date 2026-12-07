import { useQueryClient } from '@tanstack/react-query'
import { View } from 'react-native'

import { DataNetworkChip, WalletNetworkChip } from '@/features/cluster/ui/network-ui-chips'
import { HomeUiGlobalMarketCard } from '@/features/home/ui/home-ui-global-market-card'
import { HomeUiMarketCard } from '@/features/home/ui/home-ui-market-card'
import { HomeUiPopularTokensCard } from '@/features/home/ui/home-ui-popular-tokens-card'
import { HomeUiQuickActions } from '@/features/home/ui/home-ui-quick-actions'
import { HomeUiWalletCard } from '@/features/home/ui/home-ui-wallet-card'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

/** Home: SOL market at a glance, the main actions, Solana token prices, and the wallet. Pull down to refresh. */
export function HomeFeatureEntry() {
  const queryClient = useQueryClient()

  return (
    <ShellUiPage onRefresh={() => queryClient.refetchQueries({ type: 'active' })}>
      <View className="flex-row flex-wrap items-center gap-1.5">
        <DataNetworkChip />
        <WalletNetworkChip />
      </View>

      <HomeUiMarketCard />

      <HomeUiQuickActions />

      <HomeUiPopularTokensCard />

      <HomeUiGlobalMarketCard />

      <HomeUiWalletCard />
    </ShellUiPage>
  )
}
