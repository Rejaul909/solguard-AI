import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AppIdentity } from '@wallet-ui/react-native-kit'
import { MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { HeroUINativeProvider } from 'heroui-native/provider'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import type { PropsWithChildren, ReactNode } from 'react'
import { useMemo } from 'react'

import { ClusterProvider, useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createClusterProps } from '@/features/cluster/data-access/create-cluster-props'
import { hydrateStoredTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiThemeStatusBar } from '@/features/shell/ui/shell-ui-theme-status-bar'
import { createAsyncStorageAuthorizationCache } from '@/features/wallet/data-access/async-storage-authorization-cache'
import { createClusterAuthorizationCacheRegistry } from '@/features/wallet/data-access/cluster-authorization-cache'
import { createWatchlistProps } from '@/features/watchlist/data-access/create-watchlist-props'
import { WatchlistProvider } from '@/features/watchlist/data-access/watchlist-provider'

hydrateStoredTheme()

const identity: AppIdentity = { name: 'Sol Guard Ai', uri: 'sol-guard-ai://sol-guard-ai' }
const queryClient = new QueryClient()
const clusterConfig = createClusterProps()
const watchlistConfig = createWatchlistProps()
const walletAuthCacheRegistry = createClusterAuthorizationCacheRegistry({
  createBackingCache: createAsyncStorageAuthorizationCache,
})

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <QueryClientProvider client={queryClient}>
          <ClusterProvider store={clusterConfig.store}>
            <WatchlistProvider store={watchlistConfig.store}>
              <AppWalletProviders>{children}</AppWalletProviders>
            </WatchlistProvider>
          </ClusterProvider>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  )
}

function AppWalletProviders({ children }: PropsWithChildren) {
  const { cluster } = useAppCluster()
  const walletCache = useMemo(() => walletAuthCacheRegistry.getCache(cluster.id), [cluster.id])

  return (
    <MobileWalletProvider cache={walletCache} cluster={cluster} identity={identity}>
      <View className="flex-1 bg-background">
        {children}
        <ShellUiThemeStatusBar />
      </View>
    </MobileWalletProvider>
  )
}
