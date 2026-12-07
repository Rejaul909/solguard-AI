import {
  getCatalogTokenById,
  POPULAR_SOLANA_TOKENS,
  resolveVerifiedSolanaMint,
} from '@/features/markets/data-access/solana-tokens-catalog'
import { parseFiniteNumber, parseHttpUrl, parseNonEmptyString } from '@/features/scanner/data-access/token-scanner-api'

export type ChartTimeframe = '1H' | '24H' | '7D' | '30D'

export type MarketApiErrorCode =
  | 'API_KEY_NOT_CONFIGURED'
  | 'API_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UNEXPECTED_RESPONSE'
  | 'UPSTREAM_AUTH_ERROR'

export class MarketApiError extends Error {
  constructor(
    public readonly code: MarketApiErrorCode,
    public readonly title: string,
    message: string,
  ) {
    super(message)
    this.name = 'MarketApiError'
  }
}

export interface SolMarketDetails {
  change24hPct: number | null
  /** Client time (ms) when this quote was received from the proxy. */
  fetchedAt: number
  /** 24h high, widened to include the live price when CoinGecko's range lags behind it. */
  high24hUsd: number | null
  low24hUsd: number | null
  marketCapUsd: number | null
  priceUsd: number
  /** CoinGecko `last_updated` time (ms) for the quoted price, when provided. */
  priceUpdatedAt: number | null
  /** True when the reported 24h range was widened to contain the live price. */
  rangeAdjusted: boolean
  volume24hUsd: number | null
}

export interface ReconciledDailyRange {
  high24hUsd: number | null
  low24hUsd: number | null
  rangeAdjusted: boolean
}

/**
 * CoinGecko refreshes `current_price` more often than `high_24h` / `low_24h`, so a fresh price can sit
 * outside a stale 24h range. Widen the range so it always contains the live price. Missing bounds stay
 * `null` (never fabricated) and an inverted range is reordered.
 */
export function reconcileDailyRange(
  priceUsd: number | null,
  high24hUsd: number | null,
  low24hUsd: number | null,
): ReconciledDailyRange {
  let high = high24hUsd
  let low = low24hUsd
  let rangeAdjusted = false

  if (high !== null && low !== null && high < low) {
    ;[high, low] = [low, high]
    rangeAdjusted = true
  }
  if (priceUsd !== null) {
    if (high !== null && priceUsd > high) {
      high = priceUsd
      rangeAdjusted = true
    }
    if (low !== null && priceUsd < low) {
      low = priceUsd
      rangeAdjusted = true
    }
  }

  return { high24hUsd: high, low24hUsd: low, rangeAdjusted }
}

/** Parse an ISO-8601 timestamp (CoinGecko `last_updated`) into epoch milliseconds. */
export function parseIsoTimestampMs(value: unknown): number | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }
  const ms = Date.parse(value)
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

export interface ChartPricePoint {
  priceUsd: number
  timestampMs: number
}

export interface SolPriceChartData {
  changePct: number | null
  fetchedAt: number
  maxPriceUsd: number
  minPriceUsd: number
  points: ChartPricePoint[]
  timeframe: ChartTimeframe
}

export interface GlobalMarketOverview {
  activeCryptocurrencies: number | null
  btcDominancePct: number | null
  fetchedAt: number
  marketCapChange24hPct: number | null
  totalMarketCapUsd: number | null
  totalVolume24hUsd: number | null
}

export interface MarketTokenItem {
  change24hPct: number | null
  coingeckoId: string
  fetchedAt: number
  high24hUsd: number | null
  logoUrl: string | null
  low24hUsd: number | null
  marketCapRank: number | null
  marketCapUsd: number | null
  mintAddress: string | null
  name: string
  priceUsd: number | null
  priceUpdatedAt: number | null
  symbol: string
  volume24hUsd: number | null
}

export interface CoinMarketDetail {
  change24hPct: number | null
  circulatingSupply: number | null
  coingeckoId: string
  fdvUsd: number | null
  fetchedAt: number
  high24hUsd: number | null
  logoUrl: string | null
  low24hUsd: number | null
  marketCapRank: number | null
  marketCapUsd: number | null
  name: string
  priceUsd: number | null
  priceUpdatedAt: number | null
  symbol: string
  totalSupply: number | null
  verifiedMintAddress: string | null
  volume24hUsd: number | null
}

interface ProxyErrorBody {
  error?: unknown
  message?: unknown
}

