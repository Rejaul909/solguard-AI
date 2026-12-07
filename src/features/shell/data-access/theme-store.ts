import type { SyncCache } from '@/features/cluster/data-access/sync-cache'

export type ThemePreference = 'dark' | 'light' | 'system'

export const APP_THEME_STORAGE_KEY = 'sol-guard-ai:theme'
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system'

const VALID_THEMES = new Set<ThemePreference>(['dark', 'light', 'system'])

export function parseStoredThemePreference(value: unknown): ThemePreference {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase() as ThemePreference
    if (VALID_THEMES.has(normalized)) {
      return normalized
    }
  }

  return DEFAULT_THEME_PREFERENCE
}

export interface ThemeStoreContext {
  applyTheme: (theme: ThemePreference) => void
  cache: SyncCache<unknown>
}

export interface ThemeStore {
  getSavedTheme: () => ThemePreference
  hydrateTheme: () => ThemePreference
  setTheme: (theme: ThemePreference) => void
}

/**
 * Persistent non-sensitive UI theme store backed by synchronous cache (MMKV).
 * Hydrates before first UI render to avoid Dark/Light flicker while preserving
 * Android system theme tracking when 'system' is selected.
 */
export function createThemeStore({ applyTheme, cache }: ThemeStoreContext): ThemeStore {
  function getSavedTheme(): ThemePreference {
    return parseStoredThemePreference(cache.get())
  }

  function hydrateTheme(): ThemePreference {
    const stored = cache.get()
    if (stored === undefined) {
      return DEFAULT_THEME_PREFERENCE
    }

    const theme = parseStoredThemePreference(stored)
    applyTheme(theme)
    return theme
  }

  function setTheme(theme: ThemePreference) {
    const validTheme = parseStoredThemePreference(theme)
    cache.set(validTheme)
    applyTheme(validTheme)
  }

  return {
    getSavedTheme,
    hydrateTheme,
    setTheme,
  }
}
