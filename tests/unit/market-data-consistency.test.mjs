// SOL market data consistency: live price vs 24h High/Low, and CoinGecko quote timestamps.
import assert from 'node:assert/strict'

import { repoUrl } from '../support/setup.mjs'

const { fetchCoinMarketDetails, fetchSolMarketDetails, parseIsoTimestampMs, reconcileDailyRange } = await import(
  repoUrl('src/features/markets/data-access/coingecko-markets-api.ts')
)

function jsonFetch(body) {
  return async () =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' }, status: 200 })
}

const PROXY = 'https://proxy.test'

// reconcileDailyRange
assert.deepEqual(reconcileDailyRange(55, 59.69, 53.21), { high24hUsd: 59.69, low24hUsd: 53.21, rangeAdjusted: false })
assert.deepEqual(reconcileDailyRange(60, 59.69, 53.21), { high24hUsd: 60, low24hUsd: 53.21, rangeAdjusted: true })
assert.deepEqual(reconcileDailyRange(52, 59.69, 53.21), { high24hUsd: 59.69, low24hUsd: 52, rangeAdjusted: true })
assert.deepEqual(reconcileDailyRange(59.69, 59.69, 53.21).rangeAdjusted, false, 'equal to high is not an adjustment')
assert.deepEqual(reconcileDailyRange(60, null, 53.21), { high24hUsd: null, low24hUsd: 53.21, rangeAdjusted: false })
assert.deepEqual(reconcileDailyRange(null, 59.69, 53.21), { high24hUsd: 59.69, low24hUsd: 53.21, rangeAdjusted: false })
assert.deepEqual(reconcileDailyRange(55, 53, 59), { high24hUsd: 59, low24hUsd: 53, rangeAdjusted: true }, 'inverted')

// parseIsoTimestampMs
assert.equal(parseIsoTimestampMs('2026-12-06T15:30:12.345Z'), Date.UTC(2026, 11, 6, 15, 30, 12, 345))
assert.equal(parseIsoTimestampMs('not-a-date'), null)
assert.equal(parseIsoTimestampMs(''), null)
assert.equal(parseIsoTimestampMs(12345), null)

// fetchSolMarketDetails: stale high is widened, CoinGecko timestamp preserved
{
  const sol = await fetchSolMarketDetails({
    fetchImpl: jsonFetch([
      {
        current_price: 60,
        high_24h: 59.69,
        id: 'solana',
        last_updated: '2026-12-06T15:30:00.000Z',
        low_24h: 53.21,
        market_cap: 1,
        price_change_percentage_24h: 5.14,
        total_volume: 2,
      },
    ]),
    proxyBaseUrl: PROXY,
  })
  assert.equal(sol.priceUsd, 60)
  assert.equal(sol.high24hUsd, 60)
  assert.equal(sol.low24hUsd, 53.21)
  assert.equal(sol.rangeAdjusted, true)
  assert.equal(sol.priceUpdatedAt, Date.UTC(2026, 11, 6, 15, 30, 0, 0))
  assert.ok(sol.high24hUsd >= sol.priceUsd && sol.low24hUsd <= sol.priceUsd)
}

// fetchSolMarketDetails: missing last_updated -> null (client time stays in fetchedAt)
{
  const sol = await fetchSolMarketDetails({
    fetchImpl: jsonFetch([{ current_price: 55, high_24h: 59, id: 'solana', low_24h: 53 }]),
    proxyBaseUrl: PROXY,
  })
  assert.equal(sol.priceUpdatedAt, null)
  assert.equal(sol.rangeAdjusted, false)
  assert.ok(Number.isFinite(sol.fetchedAt))
}

// fetchCoinMarketDetails: same reconciliation on the Markets detail screen
{
  const detail = await fetchCoinMarketDetails('jupiter-exchange-solana', {
    fetchImpl: jsonFetch({
      id: 'jupiter-exchange-solana',
      market_data: {
        current_price: { usd: 0.18 },
        high_24h: { usd: 0.2 },
        last_updated: '2026-12-06T15:31:00.000Z',
        low_24h: { usd: 0.19 },
      },
      name: 'Jupiter',
      symbol: 'jup',
    }),
    proxyBaseUrl: PROXY,
  })
  assert.equal(detail.low24hUsd, 0.18)
  assert.equal(detail.high24hUsd, 0.2)
  assert.equal(detail.priceUpdatedAt, Date.UTC(2026, 11, 6, 15, 31, 0, 0))
}

console.log('market-data-consistency: PASS')
