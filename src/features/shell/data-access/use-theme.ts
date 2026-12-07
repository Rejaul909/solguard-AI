import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { Uniwind, useUniwind } from 'uniwind'

import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'
import { appStorage } from '@/features/core/data-access/app-storage'
import { APP_THEME_STORAGE_KEY, createThemeStore, type ThemePreference } from '@/features/shell/data-access/theme-store'

export type Theme = ThemePreference
export type ThemeOption = { label: string; name: Theme }

export interface ThemePalette {
  accent: string
  accentForeground: string
  accentSoft: string
  background: string
  border: string
  danger: string
  dangerSoft: string
  foreground: string
  muted: string
  neutral: string
  neutralSoft: string
  success: string
  successSoft: string
  surface: string
  surfaceSecondary: string
  warning: string
  warningSoft: string
}

const DARK_PALETTE: ThemePalette = {
  accent: '#0EA5E9',
  accentForeground: '#04131F',
  accentSoft: 'rgba(14, 165, 233, 0.14)',
  background: '#060A13',
  border: '#1E293B',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.14)',
  foreground: '#F8FAFC',
  muted: '#94A3B8',
  neutral: '#64748B',
  neutralSoft: 'rgba(100, 116, 139, 0.16)',
  success: '#10B981',
  successSoft: 'rgba(16, 185, 129, 0.14)',
  surface: '#0D1424',
  surfaceSecondary: '#131C31',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
}

const LIGHT_PALETTE: ThemePalette = {
  accent: '#0284C7',
  accentForeground: '#FFFFFF',
  accentSoft: 'rgba(2, 132, 199, 0.10)',
  background: '#F3F6FB',
  border: '#DCE4F0',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  foreground: '#0F172A',
  muted: '#475569',
  neutral: '#64748B',
  neutralSoft: 'rgba(100, 116, 139, 0.12)',
  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.10)',
  surface: '#FFFFFF',
  surfaceSecondary: '#F8FAFC',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.10)',
}

const themes: ThemeOption[] = [
  { label: 'Dark', name: 'dark' },
  { label: 'Light', name: 'light' },
  { label: 'System', name: 'system' },
]

export interface UseThemeResult {
  activeTheme: Theme
  backgroundColor: string
  colors: ThemePalette
  foregroundColor: string
  iconColor: { default: string; selected: string }
  indicatorColor: string
  isDark: boolean
  isLight: boolean
  mutedColor: string
  navigationHeaderOptions: {
    headerShadowVisible: false
    headerStyle: { backgroundColor: string }
    headerTitleAlign: 'left'
    headerTintColor: string
    headerTitleStyle: { color: string }
  }
  theme: 'dark' | 'light'
  themes: ThemeOption[]
  tintColor: string
}

const appThemeStore = createThemeStore({
  applyTheme: (nextTheme) => Uniwind.setTheme(nextTheme),
  cache: createMmkvCache({ storage: appStorage, storageKey: APP_THEME_STORAGE_KEY }),
})

export function hydrateStoredTheme(): Theme {
  return appThemeStore.hydrateTheme()
}

export function setTheme(theme: Theme) {
  appThemeStore.setTheme(theme)
}

export function useTheme(): UseThemeResult {
  const { hasAdaptiveThemes, theme } = useUniwind()
  const isDark = theme === 'dark'
  const isLight = theme === 'light'
  const colors = isLight ? LIGHT_PALETTE : DARK_PALETTE

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined)
  }, [colors.background])

  return {
    activeTheme: hasAdaptiveThemes ? 'system' : theme,
    backgroundColor: colors.background,
    colors,
    foregroundColor: colors.foreground,
    iconColor: { default: colors.muted, selected: colors.accent },
    indicatorColor: colors.accentSoft,
    isDark,
    isLight,
    mutedColor: colors.muted,
    navigationHeaderOptions: {
      headerShadowVisible: false,
      headerStyle: { backgroundColor: colors.background },
      headerTitleAlign: 'left',
      headerTintColor: colors.accent,
      headerTitleStyle: { color: colors.foreground },
    },
    theme,
    themes,
    tintColor: colors.accent,
  }
}
