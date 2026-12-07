// Expo config plugin: reproduces SolGuard AI's Android release hardening on every `expo prebuild`,
// including `--clean`, so the gitignored /android folder can be regenerated without losing it.
//
// It applies:
// - Release signing read from env vars or untracked android/keystore.properties, never from this repo,
//   and a guard that fails release packaging when the keystore or credentials are missing.
// - Backup rules that exclude AsyncStorage (MWA session auth tokens) from cloud backup and device transfer.
// - Gradle properties this machine's release build relies on.
//
// Secrets never live here: the plugin only writes Gradle code that reads them at build time.
const fs = require('node:fs')
const path = require('node:path')

const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
} = require('expo/config-plugins')

const MARKER = '// @solguard-release-signing'

const SIGNING_VALUES = `${MARKER}
def keystoreProperties = new Properties()
def keystorePropertiesFile = rootProject.file("keystore.properties")
if (keystorePropertiesFile.exists()) {
    keystorePropertiesFile.withInputStream { stream ->
        keystoreProperties.load(stream)
    }
}

def resolveSigningValue = { String envName, String propName ->
    def envValue = System.getenv(envName)
    if (envValue != null && !envValue.trim().isEmpty()) {
        return envValue.trim()
    }
    def propValue = keystoreProperties.getProperty(propName)
    if (propValue != null && !propValue.trim().isEmpty()) {
        return propValue.trim()
    }
    return null
}

def releaseStoreFilePath = resolveSigningValue("SOLGUARD_KEYSTORE_FILE", "storeFile")
def releaseKeyAlias = resolveSigningValue("SOLGUARD_KEYSTORE_ALIAS", "keyAlias")
def releaseStorePassword = resolveSigningValue("SOLGUARD_KEYSTORE_PASSWORD", "storePassword")
def releaseKeyPassword = resolveSigningValue("SOLGUARD_KEY_PASSWORD", "keyPassword") ?: releaseStorePassword
`

const RELEASE_SIGNING_CONFIG = `        release {
            if (releaseStoreFilePath) {
                storeFile file(releaseStoreFilePath)
            }
            if (releaseKeyAlias) {
                keyAlias releaseKeyAlias
            }
            if (releaseStorePassword) {
                storePassword releaseStorePassword
            }
            if (releaseKeyPassword) {
                keyPassword releaseKeyPassword
            }
        }
`

const RELEASE_GUARD = `
gradle.taskGraph.whenReady { taskGraph ->
    def releasePackagingTasks = [':app:assembleRelease', ':app:bundleRelease', ':app:packageRelease']
    if (releasePackagingTasks.any { taskGraph.hasTask(it) }) {
        if (!releaseStoreFilePath || !file(releaseStoreFilePath).exists()) {
            throw new org.gradle.api.GradleException("Missing or unreadable release keystore file. Configure SOLGUARD_KEYSTORE_FILE or android/keystore.properties (storeFile).")
        }
        if (!releaseKeyAlias || !releaseStorePassword || !releaseKeyPassword) {
            throw new org.gradle.api.GradleException("Missing release signing credentials. Set SOLGUARD_KEYSTORE_PASSWORD / SOLGUARD_KEY_PASSWORD (and SOLGUARD_KEYSTORE_ALIAS) via environment variables or untracked android/keystore.properties.")
        }
    }
}
`

const SIGNING_GITIGNORE = `
# Release signing secrets and keystores
keystore.properties
*.jks
*.keystore
`

const GRADLE_PROPERTIES = {
  'android.cmakeVersion': '3.31.6',
  'org.gradle.daemon': 'false',
  'org.gradle.parallel': 'false',
  'org.gradle.workers.max': '2',
  reactNativeArchitectures: 'arm64-v8a',
}

function replaceOnce(contents, pattern, replacement, what) {
  if (!pattern.test(contents)) {
    throw new Error(`with-solguard-android-release: could not find ${what} in android/app/build.gradle`)
  }
  return contents.replace(pattern, replacement)
}

/** Add release signing to an Expo-generated app/build.gradle. Idempotent. */
function applyReleaseSigning(contents) {
  if (contents.includes(MARKER)) {
    return contents
  }
  let next = replaceOnce(
    contents,
    /(def projectRoot = [^\n]*\n)/,
    `$1\n${SIGNING_VALUES}`,
    'the projectRoot definition',
  )
  next = replaceOnce(
    next,
    /(signingConfigs \{\n\s*debug \{[\s\S]*?\n {8}\}\n)/,
    `$1${RELEASE_SIGNING_CONFIG}`,
    'the debug signing config',
  )
  next = replaceOnce(
    next,
    /(buildTypes \{[\s\S]*?release \{\n)(?:\s*\/\/[^\n]*\n)*(\s*)signingConfig signingConfigs\.debug/,
    '$1$2signingConfig signingConfigs.release',
    'the release build type signing config',
  )
  return `${next.trimEnd()}\n${RELEASE_GUARD}`
}

function setGradleProperty(properties, key, value) {
  const existing = properties.find((item) => item.type === 'property' && item.key === key)
  if (existing) {
    existing.value = value
  } else {
    properties.push({ key, type: 'property', value })
  }
}

function withSolguardAndroidRelease(config) {
  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('with-solguard-android-release: expected a Groovy app/build.gradle')
    }
    mod.modResults.contents = applyReleaseSigning(mod.modResults.contents)
    return mod
  })

  config = withGradleProperties(config, (mod) => {
    for (const [key, value] of Object.entries(GRADLE_PROPERTIES)) {
      setGradleProperty(mod.modResults, key, value)
    }
    return mod
  })

  config = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults)
    application.$['android:fullBackupContent'] = '@xml/backup_rules'
    application.$['android:dataExtractionRules'] = '@xml/data_extraction_rules'
    return mod
  })

  config = withDangerousMod(config, [
    'android',
    (mod) => {
      const source = path.join(mod.modRequest.projectRoot, 'plugins', 'android-res', 'xml')
      const target = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml')
      fs.mkdirSync(target, { recursive: true })
      for (const file of ['backup_rules.xml', 'data_extraction_rules.xml']) {
        fs.copyFileSync(path.join(source, file), path.join(target, file))
      }
      // Placeholder-only signing template next to the untracked android/keystore.properties
      fs.copyFileSync(
        path.join(mod.modRequest.projectRoot, 'plugins', 'android-res', 'keystore.properties.example'),
        path.join(mod.modRequest.platformProjectRoot, 'keystore.properties.example'),
      )
      const gitignorePath = path.join(mod.modRequest.platformProjectRoot, '.gitignore')
      const gitignore = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : ''
      if (!gitignore.includes('keystore.properties')) {
        fs.writeFileSync(gitignorePath, `${gitignore.trimEnd()}\n${SIGNING_GITIGNORE}`)
      }
      return mod
    },
  ])

  return config
}

module.exports = withSolguardAndroidRelease
module.exports.applyReleaseSigning = applyReleaseSigning
module.exports.GRADLE_PROPERTIES = GRADLE_PROPERTIES
