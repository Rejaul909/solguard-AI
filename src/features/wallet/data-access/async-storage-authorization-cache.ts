import AsyncStorage from '@react-native-async-storage/async-storage'
import { address } from '@solana/kit'
import type { WalletAuthorization, WalletAuthorizationCache } from '@wallet-ui/react-native-kit'

function cacheReviver(key: string, value: unknown): unknown {
  if (key === 'address' && typeof value === 'string') {
    return address(value)
  }

  return value
}

/**
 * Persists WalletAuthorization in AsyncStorage using the same JSON revival contract
 * as @wallet-ui/react-native-kit's internal AsyncStorageCache.
 */
export function createAsyncStorageAuthorizationCache(storageKey: string): WalletAuthorizationCache {
  return {
    async clear() {
      await AsyncStorage.removeItem(storageKey)
    },
    async get() {
      const cached = await AsyncStorage.getItem(storageKey)
      if (!cached) {
        return undefined
      }

      try {
        return JSON.parse(cached, cacheReviver) as WalletAuthorization
      } catch (error) {
        console.warn(`Failed to parse cached wallet authorization for key ${storageKey}:`, error)
        return undefined
      }
    },
    async set(value) {
      await AsyncStorage.setItem(storageKey, JSON.stringify(value))
    },
  }
}
