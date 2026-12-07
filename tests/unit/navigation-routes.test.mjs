import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { REPO_ROOT } from '../support/setup.mjs'

const ROOT = REPO_ROOT

assert.equal(existsSync(path.join(ROOT, 'src/app/tools')), false, 'src/app/tools must be removed')
assert.equal(existsSync(path.join(ROOT, 'src/features/tools')), false, 'src/features/tools must be removed')

const expectedRoutes = [
  'src/app/_layout.tsx',
  'src/app/(tabs)/_layout.tsx',
  'src/app/(tabs)/(home)/index.tsx',
  'src/app/(tabs)/(home)/risk-intelligence.tsx',
  'src/app/(tabs)/markets/index.tsx',
  'src/app/(tabs)/markets/[id].tsx',
  'src/app/(tabs)/scanner/index.tsx',
  'src/app/(tabs)/watchlist/index.tsx',
  'src/app/(tabs)/watchlist/token/[address].tsx',
  'src/app/(tabs)/intelligence/index.tsx',
  'src/app/(tabs)/wallet/index.tsx',
  'src/app/(tabs)/wallet/activity.tsx',
  'src/app/settings/_layout.tsx',
  'src/app/settings/index.tsx',
  'src/app/settings/cluster.tsx',
]

for (const rel of expectedRoutes) {
  assert.equal(existsSync(path.join(ROOT, rel)), true, `Expected route missing: ${rel}`)
}

function walk(dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walk(full))
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full)
    }
  }
  return results
}

for (const file of walk(path.join(ROOT, 'src'))) {
  const text = readFileSync(file, 'utf8')
  assert.equal(text.includes("'/tools'"), false, `Legacy /tools string remains in ${file}`)
  assert.equal(text.includes('@/features/tools'), false, `Legacy tools import remains in ${file}`)
  assert.equal(text.includes('name="tools"'), false, `Legacy tools Stack.Screen remains in ${file}`)
}

console.log('PASS Step 7 AUD-07 active routes intact and legacy /tools routes cleanly removed')