interface CoinGeckoMarketRow {
  current_price?: unknown
  high_24h?: unknown
  id?: unknown
  image?: unknown
  last_updated?: unknown
  low_24h?: unknown
  market_cap?: unknown
  market_cap_rank?: unknown
  name?: unknown
  price_change_percentage_24h?: unknown
  symbol?: unknown
  total_volume?: unknown
}

interface CoinGeckoMarketChartResponse {
  prices?: unknown
}

interface CoinGeckoGlobalResponse {
  data?: {
    active_cryptocurrencies?: unknown
    market_cap_change_percentage_24h_usd?: unknown
    market_cap_percentage?: { btc?: unknown }
    total_market_cap?: { usd?: unknown }
    total_volume?: { usd?: unknown }
  }
}

interface CoinGeckoSearchResponse {
  coins?: {
    id?: unknown
    market_cap_rank?: unknown
    name?: unknown
    symbol?: unknown
    thumb?: unknown
  }[]
}

interface CoinGeckoCoinDetailResponse {
  id?: unknown
  image?: {
    large?: unknown
    small?: unknown
    thumb?: unknown
  }
  market_cap_rank?: unknown
  market_data?: {
    circulating_supply?: unknown
    current_price?: { usd?: unknown }
    fully_diluted_valuation?: { usd?: unknown }
    high_24h?: { usd?: unknown }
    last_updated?: unknown
    low_24h?: { usd?: unknown }
    market_cap?: { usd?: unknown }
    price_change_percentage_24h?: unknown
    total_supply?: unknown
    total_volume?: { usd?: unknown }
  }
  name?: unknown
  platforms?: Record<string, unknown>
  symbol?: unknown
}

const DEFAULT_PROXY_URL = 'http://127.0.0.1:8787'
const REQUEST_TIMEOUT_MS = 12_000

function isLoopbackProxyUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1'
  } catch {
    return url.includes('127.0.0.1') || url.includes('localhost')
  }
}

export function getCoinGeckoProxyBaseUrl(override?: string): string {
  const configured = (override ?? process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL ?? '').trim().replace(/\/+$/, '')
  const isProdReactNative = typeof __DEV__ !== 'undefined' && !__DEV__

  if (configured) {
    if (isProdReactNative && !override && (!configured.startsWith('https://') || isLoopbackProxyUrl(configured))) {
      throw new MarketApiError(
        'API_UNAVAILABLE',
        'Invalid proxy URL',
        'Production builds require an HTTPS CoinGecko proxy URL.',
      )
    }
    return configured
  }

  if (isProdReactNative) {
    throw new MarketApiError(
      'API_UNAVAILABLE',
      'Market proxy not configured',
      'Set EXPO_PUBLIC_COINGECKO_PROXY_URL to your deployed HTTPS CoinGecko proxy origin.',
    )
  }

  return DEFAULT_PROXY_URL
}

async function fetchProxyJson<T>(
  pathWithQuery: string,
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = getCoinGeckoProxyBaseUrl(options.proxyBaseUrl)
  const url = `${baseUrl}${pathWithQuery}`
  const isLocalProxy = isLoopbackProxyUrl(baseUrl)

  const controller = new AbortController()
  let didTimeout = false
  const timeoutId = setTimeout(() => {
    didTimeout = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  const onParentAbort = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort()
    } else {
      options.signal.addEventListener('abort', onParentAbort, { once: true })
    }
  }

  let response: Response
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
  } catch (error) {
    if (didTimeout) {
      throw new MarketApiError(
        'NETWORK_ERROR',
        'Market request timed out',
        'The CoinGecko proxy request timed out. Check your connection and try again.',
      )
    }
    const detail = error instanceof Error && error.message ? ` (${error.message})` : ''
    throw new MarketApiError(
      'NETWORK_ERROR',
      'Market proxy unreachable',
      isLocalProxy
        ? `Unable to reach the local CoinGecko proxy${detail}. Start \`npm run proxy\` or set EXPO_PUBLIC_COINGECKO_PROXY_URL.`
        : `Unable to reach the CoinGecko market service${detail}. Check your internet connection and try again.`,
    )
  } finally {
    clearTimeout(timeoutId)
    options.signal?.removeEventListener('abort', onParentAbort)
  }

  let rawBody: unknown = null
  try {
    rawBody = (await response.json()) as unknown
  } catch {
    if (response.ok) {
      throw new MarketApiError(
        'UNEXPECTED_RESPONSE',
        'Unexpected API response',
        'Received malformed JSON from CoinGecko proxy.',
      )
    }
  }

  if (!response.ok) {
    const errObj = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as ProxyErrorBody
    const errCode = parseNonEmptyString(errObj.error)
    const errMsg = parseNonEmptyString(errObj.message)

    if (response.status === 503 && errCode === 'COINGECKO_KEY_NOT_CONFIGURED') {
      throw new MarketApiError(
        'API_KEY_NOT_CONFIGURED',
        'Server API key required',
        errMsg ?? 'Server CoinGecko Analyst API key is not configured.',
      )
    }
    if (response.status === 401 || response.status === 403 || errCode === 'UPSTREAM_AUTH_ERROR') {
      throw new MarketApiError(
        'UPSTREAM_AUTH_ERROR',
        'CoinGecko API auth failed',
        errMsg ?? 'CoinGecko Analyst API rejected authentication or endpoint access for this plan.',
      )
    }
    if (response.status === 429) {
      throw new MarketApiError(
        'RATE_LIMITED',
        'Rate limit reached',
        errMsg ?? 'CoinGecko Analyst API rate limit reached. Please wait a moment and retry.',
      )
    }
    if (response.status === 404) {
      throw new MarketApiError('NOT_FOUND', 'Token not found', errMsg ?? 'CoinGecko did not find this asset.')
    }
    throw new MarketApiError(
      'API_UNAVAILABLE',
      'Market service unavailable',
      errMsg ?? `CoinGecko proxy returned HTTP ${response.status}.`,
    )
  }

  if (!rawBody || typeof rawBody !== 'object') {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Unexpected API response',
      'CoinGecko proxy returned an invalid JSON payload.',
    )
  }

  return rawBody as T
}

