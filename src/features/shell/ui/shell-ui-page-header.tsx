import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, ReactNode } from 'react'
import { Text, View } from 'react-native'

export function ShellUiPageHeader({
  description = null,
  icon = null,
  title,
}: {
  description?: ReactNode | string
  icon?: ReactNode
  title: string
}) {
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-2.5">
        {icon}
        <Text className="flex-1 text-2xl font-bold tracking-tight text-foreground">{title}</Text>
      </View>
      {typeof description === 'string' ? (
        <Text className="text-sm leading-relaxed text-muted">{description}</Text>
      ) : (
        description
      )}
    </View>
  )
}

export function ShellUiHeaderTitle({
  foregroundColor,
  icon,
  logo,
  tintColor,
  title,
}: {
  foregroundColor: string
  icon?: ComponentProps<typeof Ionicons>['name']
  logo?: ReactNode
  tintColor: string
  title: string
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
      {logo ?? (icon ? <Ionicons color={tintColor} name={icon} size={20} /> : null)}
      <Text style={{ color: foregroundColor, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 }}>{title}</Text>
    </View>
  )
}
