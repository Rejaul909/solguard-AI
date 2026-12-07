import { Stack } from 'expo-router/stack'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderRight } from '@/features/shell/ui/shell-ui-header-right'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function WatchlistLayout() {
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
              icon="eye-outline"
              tintColor={tintColor}
              title="Watchlist"
            />
          ),
          title: 'Watchlist',
        }}
      />
      <Stack.Screen
        name="token/[address]"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="information-circle-outline"
              tintColor={tintColor}
              title="Token Details"
            />
          ),
          title: 'Token Details',
        }}
      />
    </Stack>
  )
}
