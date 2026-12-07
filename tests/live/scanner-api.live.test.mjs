import assert from 'node:assert/strict'
import { repoUrl } from '../support/setup.mjs'
const { scanSolanaToken, TokenScanError, validateSolanaMintAddress } = await import(
  repoUrl('src/features/scanner/data-access/token-scanner-api.ts')
)

async function main() {
  // 1. Validation tests
  assert.throws(
    () => validateSolanaMintAddress('   '),
    (err) => err instanceof TokenScanError && err.code === 'EMPTY_ADDRESS',
  )
  assert.throws(
    () => validateSolanaMintAddress('not-a-solana-address'),
    (err) => err instanceof TokenScanError && err.code === 'INVALID_ADDRESS',
  )
  console.log('PASS validation: empty & invalid address')

  // 2. Mocked error & missing market data tests
  const mockJson = (status, body) => async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })

  // Rate limit
  await assert.rejects(
    () => scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', { fetchImpl: mockJson(429, {}) }),
    (err) => err instanceof TokenScanError && err.code === 'RATE_LIMITED',
  )
  console.log('PASS error: RATE_LIMITED (429)')

  // API unavailable
  await assert.rejects(
    () => scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', { fetchImpl: mockJson(503, {}) }),
    (err) => err instanceof TokenScanError && err.code === 'API_UNAVAILABLE',
  )
  console.log('PASS error: API_UNAVAILABLE (503)')

  // Network error
  await assert.rejects(
    () =>
      scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', {
        fetchImpl: async () => {
          throw new TypeError('Network request failed')
        },
      }),
    (err) => err instanceof TokenScanError && err.code === 'NETWORK_ERROR',
  )
  console.log('PASS error: NETWORK_ERROR')

  // Unexpected malformed JSON
  await assert.rejects(
    () => scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', { fetchImpl: mockJson(200, 'not-json{') }),
    (err) => err instanceof TokenScanError && err.code === 'UNEXPECTED_RESPONSE',
  )
  console.log('PASS error: UNEXPECTED_RESPONSE')

  // Token identity with unavailable market data
  const missingMarketResult = await scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', {
    fetchImpl: async (url) => {
      if (String(url).includes('coingecko.com')) {
        return new Response(JSON.stringify({ id: 'test', name: 'Test Token', symbol: 'tst', market_data: {} }), {
          status: 200,
        })
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
    },
  })
  assert.equal(missingMarketResult.name, 'Test Token')
  assert.equal(missingMarketResult.symbol, 'TST')
  assert.equal(missingMarketResult.hasMarketData, false)
  assert.equal(missingMarketResult.priceUsd, null)
  assert.equal(missingMarketResult.marketCapUsd, null)
  console.log('PASS edge case: token identity with missing market data')

  // 3. Live API tests (CoinGecko + CoinGecko Onchain / GeckoTerminal)
  const usdc = await scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
  assert.equal(usdc.symbol, 'USDC')
  assert.ok(usdc.priceUsd !== null && usdc.priceUsd > 0)
  assert.ok(usdc.sources.length >= 1)
  console.log(
    'PASS live USDC:',
    JSON.stringify({
      name: usdc.name,
      symbol: usdc.symbol,
      priceUsd: usdc.priceUsd,
      marketCapUsd: usdc.marketCapUsd,
      liquidityUsd: usdc.liquidityUsd,
      pools: usdc.topPools.length,
      sources: usdc.sources,
    }),
  )

  const bonk = await scanSolanaToken('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')
  assert.equal(bonk.symbol, 'BONK')
  assert.ok(bonk.priceUsd !== null && bonk.priceUsd > 0)
  console.log(
    'PASS live BONK:',
    JSON.stringify({
      name: bonk.name,
      symbol: bonk.symbol,
      priceUsd: bonk.priceUsd,
      marketCapUsd: bonk.marketCapUsd,
      liquidityUsd: bonk.liquidityUsd,
      pools: bonk.topPools.length,
      sources: bonk.sources,
    }),
  )

  // 4. Live Not Found test (valid Solana address with no token listing)
  await assert.rejects(
    () => scanSolanaToken('11111111111111111111111111111111'),
    (err) => err instanceof TokenScanError && err.code === 'NOT_FOUND',
  )
  console.log('PASS live NOT_FOUND: 11111111111111111111111111111111')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
