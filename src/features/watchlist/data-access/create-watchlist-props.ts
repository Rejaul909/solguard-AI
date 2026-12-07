import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'
import { appStorage } from '@/features/core/data-access/app-storage'
import { createWatchlistStore, type WatchlistStore } from '@/features/watchlist/data-access/watchlist-store'

export const APP_WATCHLIST_STORAGE_KEY = 'sol-guard-ai:watchlist'

export interface WatchlistProviderConfig {
  store: WatchlistStore
}

export function createWatchlistProps(): WatchlistProviderConfig {
  const store = createWatchlistStore({
    cache: createMmkvCache({ storage: appStorage, storageKey: APP_WATCHLIST_STORAGE_KEY }),
  })
  return { store }
}
