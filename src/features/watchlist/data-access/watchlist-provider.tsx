import { useStore } from '@nanostores/react'
import { createContext, useCallback, useContext, useMemo, type PropsWithChildren } from 'react'

import type {
  WatchlistAddResult,
  WatchlistStore,
  WatchlistToken,
  WatchlistTokenInput,
} from '@/features/watchlist/data-access/watchlist-store'

export interface WatchlistContextValue {
  addToken(input: WatchlistTokenInput): WatchlistAddResult
  isWatched(mintAddress: string): boolean
  removeToken(mintAddress: string): boolean
  tokens: WatchlistToken[]
}

export interface WatchlistProviderProps {
  store: WatchlistStore
}

const WatchlistContext = createContext<WatchlistContextValue | undefined>(undefined)

export function WatchlistProvider({ children, store }: PropsWithChildren<WatchlistProviderProps>) {
  const tokens = useStore(store.$tokens)

  const isWatched = useCallback(
    (mintAddress: string) => {
      const trimmed = mintAddress.trim()
      return tokens.some((item) => item.mintAddress === trimmed)
    },
    [tokens],
  )

  const value = useMemo<WatchlistContextValue>(
    () => ({
      addToken: store.addToken,
      isWatched,
      removeToken: store.removeToken,
      tokens,
    }),
    [isWatched, store.addToken, store.removeToken, tokens],
  )

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>
}

export function useWatchlist() {
  const context = useContext(WatchlistContext)
  if (!context) {
    throw new Error('useWatchlist must be used within WatchlistProvider')
  }
  return context
}