function mapMarketRow(row: CoinGeckoMarketRow, fetchedAt: number): MarketTokenItem | null {
  const coingeckoId = parseNonEmptyString(row.id)
  const name = parseNonEmptyString(row.name)
  const symbol = parseNonEmptyString(row.symbol)
  if (!coingeckoId || (!name && !symbol)) {
    return null
  }

  const catalog = getCatalogTokenById(coingeckoId)
  const priceUsd = parseFiniteNumber(row.current_price)
  const range = reconcileDailyRange(priceUsd, parseFiniteNumber(row.high_24h), parseFiniteNumber(row.low_24h))
  return {
    change24hPct: parseFiniteNumber(row.price_change_percentage_24h),
    coingeckoId,
    fetchedAt,
    high24hUsd: range.high24hUsd,
    logoUrl: parseHttpUrl(row.image),
    low24hUsd: range.low24hUsd,
    marketCapRank: parseFiniteNumber(row.market_cap_rank),
    marketCapUsd: parseFiniteNumber(row.market_cap),
    mintAddress: catalog?.mintAddress ?? null,
    name: name ?? symbol ?? coingeckoId,
    priceUsd,
    priceUpdatedAt: parseIsoTimestampMs(row.last_updated),
    symbol: (symbol ?? name ?? coingeckoId).toUpperCase(),
    volume24hUsd: parseFiniteNumber(row.total_volume),
  }
}

/** Fetches authenticated SOL market overview (price, 24h %, 24h High/Low, market cap, volume). */
export async function fetchSolMarketDetails(
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<SolMarketDetails> {
  const rows = await fetchProxyJson<CoinGeckoMarketRow[]>(
    '/api/coingecko/coins/markets?vs_currency=usd&ids=solana&price_change_percentage=24h',
    options,
  )
  const sol = Array.isArray(rows) ? rows.find((item) => item?.id === 'solana') : undefined
  const priceUsd = parseFiniteNumber(sol?.current_price)

  if (priceUsd === null) {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Market feed incomplete',
      'CoinGecko Analyst API did not return a valid SOL price.',
    )
  }

  const range = reconcileDailyRange(priceUsd, parseFiniteNumber(sol?.high_24h), parseFiniteNumber(sol?.low_24h))

  return {
    change24hPct: parseFiniteNumber(sol?.price_change_percentage_24h),
    fetchedAt: Date.now(),
    high24hUsd: range.high24hUsd,
    low24hUsd: range.low24hUsd,
    marketCapUsd: parseFiniteNumber(sol?.market_cap),
    priceUsd,
    priceUpdatedAt: parseIsoTimestampMs(sol?.last_updated),
    rangeAdjusted: range.rangeAdjusted,
    volume24hUsd: parseFiniteNumber(sol?.total_volume),
  }
}

