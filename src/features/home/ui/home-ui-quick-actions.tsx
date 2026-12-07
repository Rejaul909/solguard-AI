import Ionicons from '@expo/vector-icons/Ionicons'
import { Link, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'

import type { IoniconName } from '@/features/core/ui/guard-ui'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'

function ActionTile({
  caption,
  href,
  icon,
  primary = false,
  title,
}: {
  caption: string
  href: Href
  icon: IoniconName
  primary?: boolean
  title: string
}) {
  const { colors } = useTheme()
  const fg = primary ? colors.accentForeground : colors.foreground

  return (
    <Link asChild href={href}>
      <Pressable
        accessibilityHint={caption}
        accessibilityLabel={title}
        accessibilityRole="button"
        className="flex-1 gap-3 rounded-2xl border p-3.5"
        style={({ pressed }) => ({
          backgroundColor: primary ? colors.accent : colors.surface,
          borderColor: primary ? colors.accent : colors.border,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <View
          className="h-8 w-8 items-center justify-center rounded-full"
          style={{ backgroundColor: primary ? 'rgba(255,255,255,0.18)' : colors.accentSoft }}
        >
          <Ionicons color={primary ? fg : colors.accent} name={icon} size={16} />
        </View>
        <View className="gap-0.5">
          <Text className="text-sm font-semibold" numberOfLines={1} style={{ color: fg }}>
            {title}
          </Text>
          <Text
            className="text-[11px]"
            numberOfLines={1}
            style={{ color: primary ? fg : colors.muted, opacity: primary ? 0.8 : 1 }}
          >
            {caption}
          </Text>
        </View>
      </Pressable>
    </Link>
  )
}

/** The three things people open SolGuard for, one tap each. */
export function HomeUiQuickActions() {
  const { tokens } = useWatchlist()
  const count = tokens.length

  return (
    <View className="flex-row gap-2.5">
      <ActionTile caption="Check a mint" href="/scanner" icon="scan" primary title="Scan" />
      <ActionTile caption="Full risk report" href="/intelligence" icon="shield-checkmark-outline" title="Risk" />
      <ActionTile
        caption={count === 0 ? 'Nothing saved' : `${count} token${count === 1 ? '' : 's'}`}
        href="/watchlist"
        icon="star-outline"
        title="Watchlist"
      />
    </View>
  )
}
