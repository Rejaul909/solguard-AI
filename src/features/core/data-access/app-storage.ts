import { createMMKV } from 'react-native-mmkv'

export const APP_STORAGE_ID = 'sol-guard-ai'

/** Shared MMKV persistence instance for non-sensitive application state (clusters, watchlist). */
export const appStorage = createMMKV({ id: APP_STORAGE_ID })
