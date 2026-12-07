import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SRC_ROOT, repoUrl } from '../support/setup.mjs'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const relative = specifier.slice(2)
      const candidates = [path.resolve(SRC_ROOT, `${relative}.ts`), path.resolve(SRC_ROOT, `${relative}.tsx`)]
      const found = candidates.find((candidate) => existsSync(candidate))
      if (found) {
        return nextResolve(pathToFileURL(found).href, context)
      }
    }
    return nextResolve(specifier, context)
  },
})

const { createThemeStore, parseStoredThemePreference, DEFAULT_THEME_PREFERENCE } = await import(
  repoUrl('src/features/shell/data-access/theme-store.ts')
)

function createMemorySyncCache(initial) {
  let value = initial
  return {
    clear() {
      value = undefined
    },
    get() {
      return value
    },
    set(next) {
      value = next
    },
  }
}

// 1. Parsing and corrupted storage resilience
{
  assert.equal(parseStoredThemePreference('dark'), 'dark')
  assert.equal(parseStoredThemePreference('light'), 'light')
  assert.equal(parseStoredThemePreference('system'), 'system')
  assert.equal(parseStoredThemePreference('  DARK '), 'dark')
  assert.equal(parseStoredThemePreference('neon-mode'), DEFAULT_THEME_PREFERENCE)
  assert.equal(parseStoredThemePreference(undefined), DEFAULT_THEME_PREFERENCE)
  assert.equal(parseStoredThemePreference(123), DEFAULT_THEME_PREFERENCE)
}

// 2. First boot without saved theme respects default Android 'system' theme without forced override
{
  const cache = createMemorySyncCache(undefined)
  const applied = []
  const store = createThemeStore({
    applyTheme: (theme) => applied.push(theme),
    cache,
  })

  assert.equal(store.hydrateTheme(), 'system')
  assert.deepEqual(applied, [])
  assert.equal(store.getSavedTheme(), 'system')
}

// 3. Selecting Light / Dark / System persists and restores across simulated restart
{
  const cache = createMemorySyncCache(undefined)

  const session1Applied = []
  const store1 = createThemeStore({
    applyTheme: (theme) => session1Applied.push(theme),
    cache,
  })

  store1.setTheme('light')
  assert.deepEqual(session1Applied, ['light'])
  assert.equal(cache.get(), 'light')

  // Simulate app restart -> new store hydrates 'light' synchronously
  const session2Applied = []
  const store2 = createThemeStore({
    applyTheme: (theme) => session2Applied.push(theme),
    cache,
  })
  assert.equal(store2.hydrateTheme(), 'light')
  assert.deepEqual(session2Applied, ['light'])

  // Switch to dark and restart again
  store2.setTheme('dark')
  const session3Applied = []
  const store3 = createThemeStore({
    applyTheme: (theme) => session3Applied.push(theme),
    cache,
  })
  assert.equal(store3.hydrateTheme(), 'dark')
  assert.deepEqual(session3Applied, ['dark'])

  // Switch back to system and restart -> restores 'system' cleanly
  store3.setTheme('system')
  const session4Applied = []
  const store4 = createThemeStore({
    applyTheme: (theme) => session4Applied.push(theme),
    cache,
  })
  assert.equal(store4.hydrateTheme(), 'system')
  assert.deepEqual(session4Applied, ['system'])
}

console.log('PASS Step 6 AUD-06 theme persistence, validation, system default, and restart hydration tests')
