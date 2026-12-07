import {
  fetchJsonWithTimeout,
  parseFiniteNumber,
  parseHttpUrl,
  parseNonEmptyString,
  pickHigherPriorityError,
  scanSolanaToken,
  TokenScanError,
  toTokenScanError,
  validateSolanaMintAddress,
  type ScannedTokenPool,
  type ScannedTokenResult,
} from '@/features/scanner/data-access/token-scanner-api'

export type RiskSignalStatus = 'CRITICAL' | 'PASS' | 'UNKNOWN' | 'WARN'

export type RiskSourceFetchStatus =
  'network_error' | 'not_found' | 'ok' | 'rate_limited' | 'stale' | 'unavailable' | 'unexpected_response'

export interface RiskSignalField<T> {
  reason: string
  source: string | null
  status: RiskSignalStatus
  value: T | null
}

export interface RiskSourceDiagnostic {
  errorMessage: string | null
  status: RiskSourceFetchStatus
}

export interface Token2022ExtensionsInfo {
  confidentialTransferAuthority: string | null
  defaultAccountState: string | null
  extensionNames: string[]
  metadataUpdateAuthority: string | null
  mintCloseAuthority: string | null
  nonTransferable: boolean
  permanentDelegate: string | null
  transferFeeBps: number | null
  transferFeeConfigAuthority: string | null
  transferFeeMaxAmount: string | null
  transferHookAuthority: string | null
  transferHookProgramId: string | null
}

export interface TokenSupplyInfo {
  circulatingSupply: number | null
  decimals: number
  rawSupply: string
  uiSupply: number | null
}

export interface PoolConcentrationInfo {
  count: number
  topPoolSharePct: number | null
  topPools: ScannedTokenPool[]
}

export interface TradingActivity24hInfo {
  buyRatioPct: number | null
  buyVolumeUsd: number | null
  buyers: number | null
  buys: number | null
  dexVolume24hUsd?: number | null
  organicScore: number | null
  organicScoreLabel: string | null
  sellVolumeUsd: number | null
  sellers: number | null
  sells: number | null
  uniqueTraders: number | null
  volumeToLiquidityRatio: number | null
}

export interface TokenVerificationInfo {
  tags: string[]
  verified: boolean
}

export interface TokenAgeInfo {
  ageDays: number
  iso: string
}

export interface RawTokenRiskSignals {
  age: {
    firstPoolCreatedAt: RiskSignalField<TokenAgeInfo>
  }
  coverage: {
    availableSignals: number
    percentage: number
    totalSignals: number
  }
  fetchedAt: number
  fromCache: boolean
  holders: {
    devBalancePct: RiskSignalField<number>
    devMints: number | null
    holderCount: RiskSignalField<number>
    isVerified: RiskSignalField<TokenVerificationInfo>
    topHoldersPct: RiskSignalField<number>
  }
  identity: {
    decimals: number | null
    logoUrl: string | null
    name: string | null
    symbol: string | null
  }
  market: {
    fdvUsd: number | null
    liquidity: RiskSignalField<number>
    marketCapUsd: RiskSignalField<number>
    pools: RiskSignalField<PoolConcentrationInfo>
    priceChange24hPct: number | null
    priceUsd: number | null
    tradingActivity24h: RiskSignalField<TradingActivity24hInfo>
    volume24hUsd: RiskSignalField<number>
  }
  mintAddress: string
  onChain: {
    exists: boolean | null
    freezeAuthority: RiskSignalField<string | null>
    isInitialized: boolean | null
    mintAuthority: RiskSignalField<string | null>
    supply: RiskSignalField<TokenSupplyInfo>
    token2022Extensions: RiskSignalField<Token2022ExtensionsInfo>
    tokenProgram: 'other' | 'spl-token' | 'spl-token-2022' | null
  }
  rpcEndpoint: string
  sourceStatuses: {
    jupiter: RiskSourceDiagnostic
    marketData: RiskSourceDiagnostic
    rugCheck: RiskSourceDiagnostic
    solanaRpc: RiskSourceDiagnostic
  }
  supplemental: {
    detectedAt: string | null
    isStale: boolean
    lpLockedPct: RiskSignalField<number>
    mutableMetadata: RiskSignalField<boolean>
  }
}

export interface FetchTokenRiskSignalsOptions {
  bypassCache?: boolean
  customMainnetRpcUrl?: string | null
  fetchImpl?: typeof fetch
  nowMs?: number
  rugCheckStaleAfterMs?: number
  signal?: AbortSignal
}

export const DEFAULT_MAINNET_RPC_URL = 'https://api.mainnet-beta.solana.com'
const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const SPL_TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const JUPITER_TOKEN_SEARCH_BASE = 'https://lite-api.jup.ag/tokens/v2/search?query='
const RUGCHECK_REPORT_BASE = 'https://api.rugcheck.xyz/v1/tokens'
const DEFAULT_CACHE_TTL_MS = 60_000
const DEFAULT_RUGCHECK_STALE_MS = 90 * 24 * 60 * 60 * 1000
const MS_PER_DAY = 24 * 60 * 60 * 1000

interface CacheEntry {
  data: RawTokenRiskSignals
  expiresAt: number
}

const riskSignalCache = new Map<string, CacheEntry>()
const inFlightRiskRequests = new Map<string, Promise<RawTokenRiskSignals>>()

/** Clear in-memory Phase 5.2 risk signal cache (useful for manual hard resets or unit tests). */
export function clearRiskDataCache() {
  riskSignalCache.clear()
  inFlightRiskRequests.clear()
}

/** Resolve a Mainnet-only RPC endpoint, never falling back to Devnet or Testnet URLs. */
export function resolveMainnetRpcUrl(customMainnetUrl?: string | null): string {
  const candidate = parseHttpUrl(customMainnetUrl)
  if (!candidate) {
    return DEFAULT_MAINNET_RPC_URL
  }
  const lower = candidate.toLowerCase()
  if (
    lower.includes('devnet') ||
    lower.includes('testnet') ||
    lower.includes('localhost') ||
    lower.includes('127.0.0.1')
  ) {
    return DEFAULT_MAINNET_RPC_URL
  }
  return candidate
}

