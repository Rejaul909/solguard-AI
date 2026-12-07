// Android release config plugin: signing/guard injected into a stock Expo app/build.gradle, idempotently,
// and the versioned backup rules still exclude the AsyncStorage databases that hold MWA auth tokens.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

import { repoPath } from '../support/setup.mjs'

const require = createRequire(import.meta.url)
const plugin = require(repoPath('plugins/with-solguard-android-release.js'))
const { applyReleaseSigning, GRADLE_PROPERTIES } = plugin

// Minimal stock Expo SDK app/build.gradle shape (the parts the plugin anchors on).
const STOCK = `apply plugin: "com.android.application"

def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()

android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}

dependencies {
}
`

const out = applyReleaseSigning(STOCK)

assert.ok(out.includes('def releaseStoreFilePath = resolveSigningValue("SOLGUARD_KEYSTORE_FILE", "storeFile")'))
assert.ok(out.indexOf('def releaseStoreFilePath') > out.indexOf('def projectRoot'), 'signing values after projectRoot')
assert.match(out, /signingConfigs \{\n\s*debug \{[\s\S]*?\}\n {8}release \{\n\s*if \(releaseStoreFilePath\)/)
assert.match(out, /release \{\n\s*signingConfig signingConfigs\.release\n\s*minifyEnabled/)
assert.doesNotMatch(
  out,
  /release \{[^}]*signingConfig signingConfigs\.debug/,
  'release no longer signed with debug key',
)
assert.ok(out.trimEnd().endsWith('}'), 'guard appended')
assert.match(out, /gradle\.taskGraph\.whenReady[\s\S]*Missing or unreadable release keystore file/)
assert.equal(applyReleaseSigning(out), out, 'idempotent')

// No secrets in the plugin: passwords only come from env vars / untracked keystore.properties
const source = readFileSync(repoPath('plugins/with-solguard-android-release.js'), 'utf8')
assert.doesNotMatch(source, /storePassword\s+['"]/)
assert.doesNotMatch(source, /\w\.jks/, 'no keystore file path (the *.jks gitignore pattern is fine)')
assert.doesNotMatch(source, /[A-Za-z]:\\\\/, 'no absolute Windows paths')

// Unknown build.gradle layouts fail loudly instead of producing an unsigned release
assert.throws(() => applyReleaseSigning('android {}\n'), /could not find/)

assert.equal(GRADLE_PROPERTIES.reactNativeArchitectures, 'arm64-v8a')

// Backup rules: AsyncStorage (MWA tokens) excluded from full backup, cloud backup and device transfer
const backup = readFileSync(repoPath('plugins/android-res/xml/backup_rules.xml'), 'utf8')
const extraction = readFileSync(repoPath('plugins/android-res/xml/data_extraction_rules.xml'), 'utf8')
for (const db of ['RKStorage', 'AsyncStorage']) {
  assert.ok(backup.includes(`path="${db}"`), `full backup excludes ${db}`)
  assert.match(extraction, new RegExp(`<cloud-backup>[\\s\\S]*path="${db}"[\\s\\S]*</cloud-backup>`))
  assert.match(extraction, new RegExp(`<device-transfer>[\\s\\S]*path="${db}"[\\s\\S]*</device-transfer>`))
}

// Keystore example template holds placeholders only
const keystoreExample = readFileSync(repoPath('plugins/android-res/keystore.properties.example'), 'utf8')
assert.doesNotMatch(keystoreExample, /^\s*(storePassword|keyPassword)\s*=\s*\S/m, 'no real passwords in the example')

// app.json wires the plugin, keeps backup on (rules above apply) and blocks unused storage permissions
const app = JSON.parse(readFileSync(repoPath('app.json'), 'utf8')).expo
assert.ok(app.plugins.includes('./plugins/with-solguard-android-release'))
assert.equal(app.primaryColor, '#0EA5E9', 'Android colorPrimary survives prebuild --clean')
assert.equal(app.android.allowBackup, true)
for (const permission of ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'SYSTEM_ALERT_WINDOW']) {
  assert.ok(app.android.blockedPermissions.includes(`android.permission.${permission}`))
}

console.log('android-release-plugin: PASS')
