import { cn } from 'heroui-native/utils'
import { useState } from 'react'
import { Image, Text, View } from 'react-native'

type TokenLogoSize = 'sm' | 'md' | 'lg'

const SIZE_CLASSES: Record<TokenLogoSize, { container: string; text: string }> = {
  lg: { container: 'h-14 w-14', text: 'text-base' },
  md: { container: 'h-11 w-11', text: 'text-sm' },
  sm: { container: 'h-9 w-9', text: 'text-xs' },
}

/** Shared circular token logo with crisp monogram fallback when image URL is missing or fails to load. */
export function TokenLogo({
  logoUrl,
  size = 'md',
  symbol,
}: {
  logoUrl: string | null
  size?: TokenLogoSize
  symbol: string
}) {
  const [hasError, setHasError] = useState(false)
  const dims = SIZE_CLASSES[size]
  const initials =
    symbol
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || 'TK'

  if (!logoUrl || hasError) {
    return (
      <View
        className={cn(
          'items-center justify-center rounded-full border border-border bg-surface-secondary',
          dims.container,
        )}
      >
        <Text className={cn('font-bold tracking-wider text-accent', dims.text)}>{initials}</Text>
      </View>
    )
  }

  return (
    <Image
      accessibilityLabel={`${symbol} logo`}
      className={cn('rounded-full border border-border bg-surface-secondary', dims.container)}
      onError={() => setHasError(true)}
      source={{ uri: logoUrl }}
    />
  )
}
