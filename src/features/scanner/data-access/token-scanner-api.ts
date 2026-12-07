import { isAddress } from '@solana/kit'

export type TokenScanErrorCode =
  | 'API_UNAVAILABLE'
  | 'EMPTY_ADDRESS'
  | 'INVALID_ADDRESS'
  | 'NETWORK_ERROR'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UNEXPECTED_RESPONSE'

export class TokenScanError extends Error {
  constructor(
    public readonly code: TokenScanErrorCode,
    public readonly title: string,
    message: string,
  ) {
    super(message)
    this.name = 'TokenScanError'
  }
}

export interface ScannedTokenPoolTxns24h {
  buyers: number | null
  buys: number | null
  sellers: number | null
  sells: number | null
  uniqueTraders: number | null
}

export interface ScannedTokenPool {
  address: string
  createdAt?: string | null
  dex: string | null
  id: string
  name: string
  priceChange24hPct: number | null
  reserveUsd: number | null
  txns24h?: ScannedTokenPoolTxns24h | null
  volume24hUsd: number | null
}

export interface ScannedTokenResult {
  address: string
  coingeckoId: string | null
  decimals: number | null
  dexVolume24hUsd?: number | null
  fdvUsd: number | null
  fetchedAt: number
  hasMarketData: boolean
  liquidityUsd: number | null
  logoUrl: string | null
  marketCapUsd: number | null
  name: string
  priceChange24hPct: number | null
  priceUsd: number | null
  sources: string[]
  symbol: string
  topPools: ScannedTokenPool[]
  volume24hUsd: number | null
}

export interface TokenMarketSnapshot {
  fetchedAt: number
  hasMarketData: boolean
  liquidityUsd: number | null
  logoUrl: string | null
  marketCapUsd: number | null
  mintAddress: string
  name: string | null
  priceChange24hPct: number | null
  priceUsd: number | null
  symbol: string | null
  volume24hUsd: number | null
}

export interface BatchTokenMarketResult {
  fetchedAt: number
  partialError: TokenScanError | null
  snapshots: Record<string, TokenMarketSnapshot>
}

interface CoinGeckoContractResponse {
  id?: unknown
  image?: {
    large?: unknown
    small?: unknown
    thumb?: unknown
  }
  market_data?: {
    current_price?: { usd?: unknown }
    fully_diluted_valuation?: { usd?: unknown }
    market_cap?: { usd?: unknown }
    price_change_percentage_24h?: unknown
    total_volume?: { usd?: unknown }
  }
  name?: unknown
  symbol?: unknown
}

interface GeckoTerminalPoolItem {
  attributes?: {
    address?: unknown
    name?: unknown
    pool_created_at?: unknown
    price_change_percentage?: { h24?: unknown }
    reserve_in_usd?: unknown
    transactions?: {
      h24?: {
        buyers?: unknown
        buys?: unknown
        sellers?: unknown
        sells?: unknown
        unique_traders?: unknown
      }
    }
    volume_usd?: { h24?: unknown }
  }
  id?: unknown
  relationships?: {
    base_token?: { data?: { id?: unknown } }
    dex?: { data?: { id?: unknown } }
  }
  type?: unknown
}

interface GeckoTerminalTokenItem {
  attributes?: {
    address?: unknown
    coingecko_coin_id?: unknown
    decimals?: unknown
    fdv_usd?: unknown
    image_url?: unknown
    market_cap_usd?: unknown
    name?: unknown
    price_usd?: unknown
    symbol?: unknown
    total_reserve_in_usd?: unknown
    volume_usd?: { h24?: unknown }
  }
  id?: unknown
  relationships?: {
    top_pools?: { data?: { id?: unknown }[] }
  }
}

interface GeckoTerminalTokenResponse {
  data?: GeckoTerminalTokenItem
  included?: unknown
}

interface GeckoTerminalMultiTokenResponse {
  data?: GeckoTerminalTokenItem[]
  included?: unknown
}

type CoinGeckoSimplePriceBatchResponse = Record<
  string,
  {
    usd?: unknown
    usd_24h_change?: unknown
    usd_24h_vol?: unknown
    usd_market_cap?: unknown
  }
