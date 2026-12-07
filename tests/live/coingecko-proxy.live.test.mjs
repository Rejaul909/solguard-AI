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

const {
  fetchCoinMarketDetails,
  fetchGlobalMarketOverview,
  fetchPopularSolanaTokens,
  fetchSolanaEcosystemMarkets,
  fetchSolMarketDetails,
  fetchSolPriceChart,
  MarketApiError,
  searchCoinGeckoMarkets,
} = await import(repoUrl('src/features/markets/data-access/coingecko-markets-api.ts'))
const { scanSolanaToken, fetchSolanaTokensMarketBatch } = await import(
  repoUrl('src/features/scanner/data-access/token-scanner-api.ts')
)

const PROXY_URL = 'http://127.0.0.1:8787'

async function rawProxyGet(pathAndQuery) {
  const res = await fetch(`${PROXY_URL}${pathAndQuery}`, {
    headers: { Accept: 'application/json' },
  })
  const cacheHeader = res.headers.get('x-proxy-cache')
  let body = null
  try {
    body = await res.json()
  } catch {
    body = null
  }
  return { status: res.status, ok: res.ok, cacheHeader, body }
}

async function main() {
  // Needs the local proxy (`npm run proxy`, with COINGECKO_API_KEY in .env.local). Skip, not fail, without it.
  try {
    await fetch(`${PROXY_URL}/health`, { signal: AbortSignal.timeout(2_000) })
  } catch {
    console.log(`SKIP local proxy not running at ${PROXY_URL}; start it with \`npm run proxy\``)
    process.exit(77)
  }

  const report = {}

  // 1. Proxy health check
  const health = await rawProxyGet('/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.authenticated, true)
  assert.equal(health.body.keyConfigured, true)
  report.health = health.body

  // 2. SOL Market Overview
  const sol = await fetchSolMarketDetails({ proxyBaseUrl: PROXY_URL })
  assert.ok(typeof sol.priceUsd === 'number' && sol.priceUsd > 0, 'SOL priceUsd must be positive')
  report.solMarket = sol

  // 3. SOL Chart timeframes: 1H, 24H, 7D, 30D
  report.charts = {}
  for (const tf of ['1H', '24H', '7D', '30D']) {
    const chart = await fetchSolPriceChart(tf, { proxyBaseUrl: PROXY_URL })
    assert.ok(chart.points.length >= 2, `Chart ${tf} must have >= 2 points, got ${chart.points.length}`)
    const firstTs = chart.points[0].timestampMs
    const lastTs = chart.points[chart.points.length - 1].timestampMs
    const spanHours = Number(((lastTs - firstTs) / 3_600_000).toFixed(2))
    report.charts[tf] = {
      pointCount: chart.points.length,
      minPriceUsd: chart.minPriceUsd,
      maxPriceUsd: chart.maxPriceUsd,
      changePct: chart.changePct,
      spanHours,
    }
  }

  // 4. Global Market Overview
  const globalData = await fetchGlobalMarketOverview({ proxyBaseUrl: PROXY_URL })
  assert.ok(globalData.totalMarketCapUsd > 0)
  report.globalOverview = globalData

  // 5. All 6 Popular Solana Tokens
  const popular = await fetchPopularSolanaTokens({ proxyBaseUrl: PROXY_URL })
  assert.equal(popular.length, 6)
  for (const t of popular) {
    assert.ok(t.priceUsd !== null && t.priceUsd > 0, `${t.symbol} must have live priceUsd`)
  }
  const solRow = popular.find((t) => t.coingeckoId === 'solana')
  assert.equal(solRow.mintAddress, null, 'Native SOL mintAddress must stay null')
  report.popularTokens = popular.map((t) => ({
    coingeckoId: t.coingeckoId,
    symbol: t.symbol,
    priceUsd: t.priceUsd,
    change24hPct: t.change24hPct,
    marketCapUsd: t.marketCapUsd,
    mintAddress: t.mintAddress,
  }))

  // 6. Markets ecosystem list, search, and coin details
  const ecosystem = await fetchSolanaEcosystemMarkets({ perPage: 25, proxyBaseUrl: PROXY_URL })
  assert.ok(ecosystem.length >= 10)
  const search = await searchCoinGeckoMarkets('jupiter', { proxyBaseUrl: PROXY_URL })
  assert.ok(search.some((c) => c.coingeckoId === 'jupiter-exchange-solana'))
  const jupDetail = await fetchCoinMarketDetails('jupiter-exchange-solana', { proxyBaseUrl: PROXY_URL })
  assert.equal(jupDetail.verifiedMintAddress, 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN')
  const solDetail = await fetchCoinMarketDetails('solana', { proxyBaseUrl: PROXY_URL })
  assert.equal(solDetail.verifiedMintAddress, null)
  report.markets = {
    ecosystemCount: ecosystem.length,
    top5Ecosystem: ecosystem.slice(0, 5).map((t) => ({ id: t.coingeckoId, symbol: t.symbol, priceUsd: t.priceUsd })),
    searchJupiterCount: search.length,
    jupDetail: {
      coingeckoId: jupDetail.coingeckoId,
      priceUsd: jupDetail.priceUsd,
      fdvUsd: jupDetail.fdvUsd,
      verifiedMintAddress: jupDetail.verifiedMintAddress,
    },
    solDetail: {
      coingeckoId: solDetail.coingeckoId,
      priceUsd: solDetail.priceUsd,
      verifiedMintAddress: solDetail.verifiedMintAddress,
    },
  }

  // 7. Cache behavior (MISS then HIT)
  const cacheFirst = await rawProxyGet('/api/coingecko/coins/markets?ids=bonk&order=market_cap_desc&per_page=1&page=1')
  const cacheSecond = await rawProxyGet('/api/coingecko/coins/markets?ids=bonk&order=market_cap_desc&per_page=1&page=1')
  assert.equal(cacheSecond.cacheHeader, 'HIT')
  report.cacheCheck = {
    firstStatus: cacheFirst.status,
    firstCache: cacheFirst.cacheHeader,
    secondStatus: cacheSecond.status,
    secondCache: cacheSecond.cacheHeader,
  }

  // 8. Error handling checks (404 nonexistent coin, 400 invalid route, /onchain/ check)
  let notFoundErr = null
  try {
    await fetchCoinMarketDetails('nonexistent-coin-xyz-999999', { proxyBaseUrl: PROXY_URL })
  } catch (err) {
    notFoundErr =
      err instanceof MarketApiError ? { code: err.code, title: err.title, message: err.message } : String(err)
  }
  const badPath = await rawProxyGet('/api/coingecko/coins/bad..path')
  const badMint = await rawProxyGet('/api/coingecko/coins/solana/contract/not-a-valid-mint')

  // Check Analyst plan support for CoinGecko contract & onchain endpoints used by Scanner
  const usdcContract = await rawProxyGet(
    '/api/coingecko/coins/solana/contract/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  )
  const usdcOnchain = await rawProxyGet(
    '/api/coingecko/onchain/networks/solana/tokens/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  )

  // Also test real scanner API & batch market lookup (Wait: scanner reads EXPO_PUBLIC_COINGECKO_PROXY_URL or defaults to 127.0.0.1:8787)
  const usdcScan = await scanSolanaToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
  const batchPrices = await fetchSolanaTokensMarketBatch([
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  ])

  report.errorAndScannerChecks = {
    notFoundErr,
    badPathStatus: badPath.status,
    badMintStatus: badMint.status,
    usdcContractStatus: usdcContract.status,
    usdcOnchainStatus: usdcOnchain.status,
    usdcScanMarketSource: usdcScan.marketDataSource,
    usdcScanPriceUsd: usdcScan.priceUsd,
    batchKeys: Object.keys(batchPrices),
  }

  console.log(JSON.stringify(report, null, 2))
}

main().catch((err) => {
  console.error('LIVE_VERIFY_FAILED:', err)
  process.exit(1)
})
