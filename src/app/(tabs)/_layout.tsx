import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router/js-tabs'
import { Text, type ColorValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '@/features/shell/data-access/use-theme'

function renderTabLabel(label: string) {
  return function TabLabel({ color }: { color: ColorValue }) {
    return (
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={{
          color,
          fontSize: 9.5,
          fontWeight: '600',
          letterSpacing: -0.25,
          marginBottom: 2,
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    )
  }
}

export default function TabsLayout() {
  const { backgroundColor, colors } = useTheme()
  const insets = useSafeAreaInsets()
  const bottomInset = Math.max(insets.bottom, 6)

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor },
        tabBarActiveTintColor: colors.accent,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: colors.muted,
        tabBarItemStyle: {
          minWidth: 0,
          paddingHorizontal: 0,
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          elevation: 0,
          height: 58 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 6,
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <Ionicons color={color as string} name={focused ? 'home' : 'home-outline'} size={20} />
          ),
          tabBarLabel: renderTabLabel('Home'),
          title: 'Home',
        }}
      />
      <Tabs.Screen
        name="markets"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <Ionicons color={color as string} name={focused ? 'stats-chart' : 'stats-chart-outline'} size={20} />
          ),
          tabBarLabel: renderTabLabel('Markets'),
          title: 'Markets',
        }}
      />
      <Tabs.Screen
        name="scanner"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <Ionicons color={color as string} name={focused ? 'scan' : 'scan-outline'} size={20} />
          ),
          tabBarLabel: renderTabLabel('Scanner'),
          title: 'Scanner',
        }}
      />
      <Tabs.Screen
        name="watchlist"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <Ionicons color={color as string} name={focused ? 'eye' : 'eye-outline'} size={20} />
          ),
          tabBarLabel: renderTabLabel('Watchlist'),
          title: 'Watchlist',
        }}
      />
      <Tabs.Screen
        name="intelligence"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <Ionicons color={color as string} name={focused ? 'analytics' : 'analytics-outline'} size={20} />
          ),
          tabBarLabel: renderTabLabel('Intelligence'),
          title: 'Intelligence',
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <Ionicons color={color as string} name={focused ? 'wallet' : 'wallet-outline'} size={20} />
          ),
          tabBarLabel: renderTabLabel('Wallet'),
          title: 'Wallet',
        }}
      />
    </Tabs>
  )
}