>

const REQUEST_TIMEOUT_MS = 12_000
const COINGECKO_CONTRACT_BASE = 'https://api.coingecko.com/api/v3/coins/solana/contract'
const COINGECKO_SIMPLE_PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price'
const GECKOTERMINAL_TOKEN_BASE = 'https://api.geckoterminal.com/api/v2/networks/solana/tokens'
const GECKOTERMINAL_MULTI_CHUNK_SIZE = 30
const DEFAULT_PROXY_URL = 'http://127.0.0.1:8787'

function isLoopbackProxyUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1'
  } catch {
    return url.includes('127.0.0.1') || url.includes('localhost')
  }
}

function getConfiguredProxyUrl(): string | null {
  const configured = process.env.EXPO_PUBLIC_COINGECKO_PROXY_URL?.trim()
  if (configured) {
    const normalized = configured.replace(/\/+$/, '') || null
    if (!normalized) {
      return null
    }
    if (typeof __DEV__ !== 'undefined' && !__DEV__) {
      if (!normalized.startsWith('https://') || isLoopbackProxyUrl(normalized)) {
        return null
      }
    }
    return normalized
  }
  return typeof __DEV__ !== 'undefined' && __DEV__ ? DEFAULT_PROXY_URL : null
}

async function fetchMarketWithOptionalProxy<T>(
  proxyPath: string,
  publicUrl: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  useCustomFetch?: boolean,
): Promise<T> {
  const proxyBase = !useCustomFetch ? getConfiguredProxyUrl() : null
  if (proxyBase) {
    try {
      return await fetchJsonWithTimeout<T>(`${proxyBase}${proxyPath}`, fetchImpl, signal)
    } catch (error) {
      if (signal?.aborted) {
        throw error
      }
      if (error instanceof TokenScanError && error.code === 'NOT_FOUND') {
        throw error
      }
      // Fall back cleanly to public endpoints if local proxy is stopped or unconfigured yet.
    }
  }
  return fetchJsonWithTimeout<T>(publicUrl, fetchImpl, signal)
}

export function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.length === 0) {
      return null
    }
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function parseNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

export function parseHttpUrl(value: unknown): string | null {
  const str = parseNonEmptyString(value)
  if (!str) {
    return null
  }
  return str.startsWith('https://') || str.startsWith('http://') ? str : null
}

/** Trim and validate a Solana SPL token mint address using @solana/kit. */
export function validateSolanaMintAddress(rawInput: string): string {
  const trimmed = rawInput.trim()

  if (!trimmed) {
    throw new TokenScanError('EMPTY_ADDRESS', 'Address required', 'Enter a Solana token mint address to scan.')
  }

  if (!isAddress(trimmed)) {
    throw new TokenScanError(
      'INVALID_ADDRESS',
      'Invalid Solana address',
      'Enter a valid base58-encoded Solana mint address.',
    )
  }

  return trimmed
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  requestInit?: RequestInit,
): Promise<T> {
  const controller = new AbortController()
  let didTimeout = false
  const timeoutId = setTimeout(() => {
    didTimeout = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  const onParentAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) {
      controller.abort()
    } else {
      signal.addEventListener('abort', onParentAbort, { once: true })
    }
  }

  let response: Response
  try {
    response = await fetchImpl(url, {
      ...requestInit,
      headers: {
        Accept: 'application/json',
        ...requestInit?.headers,
      },
      signal: controller.signal,
    })
  } catch (error) {
    if (didTimeout) {
      throw new TokenScanError(
        'NETWORK_ERROR',
        'Request timed out',
        'The market data request timed out. Check your connection and try again.',
      )
    }
    throw new TokenScanError(
      'NETWORK_ERROR',
      'Network connection failed',
      error instanceof Error && error.message
        ? `Unable to reach market data APIs (${error.message}).`
        : 'Unable to reach market data APIs. Check your internet connection.',
    )
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', onParentAbort)
  }

  if (response.status === 404) {
    throw new TokenScanError('NOT_FOUND', 'Token not found', 'No market listing found for this Solana token address.')
  }

  if (response.status === 429) {
    throw new TokenScanError(
      'RATE_LIMITED',
      'Rate limit exceeded',
      'CoinGecko public API rate limit reached. Please wait a moment and try again.',
    )
  }

  if (!response.ok) {
    throw new TokenScanError(
      'API_UNAVAILABLE',
      'API unavailable',
      `Market data service returned HTTP ${response.status}.`,
    )
  }

  try {
    const json = (await response.json()) as unknown
    if (!json || typeof json !== 'object') {
      throw new Error('Response body is not an object.')
    }
    return json as T
  } catch {
    throw new TokenScanError(
      'UNEXPECTED_RESPONSE',
      'Unexpected API response',
      'Received malformed JSON from the market data service.',
    )
  }
}

