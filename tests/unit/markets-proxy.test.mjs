import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import { createRequire, registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SRC_ROOT, repoPath, repoUrl } from '../support/setup.mjs'

const workspaceRequire = createRequire(repoPath('package.json'))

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

const { buildUpstreamRequest, createCoinGeckoProxyHandler } = await import(repoUrl('server/coingecko-proxy.mjs'))
const {
  fetchCoinMarketDetails,
  fetchGlobalMarketOverview,
  fetchPopularSolanaTokens,
  fetchSolMarketDetails,
  fetchSolPriceChart,
  MarketApiError,
  searchCoinGeckoMarkets,
} = await import(repoUrl('src/features/markets/data-access/coingecko-markets-api.ts'))
const { resolveVerifiedSolanaMint } = await import(repoUrl('src/features/markets/data-access/solana-tokens-catalog.ts'))
const { shouldRetryMarketApiRequest } = await import(repoUrl('src/features/markets/data-access/use-markets.ts'))

function runHandler(handler, url, method = 'GET') {
  return new Promise((resolve) => {
    const req = { headers: {}, method, url }
    const state = { headers: {}, status: 200 }
    const res = {
      end(body = '') {
        resolve({ body: String(body), headers: state.headers, status: state.status })
      },
      writeHead(status, headers) {
        state.status = status
        state.headers = headers ?? {}
      },
    }
    void handler(req, res)
  })
}

