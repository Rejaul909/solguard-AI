import http from 'node:http'
import { fileURLToPath } from 'node:url'

const PRO_API_BASE = 'https://pro-api.coingecko.com/api/v3'
const DEFAULT_PORT = Number(process.env.COINGECKO_PROXY_PORT) || 8787
const REQUEST_TIMEOUT_MS = 12_000
const MAX_CACHE_ENTRIES = 250
const MAX_RATE_LIMIT_BUCKETS = 1_000
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000
const DEFAULT_RATE_LIMIT_MAX = 120
const MAX_REQUEST_URL_LENGTH = 2_048
const PLACEHOLDER_KEY = 'your_coingecko_analyst_api_key_here'

const BASE58_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const COIN_ID_RE = /^[a-z0-9-]+$/i
const COIN_IDS_ITEM_RE = /^[a-z0-9._-]+$/i
const CURRENCY_RE = /^[a-z0-9,-]{1,64}$/i
const SLUG_RE = /^[a-z0-9_-]{1,64}$/i
const BOOLEAN_RE = /^(true|false)$/i
const RESERVED_COINS_COLLECTION_SEGMENTS = new Set(['list', 'categories'])

function safeDecodePathSegment(segment) {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

function resolveApiKey(explicitKey) {
  const raw = (explicitKey ?? process.env.COINGECKO_API_KEY ?? '').trim()
  if (!raw || raw === PLACEHOLDER_KEY) {
    return null
  }
  return raw
}

function getAllowedCorsOrigins(explicitOrigins) {
  if (Array.isArray(explicitOrigins)) {
    return explicitOrigins.map((item) => String(item).trim()).filter(Boolean)
  }
  const raw = (process.env.ALLOWED_CORS_ORIGINS ?? '').trim()
  if (!raw) {
    return []
  }
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function buildBaseSecurityHeaders(origin, allowedOrigins) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
  }
  if (origin && allowedOrigins.length > 0 && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept'
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS'
    headers['Access-Control-Allow-Origin'] = origin
    headers.Vary = 'Origin'
  }
  return headers
}

function getCacheTtlMs(pathname, searchParams) {
  if (pathname.endsWith('/market_chart')) {
    const days = Number(searchParams.get('days') || '1')
    return days > 1 ? 120_000 : 60_000
  }
  if (pathname === '/api/coingecko/global' || pathname === '/api/coingecko/search') {
    return 180_000
  }
  if (pathname.startsWith('/api/coingecko/coins/')) {
    return 60_000
  }
  return 45_000
}

function pickQueryParams(source, allowedKeys) {
  const next = new URLSearchParams()
  for (const key of allowedKeys) {
    const value = source.get(key)
    if (value !== null && value.trim().length > 0) {
      next.set(key, value.trim())
    }
  }
  return next
}

function validateCommonQueryParams(query) {
  const vsCurrency = query.get('vs_currency')
  if (vsCurrency && !CURRENCY_RE.test(vsCurrency)) {
    return 'Invalid vs_currency parameter.'
  }
  const vsCurrencies = query.get('vs_currencies')
  if (vsCurrencies && !CURRENCY_RE.test(vsCurrencies)) {
    return 'Invalid vs_currencies parameter.'
  }
  const category = query.get('category')
  if (category && !SLUG_RE.test(category)) {
    return 'Invalid category parameter.'
  }
  const order = query.get('order')
  if (order && !SLUG_RE.test(order)) {
    return 'Invalid order parameter.'
  }
  const perPage = query.get('per_page')
  if (perPage !== null) {
    const num = Number(perPage)
    if (!Number.isInteger(num) || num < 1 || num > 250) {
      return 'Parameter per_page must be an integer between 1 and 250.'
    }
  }
  const page = query.get('page')
  if (page !== null) {
    const num = Number(page)
    if (!Number.isInteger(num) || num < 1 || num > 1_000) {
      return 'Parameter page must be an integer between 1 and 1000.'
    }
  }
  const days = query.get('days')
  if (days !== null && days !== 'max') {
    const num = Number(days)
    if (!Number.isFinite(num) || num <= 0 || num > 365) {
      return 'Parameter days must be between 1 and 365.'
    }
  }
  const interval = query.get('interval')
  if (interval && !SLUG_RE.test(interval)) {
    return 'Invalid interval parameter.'
  }
  const precision = query.get('precision')
  if (precision && !SLUG_RE.test(precision)) {
    return 'Invalid precision parameter.'
  }
  const priceChangePct = query.get('price_change_percentage')
  if (priceChangePct && !CURRENCY_RE.test(priceChangePct)) {
    return 'Invalid price_change_percentage parameter.'
  }
  const includeParam = query.get('include')
  if (includeParam && !/^[a-z0-9_,]{1,64}$/i.test(includeParam)) {
    return 'Invalid include parameter.'
  }
  for (const boolKey of [
    'include_24hr_change',
    'include_24hr_vol',
    'include_market_cap',
    'sparkline',
    'localization',
    'tickers',
    'market_data',
    'community_data',
    'developer_data',
  ]) {
    const val = query.get(boolKey)
    if (val !== null && !BOOLEAN_RE.test(val)) {
      return `Invalid boolean parameter: ${boolKey}.`
    }
  }
  return null
}