async function fetchCoinGeckoContract(
  mintAddress: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  useCustomFetch?: boolean,
) {
  const encodedMint = encodeURIComponent(mintAddress)
  const url = `${COINGECKO_CONTRACT_BASE}/${encodedMint}`
  const data = await fetchMarketWithOptionalProxy<CoinGeckoContractResponse>(
    `/api/coingecko/coins/solana/contract/${encodedMint}`,
    url,
    fetchImpl,
    signal,
    useCustomFetch,
  )
  const name = parseNonEmptyString(data.name)
  const symbol = parseNonEmptyString(data.symbol)

  if (!name && !symbol) {
    throw new TokenScanError(
      'UNEXPECTED_RESPONSE',
      'Unexpected API response',
      'CoinGecko response did not include token name or symbol.',
    )
  }

  return {
    coingeckoId: parseNonEmptyString(data.id),
    fdvUsd: parseFiniteNumber(data.market_data?.fully_diluted_valuation?.usd),
    logoUrl: parseHttpUrl(data.image?.large) ?? parseHttpUrl(data.image?.small) ?? parseHttpUrl(data.image?.thumb),
    marketCapUsd: parseFiniteNumber(data.market_data?.market_cap?.usd),
    name: name ?? symbol ?? mintAddress,
    priceChange24hPct: parseFiniteNumber(data.market_data?.price_change_percentage_24h),
    priceUsd: parseFiniteNumber(data.market_data?.current_price?.usd),
    symbol: (symbol ?? name ?? 'UNKNOWN').toUpperCase(),
    volume24hUsd: parseFiniteNumber(data.market_data?.total_volume?.usd),
  }
}

