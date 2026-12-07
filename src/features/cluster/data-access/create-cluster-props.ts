import { createClusterStore, type ClusterStore } from '@/features/cluster/data-access/cluster-store'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'
import { APP_STORAGE_ID, appStorage } from '@/features/core/data-access/app-storage'

export const APP_CLUSTER_STORAGE_KEY = 'wallet-ui:cluster'
export { APP_STORAGE_ID }

export interface ClusterProviderConfig {
  store: ClusterStore
}

export function createClusterProps(): ClusterProviderConfig {
  const store = createClusterStore({
    cache: createMmkvCache({ storage: appStorage, storageKey: APP_CLUSTER_STORAGE_KEY }),
  })
  return { store }
}