function unknownSignal<T>(reason: string, source: string | null = null): RiskSignalField<T> {
  return {
    reason,
    source,
    status: 'UNKNOWN',
    value: null,
  }
}

function mapErrorToSourceStatus(error: TokenScanError): RiskSourceDiagnostic {
  switch (error.code) {
    case 'NOT_FOUND':
      return { errorMessage: error.message, status: 'not_found' }
    case 'RATE_LIMITED':
      return { errorMessage: error.message, status: 'rate_limited' }
    case 'NETWORK_ERROR':
      return { errorMessage: error.message, status: 'network_error' }
    case 'UNEXPECTED_RESPONSE':
      return { errorMessage: error.message, status: 'unexpected_response' }
    default:
      return { errorMessage: error.message, status: 'unavailable' }
  }
}

function parseRawSupplyToUiAmount(rawSupply: string, decimals: number): number | null {
  if (!/^\d+$/.test(rawSupply) || !Number.isInteger(decimals) || decimals < 0) {
    return null
  }
  if (decimals === 0) {
    const val = Number(rawSupply)
    return Number.isFinite(val) ? val : null
  }
  const padded = rawSupply.padStart(decimals + 1, '0')
  const splitIdx = padded.length - decimals
  const decimalStr = `${padded.slice(0, splitIdx)}.${padded.slice(splitIdx)}`
  const parsed = Number(decimalStr)
  return Number.isFinite(parsed) ? parsed : null
}

interface SolanaRpcGetAccountInfoResponse {
  error?: {
    code?: unknown
    message?: unknown
  }
  result?: {
    value?: {
      data?: {
        parsed?: {
          info?: {
            decimals?: unknown
            extensions?: {
              extension?: unknown
              state?: Record<string, unknown>
            }[]
            freezeAuthority?: unknown
            isInitialized?: unknown
            mintAuthority?: unknown
            supply?: unknown
          }
          type?: unknown
        }
        program?: unknown
      }
      owner?: unknown
    } | null
  }
}

interface ParsedOnChainMintResult {
  decimals: number | null
  exists: boolean
  extensions: Token2022ExtensionsInfo
  freezeAuthority: string | null
  isInitialized: boolean | null
  isMintAccount: boolean
  mintAuthority: string | null
  rawSupply: string | null
  tokenProgram: 'other' | 'spl-token' | 'spl-token-2022' | null
  uiSupply: number | null
}

function parseToken2022Extensions(rawExtensions: unknown): Token2022ExtensionsInfo {
  const info: Token2022ExtensionsInfo = {
    confidentialTransferAuthority: null,
    defaultAccountState: null,
    extensionNames: [],
    metadataUpdateAuthority: null,
    mintCloseAuthority: null,
    nonTransferable: false,
    permanentDelegate: null,
    transferFeeBps: null,
    transferFeeConfigAuthority: null,
    transferFeeMaxAmount: null,
    transferHookAuthority: null,
    transferHookProgramId: null,
  }

  if (!Array.isArray(rawExtensions)) {
    return info
  }

  for (const entry of rawExtensions) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const extObj = entry as { extension?: unknown; state?: Record<string, unknown> }
    const extName = parseNonEmptyString(extObj.extension)
    if (!extName) {
      continue
    }
    info.extensionNames.push(extName)
    const state = extObj.state ?? {}

    switch (extName) {
      case 'permanentDelegate':
        info.permanentDelegate = parseNonEmptyString(state.delegate)
        break
      case 'mintCloseAuthority':
        info.mintCloseAuthority = parseNonEmptyString(state.closeAuthority)
        break
      case 'nonTransferable':
        info.nonTransferable = true
        break
      case 'defaultAccountState':
        info.defaultAccountState = parseNonEmptyString(state.state)
        break
      case 'confidentialTransferMint':
        info.confidentialTransferAuthority = parseNonEmptyString(state.authority)
        break
      case 'transferHook':
        info.transferHookAuthority = parseNonEmptyString(state.authority)
        info.transferHookProgramId = parseNonEmptyString(state.programId)
        break
      case 'tokenMetadata':
        info.metadataUpdateAuthority = parseNonEmptyString(state.updateAuthority)
        break
      case 'transferFeeConfig': {
        info.transferFeeConfigAuthority = parseNonEmptyString(state.transferFeeConfigAuthority)
        const newerFee = (state.newerTransferFee ?? state.olderTransferFee) as Record<string, unknown> | undefined
        info.transferFeeBps = parseFiniteNumber(newerFee?.transferFeeBasisPoints)
        info.transferFeeMaxAmount =
          newerFee?.maximumFee !== undefined && newerFee?.maximumFee !== null ? String(newerFee.maximumFee) : null
        break
      }
      default:
        break
    }
  }

  return info
}

