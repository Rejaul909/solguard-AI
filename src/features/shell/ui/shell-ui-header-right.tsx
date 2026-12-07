import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Pressable, View } from 'react-native'

import { ClusterUiSelect } from '@/features/cluster/ui/cluster-ui-select'
import { useTheme } from '@/features/shell/data-access/use-theme'

/** Shared upper-right application header controls: compact cluster selector + Settings gear button. */
export function ShellUiHeaderRight() {
  const { colors } = useTheme()

  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
      <ClusterUiSelect contentWidth={250} triggerClassName="min-w-24 rounded-full px-2.5 py-1" />
      <Link asChild href="/settings">
        <Pressable
          accessibilityLabel="Settings"
          accessibilityRole="button"
          style={({ pressed }) => ({
            alignItems: 'center',
            backgroundColor: colors.surfaceSecondary,
            borderColor: colors.border,
            borderRadius: 999,
            borderWidth: 1,
            height: 36,
            justifyContent: 'center',
            opacity: pressed ? 0.75 : 1,
            width: 36,
          })}
        >
          <Ionicons color={colors.foreground} name="settings-outline" size={18} />
        </Pressable>
      </Link>
    </View>
  )
}
