import { cn } from 'heroui-native/utils'
import { useState, type PropsWithChildren } from 'react'
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'

type ShellUiPageProps = PropsWithChildren<{
  centered?: boolean
  contentClassName?: string
  contentContainerClassName?: string
  keyboardAware?: boolean
  /** Enables pull-to-refresh; the spinner stays until the returned promise settles. */
  onRefresh?: () => Promise<unknown>
}>

export function ShellUiPage({
  centered,
  contentClassName,
  contentContainerClassName,
  children,
  keyboardAware = false,
  onRefresh,
}: ShellUiPageProps) {
  const { colors } = useTheme()
  const [isRefreshing, setIsRefreshing] = useState(false)

  async function handleRefresh() {
    if (!onRefresh) {
      return
    }
    setIsRefreshing(true)
    try {
      await onRefresh()
    } finally {
      setIsRefreshing(false)
    }
  }

  const scrollContent = (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ flexGrow: 1 }}
      contentContainerClassName={cn(
        'gap-4 px-4 pt-3 pb-8',
        {
          'flex-grow justify-center': centered,
        },
        contentContainerClassName,
      )}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            colors={[colors.accent]}
            onRefresh={() => void handleRefresh()}
            progressBackgroundColor={colors.surface}
            refreshing={isRefreshing}
            tintColor={colors.accent}
          />
        ) : undefined
      }
      showsVerticalScrollIndicator={false}
    >
      <View className={cn('gap-4', contentClassName)}>{children}</View>
    </ScrollView>
  )

  if (!keyboardAware) {
    return scrollContent
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-background"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      {scrollContent}
    </KeyboardAvoidingView>
  )
}