/** Fetches authenticated historical SOL/USD chart series for 1H, 24H, 7D, or 30D. */
export async function fetchSolPriceChart(
  timeframe: ChartTimeframe,
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<SolPriceChartData> {
  const days = timeframe === '30D' ? '30' : timeframe === '7D' ? '7' : '1'
  const query = `/api/coingecko/coins/solana/market_chart?vs_currency=usd&days=${days}`
  const response = await fetchProxyJson<CoinGeckoMarketChartResponse>(query, options)

  const rawPrices = Array.isArray(response.prices) ? response.prices : []
  let points: ChartPricePoint[] = rawPrices
    .map((entry) => {
      if (!Array.isArray(entry) || entry.length < 2) {
        return null
      }
      const timestampMs = parseFiniteNumber(entry[0])
      const priceUsd = parseFiniteNumber(entry[1])
      if (timestampMs === null || priceUsd === null) {
        return null
      }
      return { priceUsd, timestampMs }
    })
    .filter((pt): pt is ChartPricePoint => pt !== null)
    .sort((a, b) => a.timestampMs - b.timestampMs)

  if (timeframe === '1H' && points.length > 0) {
    const latestTs = points[points.length - 1]!.timestampMs
    const oneHourCutoff = latestTs - 3_600_000
    const trailingHour = points.filter((pt) => pt.timestampMs >= oneHourCutoff)
    if (trailingHour.length >= 2) {
      points = trailingHour
    }
  }

  if (points.length < 2) {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Chart data unavailable',
      `Not enough historical SOL price points were returned for ${timeframe}.`,
    )
  }

  let minPriceUsd = points[0]!.priceUsd
  let maxPriceUsd = points[0]!.priceUsd
  for (const pt of points) {
    if (pt.priceUsd < minPriceUsd) {
      minPriceUsd = pt.priceUsd
    }
    if (pt.priceUsd > maxPriceUsd) {
      maxPriceUsd = pt.priceUsd
    }
  }

  const firstPrice = points[0]!.priceUsd
  const lastPrice = points[points.length - 1]!.priceUsd
  const changePct = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : null

  return {
    changePct,
    fetchedAt: Date.now(),
    maxPriceUsd,
    minPriceUsd,
    points,
    timeframe,
  }
}

/** Fetches authenticated global market statistics from `/api/coingecko/global`. */
export async function fetchGlobalMarketOverview(
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<GlobalMarketOverview> {
  const response = await fetchProxyJson<CoinGeckoGlobalResponse>('/api/coingecko/global', options)
  const data = response.data
  if (!data || typeof data !== 'object') {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Global market stats unavailable',
      'CoinGecko global endpoint returned an unexpected format.',
    )
  }

  return {
    activeCryptocurrencies: parseFiniteNumber(data.active_cryptocurrencies),
    btcDominancePct: parseFiniteNumber(data.market_cap_percentage?.btc),
    fetchedAt: Date.now(),
    marketCapChange24hPct: parseFiniteNumber(data.market_cap_change_percentage_24h_usd),
    totalMarketCapUsd: parseFiniteNumber(data.total_market_cap?.usd),
    totalVolume24hUsd: parseFiniteNumber(data.total_volume?.usd),
  }
}

/** Fetches verified Popular Solana Tokens (SOL, USDC, BONK, JUP, RAY, PYUSD) via CoinGecko `/coins/markets`. */
export async function fetchPopularSolanaTokens(
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<MarketTokenItem[]> {
  const ids = POPULAR_SOLANA_TOKENS.map((t) => t.coingeckoId).join(',')
  const rows = await fetchProxyJson<CoinGeckoMarketRow[]>(
    `/api/coingecko/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&per_page=10&page=1&price_change_percentage=24h`,
    options,
  )
  if (!Array.isArray(rows)) {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Unexpected market list',
      'CoinGecko returned a malformed markets response.',
    )
  }

  const fetchedAt = Date.now()
  const byId = new Map<string, MarketTokenItem>()
  for (const row of rows) {
    const mapped = mapMarketRow(row, fetchedAt)
    if (mapped) {
      byId.set(mapped.coingeckoId, mapped)
    }
  }

  return POPULAR_SOLANA_TOKENS.map((catalog) => byId.get(catalog.coingeckoId)).filter((item): item is MarketTokenItem =>
    Boolean(item),
  )
}

