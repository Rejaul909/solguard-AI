import Ionicons from '@expo/vector-icons/Ionicons'
import type { SolanaClusterId } from '@wallet-ui/react-native-kit'
import { Chip } from 'heroui-native/chip'
import { cn } from 'heroui-native/utils'
import { Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useTheme } from '@/features/shell/data-access/use-theme'

export function AppClusterSwitcher({
  onSelectCluster,
  selectedClusterId,
}: {
  onSelectCluster?: (clusterId: SolanaClusterId) => void
  selectedClusterId?: SolanaClusterId
}) {
  const { cluster: activeCluster, clusters, setCluster } = useAppCluster()
  const { colors } = useTheme()
  const selectedId = selectedClusterId ?? activeCluster.id

  return (
    <View className="gap-2.5">
      {clusters.map((cluster) => {
        const isActive = activeCluster.id === cluster.id
        const isSelected = selectedId === cluster.id

        return (
          <Pressable
            accessibilityRole="button"
            className={cn(
              'w-full flex-row items-center justify-between gap-3 rounded-2xl border px-4 py-3',
              isSelected ? 'border-accent bg-surface-secondary' : 'border-border bg-surface',
            )}
            key={cluster.id}
            onPress={() => {
              onSelectCluster?.(cluster.id)

              if (cluster.isEnabled) {
                setCluster(cluster.id)
              }
            }}
          >
            <View className="flex-1 gap-0.5">
              <View className="flex-row items-center gap-2">
                <Text className={cn('text-base font-semibold', isSelected ? 'text-accent' : 'text-foreground')}>
                  {cluster.label}
                </Text>
                {isActive ? <Ionicons color={colors.success} name="checkmark-circle" size={16} /> : null}
              </View>
              <Text className="font-mono text-xs text-muted" numberOfLines={1}>
                {cluster.url || 'No RPC URL configured.'}
              </Text>
            </View>
            <ClusterStatusChip isActive={isActive} isEnabled={cluster.isEnabled} />
          </Pressable>
        )
      })}
    </View>
  )
}

function ClusterStatusChip({ isActive, isEnabled }: { isActive: boolean; isEnabled: boolean }) {
  if (isActive) {
    return (
      <Chip color="success" size="sm" variant="soft">
        Active
      </Chip>
    )
  }

  if (isEnabled) {
    return (
      <Chip color="default" size="sm" variant="soft">
        Ready
      </Chip>
    )
  }

  return (
    <Chip color="warning" size="sm" variant="soft">
      Disabled
    </Chip>
  )
}
