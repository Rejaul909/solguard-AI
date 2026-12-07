import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SRC_ROOT, repoUrl } from '../support/setup.mjs'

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

const { createWatchlistStore } = await import(repoUrl('src/features/watchlist/data-access/watchlist-store.ts'))
const { fetchSolanaTokensMarketBatch, scanSolanaToken, TokenScanError } = await import(
  repoUrl('src/features/scanner/data-access/token-scanner-api.ts')
)

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const BONK_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const UNLISTED_MINT = '7vcPHUScmNSjADCy9wq42562iDbofExMJYEgMLhKJB9N'

function createMemoryCache(initialRaw) {
  let rawJson = initialRaw ? JSON.stringify(initialRaw) : null
  return {
    clear() {
      rawJson = null
    },
    get() {
      return rawJson ? JSON.parse(rawJson) : undefined
    },
    set(value) {
      rawJson = JSON.stringify(value)
    },
    peekRaw() {
      return rawJson
    },
  }
}

async function main() {
  // 1. Watchlist Store: Empty state, Add, Duplicate Prevention, Persistence, Corrupted Cache, Removal
  const cache = createMemoryCache()
  const store1 = createWatchlistStore({ cache })
  assert.equal(store1.$tokens.get().length, 0)
  console.log('PASS store: starts empty')

  // Reject invalid mint
  assert.throws(
    () => store1.addToken({ mintAddress: 'invalid-mint', name: 'Bad', symbol: 'BAD' }),
    (err) => err instanceof TokenScanError && err.code === 'INVALID_ADDRESS',
  )
  assert.throws(
    () => store1.addToken({ mintAddress: '   ', name: 'Empty', symbol: 'EMP' }),
    (err) => err instanceof TokenScanError && err.code === 'EMPTY_ADDRESS',
  )
  console.log('PASS store: rejects empty/invalid mint addresses')

  // Add valid token
  const add1 = store1.addToken({
    logoUrl: 'https://example.com/usdc.png',
    mintAddress: USDC_MINT,
    name: 'USD Coin',
    symbol: 'usdc',
  })
  assert.equal(add1.added, true)
  assert.equal(add1.item.symbol, 'USDC')
  assert.equal(store1.isWatched(USDC_MINT), true)
  assert.equal(store1.$tokens.get().length, 1)

  // Verify persisted payload contains only identity (no prices, no wallet keys)
  const serialized = JSON.parse(cache.peekRaw())
  assert.deepEqual(Object.keys(serialized.tokens[0]).sort(), ['addedAt', 'logoUrl', 'mintAddress', 'name', 'symbol'])
  console.log('PASS store: adds token and persists only non-sensitive identity')

  // Prevent duplicate token entry
  const dup = store1.addToken({
    logoUrl: 'https://example.com/other.png',
    mintAddress: USDC_MINT,
    name: 'Duplicate',
    symbol: 'DUP',
  })
  assert.equal(dup.added, false)
  assert.equal(dup.item.name, 'USD Coin')
  assert.equal(store1.$tokens.get().length, 1)
  console.log('PASS store: prevents duplicate mint entry')

  // Add second token
  store1.addToken({
    logoUrl: null,
    mintAddress: BONK_MINT,
    name: 'Bonk',
    symbol: 'Bonk',
  })
  assert.equal(store1.$tokens.get().length, 2)

  // Simulate app restart (new store instance reading same serialized cache)
  const store2 = createWatchlistStore({ cache })
  assert.equal(store2.$tokens.get().length, 2)
  assert.equal(store2.isWatched(USDC_MINT), true)
  assert.equal(store2.isWatched(BONK_MINT), true)
  console.log('PASS store: survives simulated app restart from serialized cache')

  // Simulate corrupted + duplicate entries in cache
  const dirtyCache = createMemoryCache({
    tokens: [
      { mintAddress: 'not-valid', name: 'Junk', symbol: 'JUNK' },
      { mintAddress: USDC_MINT, name: 'USD Coin', symbol: 'usdc', logoUrl: 'javascript:alert(1)', addedAt: 1000 },
      { mintAddress: USDC_MINT, name: 'USD Coin Dup', symbol: 'USDC', addedAt: 2000 },
    ],
  })
  const storeClean = createWatchlistStore({ cache: dirtyCache })
  assert.equal(storeClean.$tokens.get().length, 1)
  assert.equal(storeClean.$tokens.get()[0].logoUrl, null)
  assert.equal(storeClean.$tokens.get()[0].symbol, 'USDC')
  console.log('PASS store: sanitizes corrupted/unsafe URLs and dedupes cache on hydrate')

  // Remove token & verify persistence after restart
  assert.equal(store2.removeToken(USDC_MINT), true)
  assert.equal(store2.removeToken(USDC_MINT), false)
  assert.equal(store2.isWatched(USDC_MINT), false)
  assert.equal(store2.$tokens.get().length, 1)
  const store3 = createWatchlistStore({ cache })
  assert.equal(store3.$tokens.get().length, 1)
  assert.equal(store3.isWatched(BONK_MINT), true)
  console.log('PASS store: remove persists across restart')

  // 2. Batch Market Data Error & Edge-Case Tests
  const emptyBatch = await fetchSolanaTokensMarketBatch([])
  assert.deepEqual(emptyBatch.snapshots, {})
  assert.equal(emptyBatch.partialError, null)
  console.log('PASS batch: empty list returns empty without network calls')

  // Rate limit 429
  await assert.rejects(
    () =>
      fetchSolanaTokensMarketBatch([USDC_MINT], {
        fetchImpl: async () => new Response('{}', { status: 429 }),
      }),
    (err) => err instanceof TokenScanError && err.code === 'RATE_LIMITED',
  )
  console.log('PASS batch error: RATE_LIMITED (429)')

  // Network error
  await assert.rejects(
    () =>
      fetchSolanaTokensMarketBatch([USDC_MINT], {
        fetchImpl: async () => {
          throw new TypeError('Offline')
        },
      }),
    (err) => err instanceof TokenScanError && err.code === 'NETWORK_ERROR',
  )
  console.log('PASS batch error: NETWORK_ERROR')

  // Partial failure: GeckoTerminal succeeds, CoinGecko simple/price hits 429 + quote-pool 24h change is ignored
  const partialRes = await fetchSolanaTokensMarketBatch([USDC_MINT], {
    fetchImpl: async (url) => {
      if (String(url).includes('geckoterminal.com')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  address: USDC_MINT,
                  coingecko_coin_id: 'usd-coin',
                  name: 'USD Coin',
                  price_usd: '1.001',
                  symbol: 'USDC',
                },
                id: `solana_${USDC_MINT}`,
                relationships: { top_pools: { data: [{ id: 'pool_1', type: 'pool' }] } },
              },
            ],
            included: [
              {
                attributes: { price_change_percentage: { h24: '99.9' } },
                id: 'pool_1',
                relationships: { base_token: { data: { id: 'solana_SOME_OTHER_BASE' } } },
                type: 'pool',
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 429 })
    },
  })
  assert.ok(partialRes.partialError instanceof TokenScanError && partialRes.partialError.code === 'RATE_LIMITED')
  assert.equal(partialRes.snapshots[USDC_MINT].priceUsd, 1.001)
  assert.equal(partialRes.snapshots[USDC_MINT].priceChange24hPct, null)
  console.log('PASS batch edge case: partial 429 preserves GT price and rejects quote-token pool %')

  // 3. Live Batch Market Data & Token Details Tests
  const liveBatch = await fetchSolanaTokensMarketBatch([USDC_MINT, BONK_MINT, UNLISTED_MINT])
  assert.ok(liveBatch.snapshots[USDC_MINT].priceUsd > 0)
  assert.ok(liveBatch.snapshots[BONK_MINT].priceUsd > 0)
  assert.equal(liveBatch.snapshots[UNLISTED_MINT].hasMarketData, false)
  assert.equal(liveBatch.snapshots[UNLISTED_MINT].priceUsd, null)
  console.log(
    'PASS batch live:',
    JSON.stringify({
      usdcPrice: liveBatch.snapshots[USDC_MINT].priceUsd,
      usdc24h: liveBatch.snapshots[USDC_MINT].priceChange24hPct,
      bonkPrice: liveBatch.snapshots[BONK_MINT].priceUsd,
      bonk24h: liveBatch.snapshots[BONK_MINT].priceChange24hPct,
      unlistedHasMarketData: liveBatch.snapshots[UNLISTED_MINT].hasMarketData,
    }),
  )

  // Verify Phase 3 scanSolanaToken still works cleanly
  const usdcDetails = await scanSolanaToken(USDC_MINT)
  assert.equal(usdcDetails.address, USDC_MINT)
  assert.ok(usdcDetails.priceUsd !== null && usdcDetails.topPools.length > 0)
  console.log('PASS Phase 3 scanSolanaToken regression check')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