/**
 * Resolves internal Vercel rewrite query (__proxy_path) back to canonical path + query string.
 */
export function resolveEffectiveRequestUrl(rawUrl) {
  const input = typeof rawUrl === 'string' && rawUrl.length > 0 ? rawUrl : '/'
  const parsed = new URL(input, 'http://127.0.0.1')
  const proxyPath = parsed.searchParams.get('__proxy_path')
  if (proxyPath && (parsed.pathname === '/api/proxy' || parsed.pathname === '/api/proxy/')) {
    const normalizedPath = `/${proxyPath.replace(/^\/+/, '')}`
    const nextParams = new URLSearchParams(parsed.searchParams)
    nextParams.delete('__proxy_path')
    const queryStr = nextParams.toString()
    return queryStr ? `${normalizedPath}?${queryStr}` : normalizedPath
  }
  return `${parsed.pathname}${parsed.search}`
}

/**
 * Strictly maps allowlisted client proxy paths to official CoinGecko Analyst Pro API URLs.
 * Rejects unmapped routes to prevent SSRF or open-proxy abuse.
 */
export function buildUpstreamRequest(requestUrl) {
  if (typeof requestUrl !== 'string' || requestUrl.length > MAX_REQUEST_URL_LENGTH) {
    return { error: 'Request URL exceeds maximum allowed length.', status: 400 }
  }

  const effectiveUrl = resolveEffectiveRequestUrl(requestUrl)
  const parsed = new URL(effectiveUrl, 'http://127.0.0.1')
  const { pathname, searchParams } = parsed

  if (pathname === '/api/coingecko/simple/price') {
    const query = pickQueryParams(searchParams, [
      'ids',
      'vs_currencies',
      'include_24hr_change',
      'include_24hr_vol',
      'include_market_cap',
    ])
    const rawIds = query.get('ids')
    if (!rawIds) {
      return { error: 'Missing required query parameter: ids', status: 400 }
    }
    const idList = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (
      idList.length === 0 ||
      idList.length > 50 ||
      idList.some((id) => id.includes('..') || !COIN_IDS_ITEM_RE.test(id))
    ) {
      return { error: 'Invalid ids query parameter.', status: 400 }
    }
    query.set('ids', idList.join(','))
    if (!query.get('vs_currencies')) {
      query.set('vs_currencies', 'usd')
    }
    const validationErr = validateCommonQueryParams(query)
    if (validationErr) {
      return { error: validationErr, status: 400 }
    }
    return { ttlMs: getCacheTtlMs(pathname, query), upstreamUrl: `${PRO_API_BASE}/simple/price?${query.toString()}` }
  }

  if (pathname === '/api/coingecko/global') {
    return { ttlMs: getCacheTtlMs(pathname, searchParams), upstreamUrl: `${PRO_API_BASE}/global` }
  }

  if (pathname === '/api/coingecko/search') {
    const query = pickQueryParams(searchParams, ['query'])
    const term = query.get('query')
    if (!term) {
      return { error: 'Missing required query parameter: query', status: 400 }
    }
    if (term.length > 100) {
      return { error: 'Search query exceeds maximum length of 100 characters.', status: 400 }
    }
    return { ttlMs: getCacheTtlMs(pathname, query), upstreamUrl: `${PRO_API_BASE}/search?${query.toString()}` }
  }

  if (pathname === '/api/coingecko/coins/markets') {
    const query = pickQueryParams(searchParams, [
      'vs_currency',
      'ids',
      'category',
      'order',
      'per_page',
      'page',
      'sparkline',
      'price_change_percentage',
    ])
    const rawIds = query.get('ids')
    if (rawIds) {
      const idList = rawIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      if (
        idList.length === 0 ||
        idList.length > 50 ||
        idList.some((id) => id.includes('..') || !COIN_IDS_ITEM_RE.test(id))
      ) {
        return { error: 'Invalid ids query parameter.', status: 400 }
      }
      query.set('ids', idList.join(','))
    }
    if (!query.get('vs_currency')) {
      query.set('vs_currency', 'usd')
    }
    const validationErr = validateCommonQueryParams(query)
    if (validationErr) {
      return { error: validationErr, status: 400 }
    }
    return { ttlMs: getCacheTtlMs(pathname, query), upstreamUrl: `${PRO_API_BASE}/coins/markets?${query.toString()}` }
  }

  const contractMatch = pathname.match(/^\/api\/coingecko\/coins\/solana\/contract\/([^/]+)$/)
  if (contractMatch) {
    const address = safeDecodePathSegment(contractMatch[1])
    if (!address) {
      return { error: 'Invalid URL encoding in Solana mint address.', status: 400 }
    }
    if (!BASE58_MINT_RE.test(address)) {
      return { error: 'Invalid Solana mint address.', status: 400 }
    }
    return {
      ttlMs: getCacheTtlMs(pathname, searchParams),
      upstreamUrl: `${PRO_API_BASE}/coins/solana/contract/${encodeURIComponent(address)}`,
    }
  }

  const chartMatch = pathname.match(/^\/api\/coingecko\/coins\/([^/]+)\/market_chart$/)
  if (chartMatch) {
    const coinId = safeDecodePathSegment(chartMatch[1])
    if (!coinId) {
      return { error: 'Invalid URL encoding in CoinGecko coin ID.', status: 400 }
    }
    if (!COIN_ID_RE.test(coinId)) {
      return { error: 'Invalid CoinGecko coin ID.', status: 400 }
    }
    const query = pickQueryParams(searchParams, ['vs_currency', 'days', 'interval', 'precision'])
    if (!query.get('vs_currency')) {
      query.set('vs_currency', 'usd')
    }
    if (!query.get('days')) {
      query.set('days', '1')
    }
    const validationErr = validateCommonQueryParams(query)
    if (validationErr) {
      return { error: validationErr, status: 400 }
    }
    return {
      ttlMs: getCacheTtlMs(pathname, query),
      upstreamUrl: `${PRO_API_BASE}/coins/${encodeURIComponent(coinId)}/market_chart?${query.toString()}`,
    }
  }

  const coinDetailMatch = pathname.match(/^\/api\/coingecko\/coins\/([^/]+)$/)
  if (coinDetailMatch) {
    const coinId = safeDecodePathSegment(coinDetailMatch[1])
    if (!coinId) {
      return { error: 'Invalid URL encoding in CoinGecko coin ID.', status: 400 }
    }
    if (RESERVED_COINS_COLLECTION_SEGMENTS.has(coinId.toLowerCase())) {
      return null
    }
    if (!COIN_ID_RE.test(coinId) || coinId.toLowerCase() === 'markets') {
      return { error: 'Invalid CoinGecko coin ID.', status: 400 }
    }
    const query = pickQueryParams(searchParams, [
      'localization',
      'tickers',
      'market_data',
      'community_data',
      'developer_data',
      'sparkline',
    ])
    const validationErr = validateCommonQueryParams(query)
    if (validationErr) {
      return { error: validationErr, status: 400 }
    }
    return {
      ttlMs: getCacheTtlMs(pathname, query),
      upstreamUrl: `${PRO_API_BASE}/coins/${encodeURIComponent(coinId)}${query.size > 0 ? `?${query.toString()}` : ''}`,
    }
  }

  const onchainMultiMatch = pathname.match(/^\/api\/coingecko\/onchain\/networks\/solana\/tokens\/multi\/([^/]+)$/)
  if (onchainMultiMatch) {
    const decodedSegment = safeDecodePathSegment(onchainMultiMatch[1])
    if (!decodedSegment) {
      return { error: 'Invalid URL encoding in Solana mint address batch.', status: 400 }
    }
    const rawAddresses = decodedSegment
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (rawAddresses.length === 0 || rawAddresses.length > 30 || rawAddresses.some((a) => !BASE58_MINT_RE.test(a))) {
      return { error: 'Invalid Solana mint address batch.', status: 400 }
    }
    const query = pickQueryParams(searchParams, ['include'])
    const validationErr = validateCommonQueryParams(query)
    if (validationErr) {
      return { error: validationErr, status: 400 }
    }
    const encoded = rawAddresses.map((a) => encodeURIComponent(a)).join(',')
    return {
      ttlMs: getCacheTtlMs(pathname, query),
      upstreamUrl: `${PRO_API_BASE}/onchain/networks/solana/tokens/multi/${encoded}${query.size > 0 ? `?${query.toString()}` : ''}`,
    }
  }

  const onchainSingleMatch = pathname.match(/^\/api\/coingecko\/onchain\/networks\/solana\/tokens\/([^/]+)$/)
  if (onchainSingleMatch) {
    const address = safeDecodePathSegment(onchainSingleMatch[1])
    if (!address) {
      return { error: 'Invalid URL encoding in Solana mint address.', status: 400 }
    }
    if (!BASE58_MINT_RE.test(address)) {
      return { error: 'Invalid Solana mint address.', status: 400 }
    }
    const query = pickQueryParams(searchParams, ['include'])
    const validationErr = validateCommonQueryParams(query)
    if (validationErr) {
      return { error: validationErr, status: 400 }
    }
    return {
      ttlMs: getCacheTtlMs(pathname, query),
      upstreamUrl: `${PRO_API_BASE}/onchain/networks/solana/tokens/${encodeURIComponent(address)}${query.size > 0 ? `?${query.toString()}` : ''}`,
    }
  }

  return null
}

