// Home hero helpers: quote timestamp line, 24h range position, absolute 24h change.
import assert from 'node:assert/strict'

import { repoUrl } from '../support/setup.mjs'

const { absoluteChangeUsd, dayRangePosition, formatQuoteTimestamp } = await import(
  repoUrl('src/features/core/util/market-format.ts')
)

// dayRangePosition
assert.equal(dayRangePosition(55, 50, 60), 0.5)
assert.equal(dayRangePosition(50, 50, 60), 0)
assert.equal(dayRangePosition(60, 50, 60), 1)
assert.equal(dayRangePosition(70, 50, 60), 1, 'clamped above')
assert.equal(dayRangePosition(40, 50, 60), 0, 'clamped below')
assert.equal(dayRangePosition(55, 55, 55), 0.5, 'flat range')
assert.equal(dayRangePosition(55, null, 60), null)
assert.equal(dayRangePosition(55, 50, null), null)
assert.equal(dayRangePosition(Number.NaN, 50, 60), null)

// absoluteChangeUsd: price 110 after +10% means +10 USD
assert.ok(Math.abs(absoluteChangeUsd(110, 10) - 10) < 1e-9)
assert.ok(Math.abs(absoluteChangeUsd(90, -10) - -10) < 1e-9)
assert.equal(absoluteChangeUsd(100, null), null)
assert.equal(absoluteChangeUsd(100, -100), null)

// formatQuoteTimestamp
const fetchedAt = Date.UTC(2026, 11, 6, 15, 31)
assert.match(formatQuoteTimestamp(null, fetchedAt), /^Checked .+ · CoinGecko$/)
assert.match(
  formatQuoteTimestamp(Date.UTC(2026, 11, 6, 15, 30), fetchedAt),
  /^Price as of .+ · checked .+ · CoinGecko$/,
)

console.log('home-market-format: PASS')
