import { Stack } from 'expo-router/stack'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderRight } from '@/features/shell/ui/shell-ui-header-right'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function IntelligenceLayout() {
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
              icon="analytics-outline"
              tintColor={tintColor}
              title="Risk Intelligence"
            />
          ),
          title: 'Risk Intelligence',
        }}
      />
    </Stack>
  )
}
