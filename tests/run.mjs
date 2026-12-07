// Runs SolGuard AI regression suites, each in its own Node process.
//   node tests/run.mjs          offline unit suites (tests/unit), deterministic, no network
//   node tests/run.mjs --live   live suites (tests/live): real Solana RPC, CoinGecko proxy and the
//                               deployed Vercel proxy; they can fail on rate limits or upstream outages
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const testsRoot = path.dirname(fileURLToPath(import.meta.url))
const live = process.argv.includes('--live')
const dir = path.join(testsRoot, live ? 'live' : 'unit')
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()

// Exit code a suite uses to report that it was skipped (for example a missing local service).
const SKIPPED = 77
// Pause between live suites so public CoinGecko / RPC rate limits from one do not fail the next.
const LIVE_COOLDOWN_MS = 15_000

const failed = []
const skipped = []
for (const [index, name] of files.entries()) {
  if (live && index > 0) {
    await new Promise((resolve) => setTimeout(resolve, LIVE_COOLDOWN_MS))
  }
  const started = Date.now()
  const result = spawnSync(
    process.execPath,
    ['--experimental-transform-types', '--no-warnings', path.join(dir, name)],
    { encoding: 'utf8', timeout: live ? 300_000 : 120_000 },
  )
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  if (result.status === 0) {
    console.log(`ok    ${name} (${seconds}s)`)
  } else if (result.status === SKIPPED) {
    skipped.push(name)
    console.log(`skip  ${name}: ${(result.stdout ?? '').trim().split('\n').at(-1)}`)
  } else {
    failed.push(name)
    console.log(`FAIL  ${name} (${seconds}s)`)
    process.stdout.write(`${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? String(result.error) : ''}\n`)
  }
}

const passed = files.length - failed.length - skipped.length
const skippedNote = skipped.length ? `, ${skipped.length} skipped` : ''
console.log(`\n${passed}/${files.length} ${live ? 'live' : 'unit'} suites passed${skippedNote}`)
process.exitCode = failed.length ? 1 : 0