function createCoreProcessor(options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch
  const cache = new Map()
  const inflight = new Map()
  const rateBuckets = new Map()
  const rateLimitMax = options.rateLimitMax ?? DEFAULT_RATE_LIMIT_MAX
  const rateLimitWindowMs = options.rateLimitWindowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS

  function getCached(key) {
    const entry = cache.get(key)
    if (!entry) {
      return null
    }
    if (Date.now() > entry.expiresAt) {
      cache.delete(key)
      return null
    }
    return entry
  }

  function setCached(key, value, ttlMs) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value
      if (oldestKey) {
        cache.delete(oldestKey)
      }
    }
    cache.set(key, {
      ...value,
      expiresAt: Date.now() + ttlMs,
    })
  }

  function checkRateLimit(clientIp) {
    if (!clientIp || rateLimitMax <= 0) {
      return null
    }
    const now = Date.now()
    const existing = rateBuckets.get(clientIp)
    if (!existing || now >= existing.resetAt) {
      if (rateBuckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        const oldestKey = rateBuckets.keys().next().value
        if (oldestKey) {
          rateBuckets.delete(oldestKey)
        }
      }
      rateBuckets.set(clientIp, { count: 1, resetAt: now + rateLimitWindowMs })
      return null
    }
    existing.count += 1
    if (existing.count > rateLimitMax) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1_000))
      return retryAfterSec
    }
    return null
  }

  function jsonResponse(status, payload, baseHeaders, extraHeaders = {}) {
    return {
      body: JSON.stringify(payload),
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
        ...baseHeaders,
        ...extraHeaders,
      },
      status,
    }
  }

  return async function processRequest({ clientIp = 'unknown', method = 'GET', origin = null, url = '/' }) {
    const upperMethod = String(method).toUpperCase()
    const allowedOrigins = getAllowedCorsOrigins(options.allowedOrigins)
    const baseHeaders = buildBaseSecurityHeaders(origin, allowedOrigins)

    if (upperMethod === 'OPTIONS') {
      return {
        body: '',
        headers: {
          'Cache-Control': 'no-store',
          ...baseHeaders,
        },
        status: 204,
      }
    }

    if (upperMethod !== 'GET') {
      return jsonResponse(
        405,
        { error: 'METHOD_NOT_ALLOWED', message: 'Only GET requests are supported.' },
        baseHeaders,
      )
    }

    const effectiveUrl = resolveEffectiveRequestUrl(url)
    const apiKey = resolveApiKey(options.apiKey)
    const parsed = new URL(effectiveUrl, 'http://127.0.0.1')

    if (parsed.pathname === '/health' || parsed.pathname === '/api/coingecko/health') {
      return jsonResponse(
        200,
        {
          authenticated: Boolean(apiKey),
          cacheEntries: cache.size,
          keyConfigured: Boolean(apiKey),
          ok: true,
          plan: 'analyst',
          upstreamHost: 'pro-api.coingecko.com',
        },
        baseHeaders,
      )
    }

    const mapped = buildUpstreamRequest(effectiveUrl)
    if (!mapped) {
      return jsonResponse(
        404,
        { error: 'ROUTE_NOT_FOUND', message: 'Unsupported CoinGecko proxy endpoint.' },
        baseHeaders,
      )
    }

    if ('error' in mapped) {
      return jsonResponse(mapped.status, { error: 'INVALID_REQUEST', message: mapped.error }, baseHeaders)
    }

    if (!apiKey) {
      return jsonResponse(
        503,
        {
          authenticated: false,
          error: 'COINGECKO_KEY_NOT_CONFIGURED',
          message: 'Server CoinGecko Analyst API key is not configured.',
        },
        baseHeaders,
      )
    }

    const cached = getCached(mapped.upstreamUrl)
    if (cached) {
      const ttlSec = Math.max(1, Math.floor(mapped.ttlMs / 1_000))
      return {
        body: cached.body,
        headers: {
          'CDN-Cache-Control': `public, s-maxage=${ttlSec}, stale-while-revalidate=${ttlSec}`,
          'Cache-Control': `public, s-maxage=${ttlSec}, stale-while-revalidate=${ttlSec}`,
          'Content-Type': 'application/json; charset=utf-8',
          'X-Proxy-Cache': 'HIT',
          ...baseHeaders,
        },
        status: cached.status,
      }
    }

    const retryAfterSec = checkRateLimit(clientIp)
    if (retryAfterSec !== null) {
      return jsonResponse(
        429,
        {
          error: 'RATE_LIMITED',
          message: 'Too many requests to the CoinGecko proxy. Please retry shortly.',
        },
        baseHeaders,
        { 'Retry-After': String(retryAfterSec) },
      )
    }

    try {
      let pending = inflight.get(mapped.upstreamUrl)
      if (!pending) {
        pending = (async () => {
          const controller = new AbortController()
          const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
          try {
            const upstream = await fetchImpl(mapped.upstreamUrl, {
              headers: {
                Accept: 'application/json',
                'x-cg-pro-api-key': apiKey,
              },
              signal: controller.signal,
            })

            const rawText = await upstream.text()
            if (upstream.status === 401 || upstream.status === 403) {
              return {
                body: JSON.stringify({
                  error: 'UPSTREAM_AUTH_ERROR',
                  message: `CoinGecko Analyst API returned HTTP ${upstream.status}. Verify plan access or server key configuration.`,
                }),
                cacheable: false,
                retryAfter: null,
                status: upstream.status,
              }
            }

            if (upstream.status === 429) {
              return {
                body: JSON.stringify({
                  error: 'RATE_LIMITED',
                  message: 'CoinGecko Analyst API rate limit reached. Please retry shortly.',
                }),
                cacheable: false,
                retryAfter: upstream.headers.get('retry-after'),
                status: 429,
              }
            }

            if (!upstream.ok) {
              return {
                body: JSON.stringify({
                  error: upstream.status === 404 ? 'NOT_FOUND' : 'UPSTREAM_ERROR',
                  message: `CoinGecko API returned HTTP ${upstream.status}.`,
                }),
                cacheable: false,
                retryAfter: null,
                status: upstream.status,
              }
            }

            return {
              body: rawText,
              cacheable: true,
              retryAfter: null,
              status: 200,
            }
          } finally {
            clearTimeout(timeoutId)
          }
        })()
        inflight.set(mapped.upstreamUrl, pending)
        pending.finally(() => inflight.delete(mapped.upstreamUrl))
      }

      const result = await pending
      if (result.cacheable) {
        setCached(mapped.upstreamUrl, result, mapped.ttlMs)
      }

      const ttlSec = Math.max(1, Math.floor(mapped.ttlMs / 1_000))
      const headers = {
        'Cache-Control': result.cacheable ? `public, s-maxage=${ttlSec}, stale-while-revalidate=${ttlSec}` : 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
        'X-Proxy-Cache': 'MISS',
        ...baseHeaders,
      }
      if (result.cacheable) {
        headers['CDN-Cache-Control'] = `public, s-maxage=${ttlSec}, stale-while-revalidate=${ttlSec}`
      }
      if (result.retryAfter) {
        headers['Retry-After'] = result.retryAfter
      }
      return {
        body: result.body,
        headers,
        status: result.status,
      }
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError'
      return jsonResponse(
        isAbort ? 504 : 502,
        {
          error: isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
          message: isAbort
            ? 'CoinGecko API request timed out on proxy server.'
            : 'Proxy server could not reach CoinGecko Analyst API.',
        },
        baseHeaders,
      )
    }
  }
}

