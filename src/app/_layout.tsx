import '../global.css'

import { Stack } from 'expo-router/stack'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { useTheme } from '@/features/shell/data-access/use-theme'

export default function Layout() {
  return (
    <AppProviders>
      <RootStack />
    </AppProviders>
  )
}

function RootStack() {
  const { backgroundColor } = useTheme()

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor },
        headerShown: false,
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="settings" />
    </Stack>
  )
}