async function main() {
  // 1. Proxy allowlist & SSRF rejection
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/markets')?.upstreamUrl,
    'https://pro-api.coingecko.com/api/v3/coins/markets?vs_currency=usd',
  )
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/solana/market_chart?days=7')?.upstreamUrl,
    'https://pro-api.coingecko.com/api/v3/coins/solana/market_chart?days=7&vs_currency=usd',
  )
  assert.equal(buildUpstreamRequest('/api/coingecko/arbitrary/evil'), null)
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/solana..%2F..%2Fetc')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/solana/contract/not-a-mint')?.status, 400)
  console.log('PASS proxy URL allowlist & input validation')

  // 2. Unconfigured / placeholder API key rejection
  const unconfigured = createCoinGeckoProxyHandler({ apiKey: '' })
  const healthUnconf = await runHandler(unconfigured, '/health')
  assert.equal(healthUnconf.status, 200)
  assert.equal(JSON.parse(healthUnconf.body).keyConfigured, false)

  const blockedResp = await runHandler(unconfigured, '/api/coingecko/coins/markets?ids=solana')
  assert.equal(blockedResp.status, 503)
  assert.equal(JSON.parse(blockedResp.body).error, 'COINGECKO_KEY_NOT_CONFIGURED')

  const placeholderHandler = createCoinGeckoProxyHandler({ apiKey: 'your_coingecko_analyst_api_key_here' })
  const placeholderResp = await runHandler(placeholderHandler, '/api/coingecko/global')
  assert.equal(placeholderResp.status, 503)
  console.log('PASS proxy fails closed cleanly when COINGECKO_API_KEY is missing or placeholder')

  // 3. Server-side x-cg-pro-api-key injection, secret stripping, caching, & error forwarding
  const fakeSecret = 'CG-TEST-SECRET-NEVER-LEAK-987654'
  let upstreamCalls = 0
  let lastUpstreamUrl = ''
  let lastAuthHeader = ''
  let upstreamMode = 'ok'

  const handler = createCoinGeckoProxyHandler({
    apiKey: fakeSecret,
    async fetchImpl(url, init) {
      upstreamCalls += 1
      lastUpstreamUrl = String(url)
      lastAuthHeader = init?.headers?.['x-cg-pro-api-key'] ?? ''

      if (upstreamMode === '429') {
        return new Response(JSON.stringify({ status: { error_code: 429 } }), {
          headers: { 'retry-after': '15' },
          status: 429,
        })
      }
      if (upstreamMode === '401') {
        return new Response('unauthorized', { status: 401 })
      }
      if (String(url).includes('/coins/markets')) {
        return new Response(
          JSON.stringify([
            {
              current_price: 55.5,
              high_24h: 58.1,
              id: 'solana',
              image: 'https://assets.coingecko.com/sol.png',
              low_24h: 53.9,
              market_cap: 33_000_000_000,
              market_cap_rank: 5,
              name: 'Solana',
              price_change_percentage_24h: -2.4,
              symbol: 'sol',
              total_volume: 4_100_000_000,
            },
          ]),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })

  const miss = await runHandler(handler, '/api/coingecko/coins/markets?ids=solana')
  assert.equal(miss.status, 200)
  assert.equal(miss.headers['X-Proxy-Cache'], 'MISS')
  assert.equal(lastUpstreamUrl, 'https://pro-api.coingecko.com/api/v3/coins/markets?ids=solana&vs_currency=usd')
  assert.equal(lastAuthHeader, fakeSecret)
  assert.equal(miss.body.includes(fakeSecret), false)
  assert.equal(JSON.stringify(miss.headers).includes(fakeSecret), false)

  const hit = await runHandler(handler, '/api/coingecko/coins/markets?ids=solana')
  assert.equal(hit.status, 200)
  assert.equal(hit.headers['X-Proxy-Cache'], 'HIT')
  assert.equal(upstreamCalls, 1)

  upstreamMode = '429'
  const rateLimited = await runHandler(handler, '/api/coingecko/global')
  assert.equal(rateLimited.status, 429)
  assert.equal(rateLimited.headers['Retry-After'], '15')
  assert.equal(rateLimited.body.includes(fakeSecret), false)

  upstreamMode = '401'
  const authErr = await runHandler(handler, '/api/coingecko/search?query=bonk')
  assert.equal(authErr.status, 401)
  assert.equal(authErr.body.includes(fakeSecret), false)
  console.log('PASS proxy Pro API auth header injection, cache hit, rate-limit, and secret isolation')

  // 4. Client Market API against real local HTTP server instance
  const server = http.createServer((req, res) => {
    void createCoinGeckoProxyHandler({
      apiKey: fakeSecret,
      async fetchImpl(url) {
        const target = String(url)
        if (target.includes('/coins/solana/market_chart')) {
          const now = Date.now()
          const points = []
          for (let i = 24; i >= 0; i -= 1) {
            points.push([now - i * 300_000, 50 + (24 - i) * 0.2])
          }
          return new Response(JSON.stringify({ prices: points }), { status: 200 })
        }
        if (target.includes('/global')) {
          return new Response(
            JSON.stringify({
              data: {
                active_cryptocurrencies: 15000,
                market_cap_change_percentage_24h_usd: 1.45,
                market_cap_percentage: { btc: 54.2 },
                total_market_cap: { usd: 2_500_000_000_000 },
                total_volume: { usd: 95_000_000_000 },
              },
            }),
            { status: 200 },
          )
        }
        if (target.includes('/search?')) {
          return new Response(
            JSON.stringify({
              coins: [
                { id: 'solana', name: 'Solana', symbol: 'SOL' },
                { id: 'bonk', name: 'Bonk', symbol: 'BONK' },
              ],
            }),
            { status: 200 },
          )
        }
        if (target.includes('/coins/solana?')) {
          return new Response(
            JSON.stringify({
              id: 'solana',
              image: { large: 'https://assets.coingecko.com/sol.png' },
              market_cap_rank: 5,
              market_data: {
                circulating_supply: 470_000_000,
                current_price: { usd: 55.5 },
                fully_diluted_valuation: { usd: 35_000_000_000 },
                high_24h: { usd: 58.1 },
                low_24h: { usd: 53.9 },
                market_cap: { usd: 33_000_000_000 },
                price_change_percentage_24h: -2.4,
                total_volume: { usd: 4_100_000_000 },
              },
              name: 'Solana',
              platforms: {},
              symbol: 'sol',
            }),
            { status: 200 },
          )
        }
        if (target.includes('/coins/markets')) {
          return new Response(
            JSON.stringify([
              {
                current_price: 55.5,
                high_24h: 58.1,
                id: 'solana',
                image: 'https://assets.coingecko.com/sol.png',
                low_24h: 53.9,
                market_cap: 33_000_000_000,
                market_cap_rank: 5,
                name: 'Solana',
                price_change_percentage_24h: -2.4,
                symbol: 'sol',
                total_volume: 4_100_000_000,
              },
              {
                current_price: 0.0000017,
                high_24h: 0.0000018,
                id: 'bonk',
                image: 'https://assets.coingecko.com/bonk.png',
                low_24h: 0.0000016,
                market_cap: 150_000_000,
                market_cap_rank: 110,
                name: 'Bonk',
                price_change_percentage_24h: 4.1,
                symbol: 'bonk',
                total_volume: 40_000_000,
              },
            ]),
            { status: 200 },
          )
        }
        return new Response('{}', { status: 404 })
      },
    })(req, res)
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const proxyBaseUrl = `http://127.0.0.1:${port}`

  try {
    const sol = await fetchSolMarketDetails({ proxyBaseUrl })
    assert.equal(sol.priceUsd, 55.5)
    assert.equal(sol.high24hUsd, 58.1)
    assert.equal(sol.low24hUsd, 53.9)

    const chart1h = await fetchSolPriceChart('1H', { proxyBaseUrl })
    assert.equal(chart1h.timeframe, '1H')
    assert.ok(chart1h.points.length >= 12 && chart1h.points.length <= 13)

    const chart24h = await fetchSolPriceChart('24H', { proxyBaseUrl })
    assert.equal(chart24h.points.length, 25)

    const chart7d = await fetchSolPriceChart('7D', { proxyBaseUrl })
    assert.equal(chart7d.timeframe, '7D')

    const chart30d = await fetchSolPriceChart('30D', { proxyBaseUrl })
    assert.equal(chart30d.timeframe, '30D')

    const globalStats = await fetchGlobalMarketOverview({ proxyBaseUrl })
    assert.equal(globalStats.btcDominancePct, 54.2)
    assert.equal(globalStats.activeCryptocurrencies, 15000)

    const popular = await fetchPopularSolanaTokens({ proxyBaseUrl })
    assert.equal(popular[0].coingeckoId, 'solana')
    assert.equal(popular[0].mintAddress, null) // Never assumes coinId is Solana mint!
    assert.equal(popular[1].coingeckoId, 'bonk')
    assert.equal(popular[1].mintAddress, 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')

    const search = await searchCoinGeckoMarkets('bonk', { proxyBaseUrl })
    assert.equal(search.length, 2)

    const solDetail = await fetchCoinMarketDetails('solana', { proxyBaseUrl })
    assert.equal(solDetail.verifiedMintAddress, null)
    assert.equal(resolveVerifiedSolanaMint('solana', {}), null)
    assert.equal(
      resolveVerifiedSolanaMint('custom-coin', { solana: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }),
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    )
    assert.equal(resolveVerifiedSolanaMint('fake', { solana: 'not-valid-base58' }), null)

    assert.equal(
      shouldRetryMarketApiRequest(0, new MarketApiError('API_KEY_NOT_CONFIGURED', 'Missing', 'Missing')),
      false,
    )
    assert.equal(shouldRetryMarketApiRequest(0, new MarketApiError('RATE_LIMITED', '429', '429')), false)
    assert.equal(shouldRetryMarketApiRequest(0, new MarketApiError('NETWORK_ERROR', 'Net', 'Net')), true)
  } finally {
    server.close()
  }
  console.log('PASS client Markets API, 4 chart timeframes, search, verified mint guard, & retry policy')

  // 5. Security Audit: verify NO private key string or header exists anywhere inside src/
  function walk(dir) {
    let files = []
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry)
      if (statSync(full).isDirectory()) {
        files = files.concat(walk(full))
      } else {
        files.push(full)
      }
    }
    return files
  }

  for (const file of walk(SRC_ROOT)) {
    const content = readFileSync(file, 'utf8')
    assert.equal(content.includes('COINGECKO_API_KEY'), false, `Found COINGECKO_API_KEY in frontend file: ${file}`)
    assert.equal(content.includes('x-cg-pro-api-key'), false, `Found x-cg-pro-api-key in frontend file: ${file}`)
  }
  console.log('PASS frontend source security scan: 0 secrets/headers in src/')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
