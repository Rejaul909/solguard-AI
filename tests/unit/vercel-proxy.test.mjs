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
  buildUpstreamRequest,
  createCoinGeckoProxyHandler,
  createCoinGeckoProxyWebHandler,
  resolveEffectiveRequestUrl,
} = await import(repoUrl('server/coingecko-proxy.mjs'))
const apiProxy = await import(repoUrl('api/proxy.mjs'))
const { getCoinGeckoProxyBaseUrl, MarketApiError } = await import(
  repoUrl('src/features/markets/data-access/coingecko-markets-api.ts')
)

async function main() {
  // 1. Rewrite __proxy_path resolution
  assert.equal(resolveEffectiveRequestUrl('/api/proxy?__proxy_path=/health'), '/health')
  assert.equal(
    resolveEffectiveRequestUrl('/api/proxy?__proxy_path=/api/coingecko/coins/markets&vs_currency=usd&per_page=25'),
    '/api/coingecko/coins/markets?vs_currency=usd&per_page=25',
  )
  assert.equal(
    buildUpstreamRequest('/api/proxy?__proxy_path=/api/coingecko/coins/solana/market_chart&days=7')?.upstreamUrl,
    'https://pro-api.coingecko.com/api/v3/coins/solana/market_chart?days=7&vs_currency=usd',
  )

  // 2. Abuse bounds validation
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/markets?per_page=500')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/markets?page=0')?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/coins/solana/market_chart?days=9999')?.status, 400)
  assert.equal(buildUpstreamRequest(`/api/coingecko/search?query=${'a'.repeat(101)}`)?.status, 400)
  assert.equal(buildUpstreamRequest('/api/coingecko/simple/price?ids=solana..%2Fetc')?.status, 400)
  assert.equal(
    buildUpstreamRequest('/api/coingecko/coins/markets?category=solana-ecosystem&per_page=50')?.upstreamUrl.includes(
      'category=solana-ecosystem',
    ),
    true,
  )

  // 3. Web Handler & api/proxy.mjs method restrictions + fail-closed + caching + strict CORS
  const noKeyWeb = createCoinGeckoProxyWebHandler({ apiKey: '' })
  const healthRes = await noKeyWeb(new Request('https://example.vercel.app/api/proxy?__proxy_path=/health'))
  assert.equal(healthRes.status, 200)
  assert.equal(healthRes.headers.get('access-control-allow-origin'), null)
  assert.equal(healthRes.headers.get('cache-control'), 'no-store')
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff')
  const healthJson = await healthRes.json()
  assert.equal(healthJson.authenticated, false)
  assert.equal(healthJson.keyConfigured, false)

  const failClosedRes = await noKeyWeb(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/global'),
  )
  assert.equal(failClosedRes.status, 503)
  const failClosedJson = await failClosedRes.json()
  assert.equal(failClosedJson.error, 'COINGECKO_KEY_NOT_CONFIGURED')
  assert.ok(!failClosedJson.message.includes('.env.local'))

  const postRes = apiProxy.POST()
  assert.equal(postRes.status, 405)

  // 4. Web handler authenticated upstream + CDN cache header + rate limiting + explicit CORS
  let calls = 0
  const authedWeb = createCoinGeckoProxyWebHandler({
    allowedOrigins: ['https://trusted.solguard.app'],
    apiKey: 'fake-test-secret-do-not-expose',
    fetchImpl: async (url, init) => {
      calls += 1
      assert.equal(init.headers['x-cg-pro-api-key'], 'fake-test-secret-do-not-expose')
      return new Response(JSON.stringify({ ok: true, url }), { status: 200 })
    },
    rateLimitMax: 2,
    rateLimitWindowMs: 60_000,
  })

  const r1 = await authedWeb(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/global', {
      headers: { Origin: 'https://trusted.solguard.app', 'x-forwarded-for': '203.0.113.5' },
    }),
  )
  assert.equal(r1.status, 200)
  assert.equal(r1.headers.get('x-proxy-cache'), 'MISS')
  assert.equal(r1.headers.get('access-control-allow-origin'), 'https://trusted.solguard.app')
  assert.match(r1.headers.get('cache-control') ?? '', /s-maxage=180/)

  const r2 = await authedWeb(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/global', {
      headers: { Origin: 'https://evil.example', 'x-forwarded-for': '203.0.113.5' },
    }),
  )
  assert.equal(r2.status, 200)
  assert.equal(r2.headers.get('x-proxy-cache'), 'HIT')
  assert.equal(r2.headers.get('access-control-allow-origin'), null)
  assert.equal(calls, 1)

  const r3 = await authedWeb(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/simple/price&ids=solana', {
      headers: { 'x-forwarded-for': '203.0.113.5' },
    }),
  )
  assert.equal(r3.status, 200)
  const r4 = await authedWeb(
    new Request('https://example.vercel.app/api/proxy?__proxy_path=/api/coingecko/simple/price&ids=bonk', {
      headers: { 'x-forwarded-for': '203.0.113.5' },
    }),
  )
  assert.equal(r4.status, 429)
  assert.ok(Number(r4.headers.get('retry-after')) >= 1)

  // 5. Client dev vs production proxy URL checks
  const prevDev = globalThis.__DEV__
  const prevEnv = process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL
  try {
    globalThis.__DEV__ = true
    delete process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL
    assert.equal(getCoinGeckoProxyBaseUrl(), 'http://127.0.0.1:8787')

    globalThis.__DEV__ = false
    assert.throws(() => getCoinGeckoProxyBaseUrl(), MarketApiError)
    process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL = 'http://127.0.0.1:8787'
    assert.throws(() => getCoinGeckoProxyBaseUrl(), MarketApiError)
    process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL = 'https://solguard-coingecko-proxy.vercel.app/'
    assert.equal(getCoinGeckoProxyBaseUrl(), 'https://solguard-coingecko-proxy.vercel.app')
  } finally {
    globalThis.__DEV__ = prevDev
    if (prevEnv === undefined) {
      delete process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL
    } else {
      process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL = prevEnv
    }
  }

  // 6. Local Node HTTP adapter still works identically
  const nodeHandler = createCoinGeckoProxyHandler({ apiKey: 'node-secret' })
  assert.equal(typeof nodeHandler, 'function')

  console.log('PASS Vercel serverless adapter, prod HTTPS guard, dev fallback, rate-limit, CORS, and CDN cache checks')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