async function fetchGeckoTerminalToken(
  mintAddress: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  useCustomFetch?: boolean,
) {
  const encodedMint = encodeURIComponent(mintAddress)
  const url = `${GECKOTERMINAL_TOKEN_BASE}/${encodedMint}?include=top_pools`
  const data = await fetchMarketWithOptionalProxy<GeckoTerminalTokenResponse>(
    `/api/coingecko/onchain/networks/solana/tokens/${encodedMint}?include=top_pools`,
    url,
    fetchImpl,
    signal,
    useCustomFetch,
  )
  const attrs = data.data?.attributes

  if (!attrs || typeof attrs !== 'object') {
    throw new TokenScanError(
      'UNEXPECTED_RESPONSE',
      'Unexpected API response',
      'Onchain token response did not include token attributes.',
    )
  }

  const name = parseNonEmptyString(attrs.name)
  const symbol = parseNonEmptyString(attrs.symbol)

  if (!name && !symbol) {
    throw new TokenScanError(
      'UNEXPECTED_RESPONSE',
      'Unexpected API response',
      'Onchain token response did not include token name or symbol.',
    )
  }

  const includedList = Array.isArray(data.included) ? (data.included as GeckoTerminalPoolItem[]) : []
  const poolItems = includedList.filter((item) => item && item.type === 'pool' && item.attributes).slice(0, 3)
  const expectedTokenId = `solana_${mintAddress}`
  const primaryPool = poolItems[0]
  const primaryBaseTokenId = parseNonEmptyString(primaryPool?.relationships?.base_token?.data?.id)
  const primaryPoolMatchesBase = !primaryBaseTokenId || primaryBaseTokenId === expectedTokenId

  const topPools: ScannedTokenPool[] = poolItems.map((pool, index) => {
    const h24Txns = pool.attributes?.transactions?.h24
    const parsedTxns =
      h24Txns && typeof h24Txns === 'object'
        ? {
            buyers: parseFiniteNumber(h24Txns.buyers),
            buys: parseFiniteNumber(h24Txns.buys),
            sellers: parseFiniteNumber(h24Txns.sellers),
            sells: parseFiniteNumber(h24Txns.sells),
            uniqueTraders: parseFiniteNumber(h24Txns.unique_traders),
          }
        : null

    return {
      address: parseNonEmptyString(pool.attributes?.address) ?? '',
      createdAt: parseNonEmptyString(pool.attributes?.pool_created_at),
      dex: parseNonEmptyString(pool.relationships?.dex?.data?.id),
      id: parseNonEmptyString(pool.id) ?? `pool-${index}`,
      name: parseNonEmptyString(pool.attributes?.name) ?? 'Liquidity Pool',
      priceChange24hPct: parseFiniteNumber(pool.attributes?.price_change_percentage?.h24),
      reserveUsd: parseFiniteNumber(pool.attributes?.reserve_in_usd),
      txns24h: parsedTxns,
      volume24hUsd: parseFiniteNumber(pool.attributes?.volume_usd?.h24),
    }
  })

  return {
    coingeckoId: parseNonEmptyString(attrs.coingecko_coin_id),
    decimals: parseFiniteNumber(attrs.decimals),
    fdvUsd: parseFiniteNumber(attrs.fdv_usd),
    liquidityUsd: parseFiniteNumber(attrs.total_reserve_in_usd),
    logoUrl: parseHttpUrl(attrs.image_url),
    marketCapUsd: parseFiniteNumber(attrs.market_cap_usd),
    name: name ?? symbol ?? mintAddress,
    priceChange24hPct: primaryPoolMatchesBase ? (topPools[0]?.priceChange24hPct ?? null) : null,
    priceUsd: parseFiniteNumber(attrs.price_usd),
    symbol: (symbol ?? name ?? 'UNKNOWN').toUpperCase(),
    topPools,
    volume24hUsd: parseFiniteNumber(attrs.volume_usd?.h24),
  }
}

export function toTokenScanError(reason: unknown): TokenScanError {
  if (reason instanceof TokenScanError) {
    return reason
  }
  return new TokenScanError(
    'API_UNAVAILABLE',
    'Scan failed',
    reason instanceof Error ? reason.message : 'Unable to complete token scan.',
  )
}

export function pickHigherPriorityError(errors: TokenScanError[]): TokenScanError {
  const priority: TokenScanErrorCode[] = [
    'RATE_LIMITED',
    'NETWORK_ERROR',
    'API_UNAVAILABLE',
    'UNEXPECTED_RESPONSE',
    'NOT_FOUND',
  ]

  for (const code of priority) {
    const match = errors.find((error) => error.code === code)
    if (match) {
      return match
    }
  }

  return errors[0] ?? new TokenScanError('API_UNAVAILABLE', 'API unavailable', 'Unable to fetch token data.')
}

/**
 * Fetch real Solana token identity, market metrics, and DEX pool liquidity from CoinGecko
 * public endpoints without fabricating missing values.
 */
