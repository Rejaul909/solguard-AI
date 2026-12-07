import assert from 'node:assert/strict'
import { repoUrl } from '../support/setup.mjs'

const { buildUpstreamRequest, createCoinGeckoProxyWebHandler } = await import(repoUrl('server/coingecko-proxy.mjs'))
const apiProxy = await import(repoUrl('api/proxy.mjs'))

const PROD_BASE = 'https://solguard-coingecko-proxy.vercel.app'

// 1. Local allowlist & security hardening checks
{
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/list'), null, 'coins/list must not match coins/:id')
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/LIST'), null, 'case-insensitive coins/LIST rejected')
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/categories'),
    null,
    'coins/categories must not match coins/:id',
  )
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/solana')?.upstreamUrl,
    'https://pro-api.coingecko.com/api/v3/coins/solana',
  )
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/jupiter-exchange-solana?localization=false&market_data=true')
      ?.upstreamUrl,
    'https://pro-api.coingecko.com/api/v3/coins/jupiter-exchange-solana?localization=false&market_data=true',
  )
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/solana/contract/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
      ?.upstreamUrl,
    'https://pro-api.coingecko.com/api/v3/coins/solana/contract/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  )

  // Malformed percent-encoding must yield 400 rather than URIError 500
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/%E0%A4%A')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/%E0%A4%A/market_chart')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/solana/contract/%E0%A4%A')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/onchain/networks/solana/tokens/%E0%A4%A')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/onchain/networks/solana/tokens/multi/%E0%A4%A')?.status, 400)

  const webHandler = createCoinGeckoProxyWebHandler({
    apiKey: 'fake-key-for-local-routing-test',
    fetchImpl: async (url, init) => {
      assert.equal(init.headers['x-cg-pro-api-key'], 'fake-key-for-local-routing-test')
      return new Response(JSON.stringify({ ok: true, url }), { status: 200 })
    },
  })

  const listResp = await webHandler(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/coins/list'),
  )
  assert.equal(listResp.status, 404)
  assert.equal((await listResp.json()).error, 'ROUTE_NOT_FOUND')

  const badEncodingResp = await webHandler(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/coins/%E0%A4%A'),
  )
  assert.equal(badEncodingResp.status, 400)

  assert.equal(apiProxy.POST().status, 405)
  assert.equal(apiProxy.PUT().status, 405)
  assert.equal(apiProxy.PATCH().status, 405)
  assert.equal(apiProxy.DELETE().status, 405)
}

// 2. Live production service checks (read-only)
{
  const probes = [
    ['health', '/health', 'GET', 200],
    ['sol_market', '/api/coingecko/coins/markets?vs_currency=usd&ids=solana&price_change_percentage=24h', 'GET', 200],
    ['global', '/api/coingecko/global', 'GET', 200],
    [
      'scanner_contract',
      '/api/coingecko/coins/solana/contract/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      'GET',
      200,
    ],
    ['invalid_route', '/api/coingecko/asset_platforms', 'GET', 404],
    ['invalid_per_page', '/api/coingecko/coins/markets?per_page=999', 'GET', 400],
    ['invalid_mint', '/api/coingecko/coins/solana/contract/bad-mint', 'GET', 400],
    ['method_post', '/health', 'POST', 405],
  ]

  for (const [label, routePath, method, expectedStatus] of probes) {
    const res = await fetch(`${PROD_BASE}${routePath}`, { method })
    assert.equal(res.status, expectedStatus, `Live probe ${label} expected ${expectedStatus}, got ${res.status}`)
    await res.text()
  }
}

console.log('PASS Step 4 AUD-04 local allowlist hardening and live production endpoint probes')