/** Fetches top Solana ecosystem markets via CoinGecko `/coins/markets?category=solana-ecosystem`. */
export async function fetchSolanaEcosystemMarkets(
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<MarketTokenItem[]> {
  const rows = await fetchProxyJson<CoinGeckoMarketRow[]>(
    '/api/coingecko/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=50&page=1&sparkline=false&price_change_percentage=24h',
    options,
  )
  if (!Array.isArray(rows)) {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Unexpected market list',
      'CoinGecko returned an unexpected Solana ecosystem market list.',
    )
  }

  const fetchedAt = Date.now()
  return rows.map((row) => mapMarketRow(row, fetchedAt)).filter((item): item is MarketTokenItem => Boolean(item))
}

/** Searches CoinGecko tokens and enriches top matches with real `/coins/markets` quotes. */
export async function searchCoinGeckoMarkets(
  rawQuery: string,
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<MarketTokenItem[]> {
  const query = rawQuery.trim()
  if (query.length < 2) {
    return []
  }

  const searchRes = await fetchProxyJson<CoinGeckoSearchResponse>(
    `/api/coingecko/search?query=${encodeURIComponent(query)}`,
    options,
  )
  const coinIds = Array.isArray(searchRes.coins)
    ? searchRes.coins
        .map((c) => parseNonEmptyString(c.id))
        .filter((id): id is string => Boolean(id))
        .slice(0, 20)
    : []

  if (coinIds.length === 0) {
    return []
  }

  const rows = await fetchProxyJson<CoinGeckoMarketRow[]>(
    `/api/coingecko/coins/markets?vs_currency=usd&ids=${encodeURIComponent(coinIds.join(','))}&per_page=20&page=1&price_change_percentage=24h`,
    options,
  )
  if (!Array.isArray(rows)) {
    return []
  }

  const fetchedAt = Date.now()
  const mappedById = new Map<string, MarketTokenItem>()
  for (const row of rows) {
    const item = mapMarketRow(row, fetchedAt)
    if (item) {
      mappedById.set(item.coingeckoId, item)
    }
  }

  return coinIds.map((id) => mappedById.get(id)).filter((item): item is MarketTokenItem => Boolean(item))
}

/** Fetches detailed CoinGecko asset data and extracts any verified `platforms.solana` mint address. */
export async function fetchCoinMarketDetails(
  coinId: string,
  options: { fetchImpl?: typeof fetch; proxyBaseUrl?: string; signal?: AbortSignal } = {},
): Promise<CoinMarketDetail> {
  const normalizedId = coinId.trim()
  if (!normalizedId) {
    throw new MarketApiError('NOT_FOUND', 'Invalid coin', 'No CoinGecko asset ID was provided.')
  }

  const data = await fetchProxyJson<CoinGeckoCoinDetailResponse>(
    `/api/coingecko/coins/${encodeURIComponent(normalizedId)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`,
    options,
  )

  const id = parseNonEmptyString(data.id) ?? normalizedId
  const name = parseNonEmptyString(data.name)
  const symbol = parseNonEmptyString(data.symbol)
  if (!name && !symbol) {
    throw new MarketApiError(
      'UNEXPECTED_RESPONSE',
      'Unexpected coin details',
      'CoinGecko coin details omitted name and symbol.',
    )
  }

  const md = data.market_data
  const priceUsd = parseFiniteNumber(md?.current_price?.usd)
  const range = reconcileDailyRange(priceUsd, parseFiniteNumber(md?.high_24h?.usd), parseFiniteNumber(md?.low_24h?.usd))
  return {
    change24hPct: parseFiniteNumber(md?.price_change_percentage_24h),
    circulatingSupply: parseFiniteNumber(md?.circulating_supply),
    coingeckoId: id,
    fdvUsd: parseFiniteNumber(md?.fully_diluted_valuation?.usd),
    fetchedAt: Date.now(),
    high24hUsd: range.high24hUsd,
    logoUrl: parseHttpUrl(data.image?.large) ?? parseHttpUrl(data.image?.small) ?? parseHttpUrl(data.image?.thumb),
    low24hUsd: range.low24hUsd,
    marketCapRank: parseFiniteNumber(data.market_cap_rank),
    marketCapUsd: parseFiniteNumber(md?.market_cap?.usd),
    name: name ?? symbol ?? id,
    priceUsd,
    priceUpdatedAt: parseIsoTimestampMs(md?.last_updated),
    symbol: (symbol ?? name ?? id).toUpperCase(),
    totalSupply: parseFiniteNumber(md?.total_supply),
    verifiedMintAddress: resolveVerifiedSolanaMint(id, data.platforms ?? null),
    volume24hUsd: parseFiniteNumber(md?.total_volume?.usd),
  }
}
