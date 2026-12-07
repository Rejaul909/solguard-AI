import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { REPO_ROOT, SRC_ROOT, repoUrl } from '../support/setup.mjs'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const relative = specifier.slice(2)
      const target = pathToFileURL(path.resolve(SRC_ROOT, `${relative}.ts`)).href
      return nextResolve(target, context)
    }
    return nextResolve(specifier, context)
  },
})

const { formatPercentChange, formatUsdPrice, formatCompactUsd } = await import(
  repoUrl('src/features/core/util/format-usd.ts')
)

function readText(relPath) {
  return readFileSync(path.resolve(REPO_ROOT, relPath), 'utf8')
}

async function main() {
  // 1. Negative zero percentage normalization
  assert.deepEqual(formatPercentChange(-0.00091), { isPositive: true, label: '+0.00%' })
  assert.deepEqual(formatPercentChange(-0.0049, ' (24h)'), { isPositive: true, label: '+0.00% (24h)' })
  assert.deepEqual(formatPercentChange(-0.006), { isPositive: false, label: '-0.01%' })
  assert.deepEqual(formatPercentChange(3.581, ' (24h)'), { isPositive: true, label: '+3.58% (24h)' })
  assert.equal(formatUsdPrice(59.11), '$59.11')
  assert.equal(formatCompactUsd(35_110_000_000), '$35.11B')

  // 2. Android release & branding config checks
  const appJson = JSON.parse(readText('app.json'))
  assert.equal(appJson.expo.name, 'SolGuard AI')
  assert.equal(appJson.expo.version, '1.0.0')
  assert.equal(appJson.expo.android.package, 'com.anonymous.sol_guard_ai')
  assert.equal(appJson.expo.android.adaptiveIcon.backgroundColor, '#051129')

  const pkgJson = JSON.parse(readText('package.json'))
  assert.equal(pkgJson.version, '1.0.0')
  assert.equal(pkgJson.displayName, 'SolGuard AI')

  // Generated native project (gitignored; present after `expo prebuild`)
  if (existsSync(path.resolve(REPO_ROOT, 'android'))) {
    assert.match(readText('android/app/src/main/res/values/strings.xml'), />SolGuard AI</)
    assert.match(readText('android/app/src/main/res/values/colors.xml'), /#060A13/)
    assert.match(readText('android/app/src/main/res/values/colors.xml'), /#051129/)
    assert.match(readText('android/app/build.gradle'), /versionName "1\.0\.0"/)
    assert.match(readText('android/app/build.gradle'), /applicationId ['"]com\.anonymous\.sol_guard_ai['"]/)
  }

  // 3. Brand asset files presence
  for (const rel of [
    'assets/images/solguard-logo.png',
    'assets/images/icon.png',
    'assets/images/android-icon-foreground.png',
    'assets/images/android-icon-background.png',
    'assets/images/android-icon-monochrome.png',
    'assets/images/splash-icon.png',
    'assets/images/favicon.png',
  ]) {
    assert.equal(existsSync(path.resolve(REPO_ROOT, rel)), true, `Missing asset: ${rel}`)
  }

  if (existsSync(path.resolve(REPO_ROOT, 'android'))) {
    for (const rel of [
      'mipmap-xxxhdpi/ic_launcher.webp',
      'mipmap-xxxhdpi/ic_launcher_foreground.webp',
      'mipmap-xxxhdpi/ic_launcher_background.webp',
      'mipmap-xxxhdpi/ic_launcher_monochrome.webp',
      'drawable-xxxhdpi/splashscreen_logo.png',
    ]) {
      assert.equal(
        existsSync(path.resolve(REPO_ROOT, 'android/app/src/main/res', rel)),
        true,
        `Missing generated asset: ${rel}`,
      )
    }
  }

  // 4. Branding & tab-sync wiring assertions
  // Home brand mark lives in the stack header since the Home redesign
  assert.doesNotMatch(readText('src/features/home/home-feature-entry.tsx'), /SolGuardLogo/)
  assert.match(readText('src/app/(tabs)/(home)/_layout.tsx'), /<SolGuardLogo size=\{24\}/)
  assert.match(readText('src/features/settings/settings-feature-entry.tsx'), /<SolGuardLogo size=\{40\}/)
  assert.match(readText('src/features/scanner/scanner-feature-entry.tsx'), /prevInitialAddress/)
  assert.match(readText('src/features/risk-intelligence/risk-feature-entry.tsx'), /prevInitialAddress/)
  assert.match(readText('src/features/markets/ui/markets-ui-token-row.tsx'), /min-w-0 flex-1/)
  assert.match(readText('src/features/risk-intelligence/ui/risk-ui-findings-list.tsx'), /selectable/)

  console.log('PASS Phase 8 branding assets, Android release config, formatting, and UI polish checks')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
