import { Stack } from 'expo-router/stack'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderRight } from '@/features/shell/ui/shell-ui-header-right'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function MarketsLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()

  return (
    <Stack
      screenOptions={{
        gestureEnabled: true,
        ...navigationHeaderOptions,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerRight: () => <ShellUiHeaderRight />,
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="stats-chart-outline"
              tintColor={tintColor}
              title="Markets"
            />
          ),
          title: 'Markets',
        }}
      />
      <Stack.Screen
        name="[id]"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="information-circle-outline"
              tintColor={tintColor}
              title="Market Details"
            />
          ),
          title: 'Market Details',
        }}
      />
    </Stack>
  )
}
