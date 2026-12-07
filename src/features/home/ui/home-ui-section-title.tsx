import { Link, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'

/** Plain section heading for Home, with an optional text link on the right. */
export function HomeUiSectionTitle({ href, linkLabel, title }: { href?: Href; linkLabel?: string; title: string }) {
  return (
    <View className="flex-row items-end justify-between px-1 pt-2">
      <Text accessibilityRole="header" className="text-lg font-semibold tracking-tight text-foreground">
        {title}
      </Text>
      {href && linkLabel ? (
        <Link asChild href={href}>
          <Pressable accessibilityRole="link" hitSlop={8}>
            <Text className="text-sm font-medium text-accent">{linkLabel}</Text>
          </Pressable>
        </Link>
      ) : null}
    </View>
  )
}