function getHeaderValue(headers, name) {
  if (!headers) {
    return null
  }
  const direct = headers[name] ?? headers[name.toLowerCase()]
  if (Array.isArray(direct)) {
    return direct[0] ?? null
  }
  return typeof direct === 'string' ? direct : null
}

function extractClientIpFromHeaders(headers, fallbackIp) {
  const xff = getHeaderValue(headers, 'x-forwarded-for')
  if (xff) {
    const first = xff.split(',')[0]?.trim()
    if (first) {
      return first
    }
  }
  const realIp = getHeaderValue(headers, 'x-real-ip')
  if (realIp) {
    return realIp.trim()
  }
  return fallbackIp || 'unknown'
}

/** Creates an isolated Node HTTP `(req, res)` handler that signs CoinGecko Pro requests server-side only. */
export function createCoinGeckoProxyHandler(options = {}) {
  const processRequest = createCoreProcessor(options)

  return async function handleRequest(req, res) {
    const origin = getHeaderValue(req.headers, 'origin')
    const clientIp = extractClientIpFromHeaders(req.headers, req.socket?.remoteAddress)
    const response = await processRequest({
      clientIp,
      method: req.method ?? 'GET',
      origin,
      url: req.url ?? '/',
    })
    res.writeHead(response.status, response.headers)
    res.end(response.body)
  }
}

/** Creates a Web Standard `(Request) => Promise<Response>` handler for Vercel Node.js Functions. */
export function createCoinGeckoProxyWebHandler(options = {}) {
  const processRequest = createCoreProcessor(options)

  return async function handleWebRequest(request) {
    const parsed = new URL(request.url)
    const requestPath = `${parsed.pathname}${parsed.search}`
    const origin = request.headers.get('origin')
    const xff = request.headers.get('x-forwarded-for')
    const clientIp = (xff ? xff.split(',')[0]?.trim() : null) || request.headers.get('x-real-ip')?.trim() || 'unknown'

    const response = await processRequest({
      clientIp,
      method: request.method ?? 'GET',
      origin,
      url: requestPath,
    })

    return new Response(response.body || null, {
      headers: response.headers,
      status: response.status,
    })
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const handler = createCoinGeckoProxyHandler()
  const server = http.createServer((req, res) => {
    void handler(req, res)
  })
  server.listen(DEFAULT_PORT, '127.0.0.1', () => {
    const configured = Boolean(resolveApiKey())
    console.log(
      `[solguard-proxy] Listening on http://127.0.0.1:${DEFAULT_PORT} (COINGECKO_API_KEY configured: ${configured})`,
    )
  })
}
