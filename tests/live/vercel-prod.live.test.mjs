import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SRC_ROOT, repoUrl } from '../support/setup.mjs'

const PROD_PROXY_URL = 'https://solguard-coingecko-proxy.vercel.app'
process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL = PROD_PROXY_URL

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

const {
  fetchCoinMarketDetails,
  fetchGlobalMarketOverview,
  fetchPopularSolanaTokens,
  fetchSolanaEcosystemMarkets,
  fetchSolMarketDetails,
  fetchSolPriceChart,
  getCoinGeckoProxyBaseUrl,
  MarketApiError,
  searchCoinGeckoMarkets,
} = await import(repoUrl('src/features/markets/data-access/coingecko-markets-api.ts'))
const { scanSolanaToken, fetchSolanaTokensMarketBatch } = await import(
  repoUrl('src/features/scanner/data-access/token-scanner-api.ts')
)

async function rawProdFetch(pathAndQuery, method = 'GET') {
  const res = await fetch(`${PROD_PROXY_URL}${pathAndQuery}`, {
    headers: { Accept: 'application/json' },
    method,
  })
  const cacheHeader = res.headers.get('x-proxy-cache')
  const cacheControl = res.headers.get('cache-control')
  const cors = res.headers.get('access-control-allow-origin')
  let body = null
  try {
    body = await res.json()
  } catch {
    body = null
  }
  return { status: res.status, ok: res.ok, cacheHeader, cacheControl, cors, body }
}

async function main() {
  assert.equal(getCoinGeckoProxyBaseUrl(), PROD_PROXY_URL)
  const report = { productionUrl: PROD_PROXY_URL }

  // 1. Health & security headers
  const health = await rawProdFetch('/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.authenticated, true)
  assert.equal(health.body.keyConfigured, true)
  assert.equal(health.cors, null)
  report.health = health.body

  // 2. Method & path security on Vercel
  const postRes = await rawProdFetch('/api/coingecko/global', 'POST')
  assert.equal(postRes.status, 405)
  const unknownRoute = await rawProdFetch('/api/coingecko/does-not-exist-route')
  assert.equal(unknownRoute.status, 404)
  assert.equal(unknownRoute.body.error, 'ROUTE_NOT_FOUND')
  const invalidMint = await rawProdFetch('/api/coingecko/coins/solana/contract/invalid-mint')
  assert.equal(invalidMint.status, 400)

  // 3. SOL Market Overview
  const sol = await fetchSolMarketDetails()
  assert.ok(typeof sol.priceUsd === 'number' && sol.priceUsd > 0)
  report.solMarket = sol

  // 4. All 4 SOL Chart timeframes
  report.charts = {}
  for (const tf of ['1H', '24H', '7D', '30D']) {
    const chart = await fetchSolPriceChart(tf)
    assert.ok(chart.points.length >= 2)
    report.charts[tf] = {
      pointCount: chart.points.length,
      minPriceUsd: chart.minPriceUsd,
      maxPriceUsd: chart.maxPriceUsd,
      changePct: chart.changePct,
    }
  }

  // 5. Global Market Overview
  const globalData = await fetchGlobalMarketOverview()
  assert.ok(globalData.totalMarketCapUsd > 0)
  report.globalOverview = globalData

  // 6. All 6 Popular Solana Tokens
  const popular = await fetchPopularSolanaTokens()
  assert.equal(popular.length, 6)
  assert.equal(popular.find((t) => t.coingeckoId === 'solana')?.mintAddress, null)
  report.popularTokens = popular.map((t) => ({
    coingeckoId: t.coingeckoId,
    symbol: t.symbol,
    priceUsd: t.priceUsd,
    change24hPct: t.change24hPct,
    mintAddress: t.mintAddress,
  }))

  // 7. Markets list, search, and coin details
  const ecosystem = await fetchSolanaEcosystemMarkets({ perPage: 25 })
  assert.ok(ecosystem.length >= 10)
  const search = await searchCoinGeckoMarkets('jupiter')
  assert.ok(search.some((c) => c.coingeckoId === 'jupiter-exchange-solana'))
  const jupDetail = await fetchCoinMarketDetails('jupiter-exchange-solana')
  assert.equal(jupDetail.verifiedMintAddress, 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN')

  // 8. Not found coin error mapping + Scanner + Batch over production HTTPS proxy
  let notFoundErr = null
  try {
    await fetchCoinMarketDetails('nonexistent-coin-xyz-999999')
  } catch (err) {
    notFoundErr = err instanceof MarketApiError ? { code: err.code, message: err.message } : String(err)
  }
  assert.equal(notFoundErr?.code, 'NOT_FOUND')

  const usdcScan = await scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
  const batchPrices = await fetchSolanaTokensMarketBatch([
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  ])

  report.marketsAndScanner = {
    ecosystemCount: ecosystem.length,
    searchJupiterCount: search.length,
    jupPriceUsd: jupDetail.priceUsd,
    jupVerifiedMint: jupDetail.verifiedMintAddress,
    usdcScanPriceUsd: usdcScan.priceUsd,
    usdcScanSources: usdcScan.sources,
    batchKeys: Object.keys(batchPrices.snapshots),
  }
  report.securityAndErrors = {
    postStatus: postRes.status,
    unknownRouteStatus: unknownRoute.status,
    invalidMintStatus: invalidMint.status,
    notFoundErr,
  }

  // Verify no secret strings exist in JSON report
  const serialized = JSON.stringify(report)
  assert.ok(!serialized.includes('x-cg-pro-api-key'))
  assert.ok(!serialized.includes('CG-'))

  console.log(JSON.stringify(report, null, 2))
}

main().catch((err) => {
  console.error('PROD_VERIFY_FAILED:', err)
  process.exit(1)
})