async function fetchMainnetMintAccount(
  mintAddress: string,
  rpcUrl: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<ParsedOnChainMintResult> {
  const payload = await fetchJsonWithTimeout<SolanaRpcGetAccountInfoResponse>(rpcUrl, fetchImpl, signal, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'getAccountInfo',
      params: [mintAddress, { encoding: 'jsonParsed' }],
    }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })

  if (payload.error) {
    const rpcCode = parseFiniteNumber(payload.error.code)
    const rpcMsg = parseNonEmptyString(payload.error.message) ?? 'Solana RPC returned an error.'
    if (rpcCode === 429) {
      throw new TokenScanError('RATE_LIMITED', 'RPC rate limited', rpcMsg)
    }
    throw new TokenScanError('API_UNAVAILABLE', 'RPC unavailable', rpcMsg)
  }

  if (!payload.result || !('value' in payload.result)) {
    throw new TokenScanError(
      'UNEXPECTED_RESPONSE',
      'Unexpected RPC response',
      'Mainnet RPC getAccountInfo response was missing result.value.',
    )
  }

  const account = payload.result.value
  if (!account) {
    return {
      decimals: null,
      exists: false,
      extensions: parseToken2022Extensions(undefined),
      freezeAuthority: null,
      isInitialized: null,
      isMintAccount: false,
      mintAuthority: null,
      rawSupply: null,
      tokenProgram: null,
      uiSupply: null,
    }
  }

  const owner = parseNonEmptyString(account.owner)
  const tokenProgram: ParsedOnChainMintResult['tokenProgram'] =
    owner === SPL_TOKEN_PROGRAM_ID ? 'spl-token' : owner === SPL_TOKEN_2022_PROGRAM_ID ? 'spl-token-2022' : 'other'

  const parsed = account.data?.parsed
  const parsedType = parseNonEmptyString(parsed?.type)
  const info = parsed?.info

  if (parsedType !== 'mint' || !info || typeof info !== 'object') {
    return {
      decimals: null,
      exists: true,
      extensions: parseToken2022Extensions(undefined),
      freezeAuthority: null,
      isInitialized: null,
      isMintAccount: false,
      mintAuthority: null,
      rawSupply: null,
      tokenProgram,
      uiSupply: null,
    }
  }

  const decimals = parseFiniteNumber(info.decimals)
  const rawSupply = parseNonEmptyString(info.supply)
  const uiSupply = rawSupply && decimals !== null ? parseRawSupplyToUiAmount(rawSupply, decimals) : null

  return {
    decimals,
    exists: true,
    extensions: parseToken2022Extensions(info.extensions),
    freezeAuthority: parseNonEmptyString(info.freezeAuthority),
    isInitialized: typeof info.isInitialized === 'boolean' ? info.isInitialized : null,
    isMintAccount: true,
    mintAuthority: parseNonEmptyString(info.mintAuthority),
    rawSupply,
    tokenProgram,
    uiSupply,
  }
}

interface JupiterStatsWindow {
  buyOrganicVolume?: unknown
  buyVolume?: unknown
  numBuys?: unknown
  numNetBuyers?: unknown
  numOrganicBuyers?: unknown
  numSells?: unknown
  numTraders?: unknown
  sellOrganicVolume?: unknown
  sellVolume?: unknown
}

interface JupiterTokenSearchItem {
  audit?: {
    devBalancePercentage?: unknown
    devMints?: unknown
    freezeAuthorityDisabled?: unknown
    mintAuthorityDisabled?: unknown
    topHoldersPercentage?: unknown
  }
  circSupply?: unknown
  decimals?: unknown
  firstPool?: {
    createdAt?: unknown
  }
  holderCount?: unknown
  icon?: unknown
  id?: unknown
  isVerified?: unknown
  liquidity?: unknown
  name?: unknown
  organicScore?: unknown
  organicScoreLabel?: unknown
  stats24h?: JupiterStatsWindow
  symbol?: unknown
  tags?: unknown
  totalSupply?: unknown
}

interface ParsedJupiterResult {
  circSupply: number | null
  decimals: number | null
  devBalancePct: number | null
  devMints: number | null
  firstPoolCreatedAt: string | null
  holderCount: number | null
  iconUrl: string | null
  isVerified: boolean | null
  liquidityUsd: number | null
  name: string | null
  organicScore: number | null
  organicScoreLabel: string | null
  stats24h: {
    buyVolumeUsd: number | null
    numBuys: number | null
    numSells: number | null
    numTraders: number | null
    sellVolumeUsd: number | null
  } | null
  symbol: string | null
  tags: string[]
  topHoldersPct: number | null
}