export async function scanSolanaToken(
  rawInput: string,
  options: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<ScannedTokenResult> {
  const mintAddress = validateSolanaMintAddress(rawInput)
  const fetchImpl = options.fetchImpl ?? fetch

  const useCustomFetch = Boolean(options.fetchImpl)
  const [cgResult, gtResult] = await Promise.allSettled([
    fetchCoinGeckoContract(mintAddress, fetchImpl, options.signal, useCustomFetch),
    fetchGeckoTerminalToken(mintAddress, fetchImpl, options.signal, useCustomFetch),
  ])

  const cg = cgResult.status === 'fulfilled' ? cgResult.value : null
  const gt = gtResult.status === 'fulfilled' ? gtResult.value : null

  if (!cg && !gt) {
    const errors: TokenScanError[] = []
    if (cgResult.status === 'rejected') {
      errors.push(toTokenScanError(cgResult.reason))
    }
    if (gtResult.status === 'rejected') {
      errors.push(toTokenScanError(gtResult.reason))
    }
    throw pickHigherPriorityError(errors)
  }

  const priceUsd = cg?.priceUsd ?? gt?.priceUsd ?? null
  const marketCapUsd = cg?.marketCapUsd ?? gt?.marketCapUsd ?? null
  const volume24hUsd = cg?.volume24hUsd ?? gt?.volume24hUsd ?? null
  const priceChange24hPct = cg?.priceChange24hPct ?? gt?.priceChange24hPct ?? null
  const liquidityUsd = gt?.liquidityUsd ?? null
  const fdvUsd = cg?.fdvUsd ?? gt?.fdvUsd ?? null
  const sources: string[] = []

  if (cg) {
    sources.push('CoinGecko')
  }
  if (gt) {
    sources.push('CoinGecko Onchain')
  }

  return {
    address: mintAddress,
    coingeckoId: cg?.coingeckoId ?? gt?.coingeckoId ?? null,
    decimals: gt?.decimals ?? null,
    dexVolume24hUsd: gt?.volume24hUsd ?? null,
    fdvUsd,
    fetchedAt: Date.now(),
    hasMarketData:
      priceUsd !== null ||
      marketCapUsd !== null ||
      volume24hUsd !== null ||
      priceChange24hPct !== null ||
      liquidityUsd !== null,
    liquidityUsd,
    logoUrl: cg?.logoUrl ?? gt?.logoUrl ?? null,
    marketCapUsd,
    name: cg?.name ?? gt?.name ?? mintAddress,
    priceChange24hPct,
    priceUsd,
    sources,
    symbol: cg?.symbol ?? gt?.symbol ?? 'UNKNOWN',
    topPools: gt?.topPools ?? [],
    volume24hUsd,
  }
}

/**
 * Fetch batched live market snapshots for Watchlist mint addresses using GeckoTerminal multi-token
 * and CoinGecko simple/price endpoints without inventing missing fields.
 */
export async function fetchSolanaTokensMarketBatch(
  mintAddresses: string[],
  options: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<BatchTokenMarketResult> {
  const uniqueAddresses = Array.from(new Set(mintAddresses.map((addr) => validateSolanaMintAddress(addr))))

  if (uniqueAddresses.length === 0) {
    return {
      fetchedAt: Date.now(),
      partialError: null,
      snapshots: {},
    }
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const gtTokensByAddress = new Map<string, { coingeckoId: string | null; item: GeckoTerminalTokenItem }>()
  const poolsById = new Map<string, GeckoTerminalPoolItem>()

  const useCustomFetch = Boolean(options.fetchImpl)
  for (let i = 0; i < uniqueAddresses.length; i += GECKOTERMINAL_MULTI_CHUNK_SIZE) {
    const chunk = uniqueAddresses.slice(i, i + GECKOTERMINAL_MULTI_CHUNK_SIZE)
    const encodedChunk = chunk.map((addr) => encodeURIComponent(addr)).join(',')
    const url = `${GECKOTERMINAL_TOKEN_BASE}/multi/${encodedChunk}?include=top_pools`
    const response = await fetchMarketWithOptionalProxy<GeckoTerminalMultiTokenResponse>(
      `/api/coingecko/onchain/networks/solana/tokens/multi/${encodedChunk}?include=top_pools`,
      url,
      fetchImpl,
      options.signal,
      useCustomFetch,
    )

    if (!Array.isArray(response.data)) {
      throw new TokenScanError(
        'UNEXPECTED_RESPONSE',
        'Unexpected API response',
        'Onchain batch token response did not include a token list.',
      )
    }

    const includedList = Array.isArray(response.included) ? (response.included as GeckoTerminalPoolItem[]) : []
    for (const pool of includedList) {
      const poolId = parseNonEmptyString(pool?.id)
      if (poolId && pool.type === 'pool' && pool.attributes) {
        poolsById.set(poolId, pool)
      }
    }

    for (const tokenItem of response.data) {
      const addr = parseNonEmptyString(tokenItem?.attributes?.address)
      if (addr) {
        gtTokensByAddress.set(addr, {
          coingeckoId: parseNonEmptyString(tokenItem.attributes?.coingecko_coin_id),
          item: tokenItem,
        })
      }
    }
  }

  const coingeckoIds = Array.from(
    new Set(
      Array.from(gtTokensByAddress.values())
        .map((entry) => entry.coingeckoId)
        .filter((id): id is string => Boolean(id)),
    ),
  )

  let cgPrices: CoinGeckoSimplePriceBatchResponse = {}
  let partialError: TokenScanError | null = null

  if (coingeckoIds.length > 0) {
    try {
      const encodedIds = encodeURIComponent(coingeckoIds.join(','))
      const query = `?ids=${encodedIds}&vs_currencies=usd&include_24hr_change=true&include_market_cap=true&include_24hr_vol=true`
      const url = `${COINGECKO_SIMPLE_PRICE_URL}${query}`
      cgPrices = await fetchMarketWithOptionalProxy<CoinGeckoSimplePriceBatchResponse>(
        `/api/coingecko/simple/price${query}`,
        url,
        fetchImpl,
        options.signal,
        useCustomFetch,
      )
    } catch (error) {
      if (options.signal?.aborted) {
        throw error
      }
      partialError = toTokenScanError(error)
    }
  }

  const fetchedAt = Date.now()
  const snapshots: Record<string, TokenMarketSnapshot> = {}

  for (const mintAddress of uniqueAddresses) {
    const gtEntry = gtTokensByAddress.get(mintAddress)
    const attrs = gtEntry?.item.attributes
    const cgEntry = gtEntry?.coingeckoId ? cgPrices[gtEntry.coingeckoId] : undefined

    const topPoolId = parseNonEmptyString(gtEntry?.item.relationships?.top_pools?.data?.[0]?.id)
    const topPool = topPoolId ? poolsById.get(topPoolId) : undefined
    const topPoolBaseId = parseNonEmptyString(topPool?.relationships?.base_token?.data?.id)
    const topPoolMatchesBase = !topPoolBaseId || topPoolBaseId === `solana_${mintAddress}`
    const poolChange24h = topPoolMatchesBase
      ? parseFiniteNumber(topPool?.attributes?.price_change_percentage?.h24)
      : null

    const priceUsd = parseFiniteNumber(cgEntry?.usd) ?? parseFiniteNumber(attrs?.price_usd) ?? null
    const marketCapUsd = parseFiniteNumber(cgEntry?.usd_market_cap) ?? parseFiniteNumber(attrs?.market_cap_usd) ?? null
    const volume24hUsd = parseFiniteNumber(cgEntry?.usd_24h_vol) ?? parseFiniteNumber(attrs?.volume_usd?.h24) ?? null
    const priceChange24hPct = parseFiniteNumber(cgEntry?.usd_24h_change) ?? poolChange24h ?? null
    const liquidityUsd = parseFiniteNumber(attrs?.total_reserve_in_usd) ?? null
    const rawSymbol = parseNonEmptyString(attrs?.symbol)

    snapshots[mintAddress] = {
      fetchedAt,
      hasMarketData:
        priceUsd !== null ||
        marketCapUsd !== null ||
        volume24hUsd !== null ||
        priceChange24hPct !== null ||
        liquidityUsd !== null,
      liquidityUsd,
      logoUrl: parseHttpUrl(attrs?.image_url),
      marketCapUsd,
      mintAddress,
      name: parseNonEmptyString(attrs?.name),
      priceChange24hPct,
      priceUsd,
      symbol: rawSymbol ? rawSymbol.toUpperCase() : null,
      volume24hUsd,
    }
  }

  return {
    fetchedAt,
    partialError,
    snapshots,
  }
}