async function fetchJupiterTokenAudit(
  mintAddress: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<ParsedJupiterResult | null> {
  const url = `${JUPITER_TOKEN_SEARCH_BASE}${encodeURIComponent(mintAddress)}`
  const items = await fetchJsonWithTimeout<JupiterTokenSearchItem[]>(url, fetchImpl, signal)

  if (!Array.isArray(items)) {
    throw new TokenScanError(
      'UNEXPECTED_RESPONSE',
      'Unexpected Jupiter response',
      'Jupiter token search did not return an array.',
    )
  }

  const match = items.find((item) => item && parseNonEmptyString(item.id) === mintAddress)
  if (!match) {
    return null
  }

  const tags = Array.isArray(match.tags)
    ? match.tags.map((tag) => parseNonEmptyString(tag)).filter((tag): tag is string => Boolean(tag))
    : []

  const s24 = match.stats24h

  return {
    circSupply: parseFiniteNumber(match.circSupply),
    decimals: parseFiniteNumber(match.decimals),
    devBalancePct: parseFiniteNumber(match.audit?.devBalancePercentage),
    devMints: parseFiniteNumber(match.audit?.devMints),
    firstPoolCreatedAt: parseNonEmptyString(match.firstPool?.createdAt),
    holderCount: parseFiniteNumber(match.holderCount),
    iconUrl: parseHttpUrl(match.icon),
    isVerified: typeof match.isVerified === 'boolean' ? match.isVerified : null,
    liquidityUsd: parseFiniteNumber(match.liquidity),
    name: parseNonEmptyString(match.name),
    organicScore: parseFiniteNumber(match.organicScore),
    organicScoreLabel: parseNonEmptyString(match.organicScoreLabel),
    stats24h:
      s24 && typeof s24 === 'object'
        ? {
            buyVolumeUsd: parseFiniteNumber(s24.buyVolume),
            numBuys: parseFiniteNumber(s24.numBuys),
            numSells: parseFiniteNumber(s24.numSells),
            numTraders: parseFiniteNumber(s24.numTraders),
            sellVolumeUsd: parseFiniteNumber(s24.sellVolume),
          }
        : null,
    symbol: parseNonEmptyString(match.symbol)?.toUpperCase() ?? null,
    tags,
    topHoldersPct: parseFiniteNumber(match.audit?.topHoldersPercentage),
  }
}

interface RugCheckReportResponse {
  detectedAt?: unknown
  markets?: {
    lp?: {
      baseUSD?: unknown
      lpLockedPct?: unknown
      quoteUSD?: unknown
    }
  }[]
  tokenMeta?: {
    mutable?: unknown
  }
}

interface ParsedRugCheckResult {
  detectedAt: string | null
  isStale: boolean
  lpLockedPct: number | null
  mutableMetadata: boolean | null
}

async function fetchRugCheckOptional(
  mintAddress: string,
  fetchImpl: typeof fetch,
  nowMs: number,
  staleAfterMs: number,
  signal?: AbortSignal,
): Promise<ParsedRugCheckResult | null> {
  const url = `${RUGCHECK_REPORT_BASE}/${encodeURIComponent(mintAddress)}/report`
  let report: RugCheckReportResponse

  try {
    report = await fetchJsonWithTimeout<RugCheckReportResponse>(url, fetchImpl, signal)
  } catch (error) {
    // RugCheck returns HTTP 400 {"error":"not found"} for unindexed mints.
    if (error instanceof TokenScanError && error.code === 'API_UNAVAILABLE' && error.message.includes('HTTP 400')) {
      return null
    }
    throw error
  }

  const detectedAt = parseNonEmptyString(report.detectedAt)
  const detectedAtMs = detectedAt ? Date.parse(detectedAt) : Number.NaN
  const isStale = !Number.isFinite(detectedAtMs) || nowMs - detectedAtMs > staleAfterMs

  if (isStale) {
    return {
      detectedAt,
      isStale: true,
      lpLockedPct: null,
      mutableMetadata: null,
    }
  }

  let lpLockedPct: number | null = null
  if (Array.isArray(report.markets) && report.markets.length > 0) {
    let weightedLockedSum = 0
    let totalPoolUsd = 0
    for (const market of report.markets) {
      const pct = parseFiniteNumber(market?.lp?.lpLockedPct)
      const baseUsd = parseFiniteNumber(market?.lp?.baseUSD) ?? 0
      const quoteUsd = parseFiniteNumber(market?.lp?.quoteUSD) ?? 0
      const poolUsd = baseUsd + quoteUsd
      if (pct !== null && poolUsd > 0) {
        weightedLockedSum += pct * poolUsd
        totalPoolUsd += poolUsd
      }
    }
    if (totalPoolUsd > 0) {
      lpLockedPct = weightedLockedSum / totalPoolUsd
    }
  }

  return {
    detectedAt,
    isStale: false,
    lpLockedPct,
    mutableMetadata: typeof report.tokenMeta?.mutable === 'boolean' ? report.tokenMeta.mutable : null,
  }
}

function buildOnChainSignals(rpcResult: PromiseSettledResult<ParsedOnChainMintResult>): {
  diagnostic: RiskSourceDiagnostic
  exists: boolean | null
  freezeAuthority: RiskSignalField<string | null>
  isInitialized: boolean | null
  mintAuthority: RiskSignalField<string | null>
  supply: RiskSignalField<TokenSupplyInfo>
  token2022Extensions: RiskSignalField<Token2022ExtensionsInfo>
  tokenProgram: RawTokenRiskSignals['onChain']['tokenProgram']
} {
  if (rpcResult.status === 'rejected') {
    const err = toTokenScanError(rpcResult.reason)
    return {
      diagnostic: mapErrorToSourceStatus(err),
      exists: null,
      freezeAuthority: unknownSignal(`Mainnet RPC error: ${err.message}`, 'Solana Mainnet RPC'),
      isInitialized: null,
      mintAuthority: unknownSignal(`Mainnet RPC error: ${err.message}`, 'Solana Mainnet RPC'),
      supply: unknownSignal(`Mainnet RPC error: ${err.message}`, 'Solana Mainnet RPC'),
      token2022Extensions: unknownSignal(`Mainnet RPC error: ${err.message}`, 'Solana Mainnet RPC'),
      tokenProgram: null,
    }
  }

  const parsed = rpcResult.value
  if (!parsed.exists) {
    return {
      diagnostic: { errorMessage: 'Mint account not found on Solana Mainnet.', status: 'not_found' },
      exists: false,
      freezeAuthority: unknownSignal('Mint account does not exist on Solana Mainnet.', 'Solana Mainnet RPC'),
      isInitialized: null,
      mintAuthority: unknownSignal('Mint account does not exist on Solana Mainnet.', 'Solana Mainnet RPC'),
      supply: unknownSignal('Mint account does not exist on Solana Mainnet.', 'Solana Mainnet RPC'),
      token2022Extensions: unknownSignal('Mint account does not exist on Solana Mainnet.', 'Solana Mainnet RPC'),
      tokenProgram: null,
    }
  }

  if (!parsed.isMintAccount) {
    return {
      diagnostic: {
        errorMessage: 'Address exists on-chain but is not an SPL Mint account.',
        status: 'unexpected_response',
      },
      exists: true,
      freezeAuthority: unknownSignal('Address is not a parsed SPL Mint account.', 'Solana Mainnet RPC'),
      isInitialized: null,
      mintAuthority: unknownSignal('Address is not a parsed SPL Mint account.', 'Solana Mainnet RPC'),
      supply: unknownSignal('Address is not a parsed SPL Mint account.', 'Solana Mainnet RPC'),
      token2022Extensions: unknownSignal('Address is not a parsed SPL Mint account.', 'Solana Mainnet RPC'),
      tokenProgram: parsed.tokenProgram,
    }
  }

  const mintAuthority: RiskSignalField<string | null> =
    parsed.mintAuthority === null
      ? { reason: 'Mint authority is revoked (null).', source: 'Solana Mainnet RPC', status: 'PASS', value: null }
      : {
          reason: `Active mint authority (${parsed.mintAuthority}) can mint additional supply.`,
          source: 'Solana Mainnet RPC',
          status: 'WARN',
          value: parsed.mintAuthority,
        }

  const freezeAuthority: RiskSignalField<string | null> =
    parsed.freezeAuthority === null
      ? { reason: 'Freeze authority is revoked (null).', source: 'Solana Mainnet RPC', status: 'PASS', value: null }
      : {
          reason: `Active freeze authority (${parsed.freezeAuthority}) can freeze token accounts.`,
          source: 'Solana Mainnet RPC',
          status: 'WARN',
          value: parsed.freezeAuthority,
        }

  const supply: RiskSignalField<TokenSupplyInfo> =
    parsed.rawSupply && parsed.decimals !== null
      ? {
          reason: `On-chain supply verified (${parsed.rawSupply} raw units, ${parsed.decimals} decimals).`,
          source: 'Solana Mainnet RPC',
          status: 'PASS',
          value: {
            circulatingSupply: null,
            decimals: parsed.decimals,
            rawSupply: parsed.rawSupply,
            uiSupply: parsed.uiSupply,
          },
        }
      : unknownSignal('Mint supply or decimals missing from RPC response.', 'Solana Mainnet RPC')

  let token2022Extensions: RiskSignalField<Token2022ExtensionsInfo>
  if (parsed.tokenProgram === 'spl-token') {
    token2022Extensions = {
      reason: 'Classic SPL Token program (no Token-2022 extensions).',
      source: 'Solana Mainnet RPC',
      status: 'PASS',
      value: parsed.extensions,
    }
  } else {
    const ext = parsed.extensions
    if (ext.permanentDelegate || ext.transferHookProgramId) {
      const flags = [
        ext.permanentDelegate ? `permanentDelegate (${ext.permanentDelegate})` : null,
        ext.transferHookProgramId ? `transferHook (${ext.transferHookProgramId})` : null,
      ].filter(Boolean)
      token2022Extensions = {
        reason: `Token-2022 high-privilege extension detected: ${flags.join(', ')}.`,
        source: 'Solana Mainnet RPC',
        status: 'CRITICAL',
        value: ext,
      }
    } else if (
      (ext.transferFeeBps !== null && ext.transferFeeBps > 0) ||
      ext.mintCloseAuthority ||
      ext.transferFeeConfigAuthority
    ) {
      token2022Extensions = {
        reason: `Token-2022 configurable extensions active: ${ext.extensionNames.join(', ')}.`,
        source: 'Solana Mainnet RPC',
        status: 'WARN',
        value: ext,
      }
    } else {
      token2022Extensions = {
        reason:
          ext.extensionNames.length > 0
            ? `Token-2022 extensions present: ${ext.extensionNames.join(', ')}.`
            : 'Token-2022 mint with no active extensions.',
        source: 'Solana Mainnet RPC',
        status: 'PASS',
        value: ext,
      }
    }
  }

  return {
    diagnostic: { errorMessage: null, status: 'ok' },
    exists: true,
    freezeAuthority,
    isInitialized: parsed.isInitialized,
    mintAuthority,
    supply,
    token2022Extensions,
    tokenProgram: parsed.tokenProgram,
  }
}

function deriveLiquiditySignal(liquidityUsd: number | null, source: string | null): RiskSignalField<number> {
  if (liquidityUsd === null) {
    return unknownSignal('DEX liquidity data is unavailable.')
  }
  if (liquidityUsd < 10_000) {
    return {
      reason: `Shallow DEX liquidity ($${liquidityUsd.toFixed(2)}).`,
      source,
      status: 'CRITICAL',
      value: liquidityUsd,
    }
  }
  if (liquidityUsd < 100_000) {
    return {
      reason: `Moderate DEX liquidity ($${Math.round(liquidityUsd).toLocaleString('en-US')}).`,
      source,
      status: 'WARN',
      value: liquidityUsd,
    }
  }
  return {
    reason: `Healthy DEX liquidity ($${Math.round(liquidityUsd).toLocaleString('en-US')}).`,
    source,
    status: 'PASS',
    value: liquidityUsd,
  }
}

function derivePoolsSignal(
  market: ScannedTokenResult | null,
  liquidityUsd: number | null,
): RiskSignalField<PoolConcentrationInfo> {
  if (!market || market.topPools.length === 0) {
    return unknownSignal('DEX liquidity pool breakdown is unavailable.')
  }
  const topReserve = market.topPools[0]?.reserveUsd ?? null
  const topPoolSharePct =
    topReserve !== null && liquidityUsd !== null && liquidityUsd > 0
      ? Math.min(100, (topReserve / liquidityUsd) * 100)
      : null

  const status: RiskSignalStatus =
    topPoolSharePct !== null && topPoolSharePct > 90 && market.topPools.length === 1 ? 'WARN' : 'PASS'
  const reason =
    topPoolSharePct !== null
      ? `Observed ${market.topPools.length} pool(s); top pool holds ${topPoolSharePct.toFixed(1)}% of tracked liquidity.`
      : `Observed ${market.topPools.length} DEX pool(s).`

  return {
    reason,
    source: 'CoinGecko Onchain',
    status,
    value: {
      count: market.topPools.length,
      topPoolSharePct,
      topPools: market.topPools,
    },
  }
}

function deriveTradingActivitySignal(
  market: ScannedTokenResult | null,
  jup: ParsedJupiterResult | null,
  liquidityUsd: number | null,
): RiskSignalField<TradingActivity24hInfo> {
  const poolTxns = market?.topPools.reduce(
    (acc, pool) => {
      if (!pool.txns24h) {
        return acc
      }
      return {
        buyers: (acc.buyers ?? 0) + (pool.txns24h.buyers ?? 0),
        buys: (acc.buys ?? 0) + (pool.txns24h.buys ?? 0),
        hasAny: true,
        sellers: (acc.sellers ?? 0) + (pool.txns24h.sellers ?? 0),
        sells: (acc.sells ?? 0) + (pool.txns24h.sells ?? 0),
        uniqueTraders: Math.max(acc.uniqueTraders ?? 0, pool.txns24h.uniqueTraders ?? 0),
      }
    },
    { buyers: 0, buys: 0, hasAny: false, sellers: 0, sells: 0, uniqueTraders: 0 },
  )

  const buys = jup?.stats24h?.numBuys ?? (poolTxns?.hasAny ? poolTxns.buys : null)
  const sells = jup?.stats24h?.numSells ?? (poolTxns?.hasAny ? poolTxns.sells : null)
  const uniqueTraders =
    jup?.stats24h?.numTraders ?? (poolTxns?.hasAny && poolTxns.uniqueTraders > 0 ? poolTxns.uniqueTraders : null)
  const buyers = poolTxns?.hasAny ? poolTxns.buyers : null
  const sellers = poolTxns?.hasAny ? poolTxns.sellers : null
  const organicScore = jup?.organicScore ?? null
  const organicScoreLabel = jup?.organicScoreLabel ?? null

  const jupDexVolume24hUsd =
    jup?.stats24h && jup.stats24h.buyVolumeUsd !== null && jup.stats24h.sellVolumeUsd !== null
      ? jup.stats24h.buyVolumeUsd + jup.stats24h.sellVolumeUsd
      : null
  // Only compare Solana-specific DEX 24h volume against Solana DEX liquidity (never global CEX/cross-chain volume).
  const solanaDexVolume24hUsd = market?.dexVolume24hUsd ?? jupDexVolume24hUsd ?? null
  const volumeToLiquidityRatio =
    solanaDexVolume24hUsd !== null && liquidityUsd !== null && liquidityUsd > 0
      ? solanaDexVolume24hUsd / liquidityUsd
      : null

  const hasBuySellFlow = buys !== null && sells !== null && buys + sells > 0
  const hasOrganicEvaluation = organicScoreLabel !== null || organicScore !== null
  const hasRatioEvaluation = volumeToLiquidityRatio !== null

  if (!hasBuySellFlow && !hasOrganicEvaluation && !hasRatioEvaluation) {
    return unknownSignal('24h Solana DEX trading activity is unavailable.')
  }

  const totalTxns = (buys ?? 0) + (sells ?? 0)
  const buyRatioPct = buys !== null && sells !== null && totalTxns > 0 ? (buys / totalTxns) * 100 : null

  let status: RiskSignalStatus = 'PASS'
  let reason = '24h Solana DEX trading flow appears balanced.'

  if (buyRatioPct !== null && totalTxns >= 20 && buyRatioPct >= 95) {
    status = 'CRITICAL'
    reason = `Extreme buy skew (${buyRatioPct.toFixed(1)}% buys across ${totalTxns} txns) may indicate sell restrictions.`
  } else if (organicScoreLabel === 'low' || (volumeToLiquidityRatio !== null && volumeToLiquidityRatio > 15)) {
    status = 'WARN'
    reason =
      organicScoreLabel === 'low'
        ? 'Jupiter organic trading score is low.'
        : `High 24h Solana DEX turnover (${volumeToLiquidityRatio!.toFixed(1)}x liquidity).`
  } else if (hasBuySellFlow) {
    reason = `24h DEX activity: ${buys!.toLocaleString('en-US')} buys / ${sells!.toLocaleString('en-US')} sells${volumeToLiquidityRatio !== null ? ` (${volumeToLiquidityRatio.toFixed(1)}x DEX liquidity)` : ' (DEX turnover ratio unavailable)'}.`
  } else if (volumeToLiquidityRatio !== null) {
    reason = `24h Solana DEX turnover is ${volumeToLiquidityRatio.toFixed(1)}x liquidity.`
  }

  const source =
    jup?.stats24h || organicScoreLabel !== null
      ? 'Jupiter'
      : poolTxns?.hasAny || market?.dexVolume24hUsd !== null
        ? 'CoinGecko Onchain'
        : null

  return {
    reason,
    source,
    status,
    value: {
      buyRatioPct,
      buyVolumeUsd: jup?.stats24h?.buyVolumeUsd ?? null,
      buyers,
      buys,
      dexVolume24hUsd: solanaDexVolume24hUsd,
      organicScore,
      organicScoreLabel,
      sellVolumeUsd: jup?.stats24h?.sellVolumeUsd ?? null,
      sellers,
      sells,
      uniqueTraders,
      volumeToLiquidityRatio,
    },
  }
}

function deriveAgeSignal(
  jup: ParsedJupiterResult | null,
  market: ScannedTokenResult | null,
  nowMs: number,
): RiskSignalField<TokenAgeInfo> {
  const candidates: { iso: string; ms: number; source: string }[] = []

  if (jup?.firstPoolCreatedAt) {
    const ms = Date.parse(jup.firstPoolCreatedAt)
    if (Number.isFinite(ms)) {
      candidates.push({ iso: jup.firstPoolCreatedAt, ms, source: 'Jupiter' })
    }
  }

  if (market) {
    for (const pool of market.topPools) {
      if (pool.createdAt) {
        const ms = Date.parse(pool.createdAt)
        if (Number.isFinite(ms)) {
          candidates.push({ iso: pool.createdAt, ms, source: 'CoinGecko Onchain' })
        }
      }
    }
  }

  if (candidates.length === 0) {
    return unknownSignal('First liquidity pool creation date is unavailable.')
  }

  candidates.sort((a, b) => a.ms - b.ms)
  const earliest = candidates[0]!
  const ageDays = Math.max(0, (nowMs - earliest.ms) / MS_PER_DAY)

  let status: RiskSignalStatus = 'PASS'
  if (ageDays < 7) {
    status = 'CRITICAL'
  } else if (ageDays < 30) {
    status = 'WARN'
  }

  return {
    reason: `Earliest observed pool age: ${ageDays < 1 ? '< 1 day' : `${Math.floor(ageDays)} days`}.`,
    source: earliest.source,
    status,
    value: { ageDays, iso: earliest.iso },
  }
}

/**
 * Fetch normalized, verifiable Phase 5.2 Solana token security & market signals from Mainnet RPC,
 * CoinGecko/GeckoTerminal, Jupiter Tokens v2, and optional RugCheck.
 */
export async function fetchTokenRiskSignals(
  rawMintAddress: string,
  options: FetchTokenRiskSignalsOptions = {},
): Promise<RawTokenRiskSignals> {
  const mintAddress = validateSolanaMintAddress(rawMintAddress)
  const rpcUrl = resolveMainnetRpcUrl(options.customMainnetRpcUrl)
  const fetchImpl = options.fetchImpl ?? fetch
  const useDefaultTransport = fetchImpl === fetch && !options.nowMs && !options.rugCheckStaleAfterMs
  const cacheKey = `${mintAddress}:${rpcUrl}`
  const nowMs = options.nowMs ?? Date.now()

  if (useDefaultTransport && !options.bypassCache) {
    const cached = riskSignalCache.get(cacheKey)
    if (cached && cached.expiresAt > nowMs) {
      return { ...cached.data, fromCache: true }
    }
    const existingInFlight = inFlightRiskRequests.get(cacheKey)
    if (existingInFlight) {
      return existingInFlight
    }
  }

  const executeFetch = async (): Promise<RawTokenRiskSignals> => {
    const staleAfterMs = options.rugCheckStaleAfterMs ?? DEFAULT_RUGCHECK_STALE_MS
    const [rpcResult, marketResult, jupiterResult, rugCheckResult] = await Promise.allSettled([
      fetchMainnetMintAccount(mintAddress, rpcUrl, fetchImpl, options.signal),
      scanSolanaToken(mintAddress, { fetchImpl, signal: options.signal }),
      fetchJupiterTokenAudit(mintAddress, fetchImpl, options.signal),
      fetchRugCheckOptional(mintAddress, fetchImpl, nowMs, staleAfterMs, options.signal),
    ])

    const errors: TokenScanError[] = []
    let hadAnySuccess = false

    for (const settled of [rpcResult, marketResult, jupiterResult, rugCheckResult]) {
      if (settled.status === 'fulfilled') {
        hadAnySuccess = true
      } else {
        errors.push(toTokenScanError(settled.reason))
      }
    }

    if (!hadAnySuccess) {
      throw pickHigherPriorityError(errors)
    }

    const onChain = buildOnChainSignals(rpcResult)

    const market = marketResult.status === 'fulfilled' ? marketResult.value : null
    const marketDiagnostic: RiskSourceDiagnostic =
      marketResult.status === 'fulfilled'
        ? { errorMessage: null, status: 'ok' }
        : mapErrorToSourceStatus(toTokenScanError(marketResult.reason))

    const jup = jupiterResult.status === 'fulfilled' ? jupiterResult.value : null
    const jupiterDiagnostic: RiskSourceDiagnostic =
      jupiterResult.status === 'rejected'
        ? mapErrorToSourceStatus(toTokenScanError(jupiterResult.reason))
        : jup === null
          ? { errorMessage: 'Token not indexed in Jupiter Tokens v2.', status: 'not_found' }
          : { errorMessage: null, status: 'ok' }

    const rc = rugCheckResult.status === 'fulfilled' ? rugCheckResult.value : null
    const rugCheckDiagnostic: RiskSourceDiagnostic =
      rugCheckResult.status === 'rejected'
        ? mapErrorToSourceStatus(toTokenScanError(rugCheckResult.reason))
        : rc === null
          ? { errorMessage: 'Token not indexed on RugCheck.', status: 'not_found' }
          : rc.isStale
            ? { errorMessage: 'RugCheck detection timestamp exceeded freshness threshold.', status: 'stale' }
            : { errorMessage: null, status: 'ok' }

    // Enrich on-chain supply with circulating supply from Jupiter when available.
    const enrichedSupply =
      onChain.supply.value && jup?.circSupply !== null && jup?.circSupply !== undefined
        ? {
            ...onChain.supply,
            value: {
              ...onChain.supply.value,
              circulatingSupply: jup.circSupply,
            },
          }
        : onChain.supply

    const liquidityUsd = market?.liquidityUsd ?? jup?.liquidityUsd ?? null
    const liquiditySource =
      market?.liquidityUsd !== null && market?.liquidityUsd !== undefined
        ? 'CoinGecko Onchain'
        : jup?.liquidityUsd !== null && jup?.liquidityUsd !== undefined
          ? 'Jupiter'
          : null

    const marketCapUsd = market?.marketCapUsd ?? null
    const volume24hUsd = market?.volume24hUsd ?? null

    const marketCapField: RiskSignalField<number> =
      marketCapUsd !== null
        ? { reason: 'Market cap reported.', source: market?.sources[0] ?? null, status: 'PASS', value: marketCapUsd }
        : unknownSignal('Market cap is unavailable.')

    const volumeField: RiskSignalField<number> =
      volume24hUsd !== null
        ? {
            reason: '24h trading volume reported.',
            source: market?.sources[0] ?? null,
            status: 'PASS',
            value: volume24hUsd,
          }
        : unknownSignal('24h trading volume is unavailable.')

    const topHoldersPct: RiskSignalField<number> =
      jup?.topHoldersPct !== null && jup?.topHoldersPct !== undefined
        ? {
            reason: `Top holders control ${jup.topHoldersPct.toFixed(2)}% of supply.`,
            source: 'Jupiter',
            status: jup.topHoldersPct > 60 ? 'CRITICAL' : jup.topHoldersPct > 30 ? 'WARN' : 'PASS',
            value: jup.topHoldersPct,
          }
        : unknownSignal('Top holder concentration is unavailable.')

    const devBalancePct: RiskSignalField<number> =
      jup?.devBalancePct !== null && jup?.devBalancePct !== undefined
        ? {
            reason: `Deployer wallet holds ${jup.devBalancePct.toFixed(4)}% of supply.`,
            source: 'Jupiter',
            status: jup.devBalancePct > 15 ? 'CRITICAL' : jup.devBalancePct > 5 ? 'WARN' : 'PASS',
            value: jup.devBalancePct,
          }
        : unknownSignal('Deployer balance percentage is unavailable.')

    const holderCount: RiskSignalField<number> =
      jup?.holderCount !== null && jup?.holderCount !== undefined
        ? {
            reason: `${Math.round(jup.holderCount).toLocaleString('en-US')} holders indexed.`,
            source: 'Jupiter',
            status: jup.holderCount < 100 ? 'WARN' : 'PASS',
            value: jup.holderCount,
          }
        : unknownSignal('Holder count is unavailable.')

    const isVerified: RiskSignalField<TokenVerificationInfo> =
      jup?.isVerified !== null && jup?.isVerified !== undefined
        ? {
            reason: jup.isVerified ? 'Verified in Jupiter token catalog.' : 'Not marked verified in Jupiter catalog.',
            source: 'Jupiter',
            status: jup.isVerified ? 'PASS' : 'WARN',
            value: { tags: jup.tags, verified: jup.isVerified },
          }
        : unknownSignal('Jupiter verification status is unavailable.')

    const lpLockedPct: RiskSignalField<number> =
      rc && !rc.isStale && rc.lpLockedPct !== null
        ? {
            reason: `Estimated ${rc.lpLockedPct.toFixed(1)}% LP locked across tracked markets.`,
            source: 'RugCheck',
            status: rc.lpLockedPct < 10 ? 'WARN' : 'PASS',
            value: rc.lpLockedPct,
          }
        : unknownSignal(
            rc?.isStale ? 'RugCheck LP lock report is stale and excluded.' : 'LP lock percentage is unavailable.',
            rc?.isStale ? 'RugCheck' : null,
          )

    const mutableMetadata: RiskSignalField<boolean> =
      rc && !rc.isStale && rc.mutableMetadata !== null
        ? {
            reason: rc.mutableMetadata ? 'Token metadata is mutable.' : 'Token metadata is immutable.',
            source: 'RugCheck',
            status: rc.mutableMetadata ? 'WARN' : 'PASS',
            value: rc.mutableMetadata,
          }
        : unknownSignal(
            rc?.isStale ? 'RugCheck metadata report is stale and excluded.' : 'Metadata mutability is unavailable.',
            rc?.isStale ? 'RugCheck' : null,
          )

    const liquiditySignal = deriveLiquiditySignal(liquidityUsd, liquiditySource)
    const poolsSignal = derivePoolsSignal(market, liquidityUsd)
    const tradingActivitySignal = deriveTradingActivitySignal(market, jup, liquidityUsd)
    const ageSignal = deriveAgeSignal(jup, market, nowMs)

    const trackedSignals: RiskSignalField<unknown>[] = [
      onChain.mintAuthority,
      onChain.freezeAuthority,
      enrichedSupply,
      onChain.token2022Extensions,
      liquiditySignal,
      poolsSignal,
      tradingActivitySignal,
      topHoldersPct,
      devBalancePct,
      holderCount,
      isVerified,
      ageSignal,
      lpLockedPct,
      mutableMetadata,
    ]
    const availableSignals = trackedSignals.filter((item) => item.status !== 'UNKNOWN').length
    const totalSignals = trackedSignals.length

    const result: RawTokenRiskSignals = {
      age: {
        firstPoolCreatedAt: ageSignal,
      },
      coverage: {
        availableSignals,
        percentage: Math.round((availableSignals / totalSignals) * 100),
        totalSignals,
      },
      fetchedAt: nowMs,
      fromCache: false,
      holders: {
        devBalancePct,
        devMints: jup?.devMints ?? null,
        holderCount,
        isVerified,
        topHoldersPct,
      },
      identity: {
        decimals: enrichedSupply.value?.decimals ?? market?.decimals ?? jup?.decimals ?? null,
        logoUrl: market?.logoUrl ?? jup?.iconUrl ?? null,
        name: market?.name ?? jup?.name ?? null,
        symbol: market?.symbol ?? jup?.symbol ?? null,
      },
      market: {
        fdvUsd: market?.fdvUsd ?? null,
        liquidity: liquiditySignal,
        marketCapUsd: marketCapField,
        pools: poolsSignal,
        priceChange24hPct: market?.priceChange24hPct ?? null,
        priceUsd: market?.priceUsd ?? null,
        tradingActivity24h: tradingActivitySignal,
        volume24hUsd: volumeField,
      },
      mintAddress,
      onChain: {
        exists: onChain.exists,
        freezeAuthority: onChain.freezeAuthority,
        isInitialized: onChain.isInitialized,
        mintAuthority: onChain.mintAuthority,
        supply: enrichedSupply,
        token2022Extensions: onChain.token2022Extensions,
        tokenProgram: onChain.tokenProgram,
      },
      rpcEndpoint: rpcUrl,
      sourceStatuses: {
        jupiter: jupiterDiagnostic,
        marketData: marketDiagnostic,
        rugCheck: rugCheckDiagnostic,
        solanaRpc: onChain.diagnostic,
      },
      supplemental: {
        detectedAt: rc?.detectedAt ?? null,
        isStale: rc?.isStale ?? false,
        lpLockedPct,
        mutableMetadata,
      },
    }

    if (useDefaultTransport) {
      riskSignalCache.set(cacheKey, {
        data: result,
        expiresAt: nowMs + DEFAULT_CACHE_TTL_MS,
      })
    }

    return result
  }

  if (useDefaultTransport && !options.bypassCache) {
    const promise = executeFetch().finally(() => {
      inFlightRiskRequests.delete(cacheKey)
    })
    inFlightRiskRequests.set(cacheKey, promise)
    return promise
  }

  return executeFetch()
}
