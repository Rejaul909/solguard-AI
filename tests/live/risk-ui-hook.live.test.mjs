import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SRC_ROOT, repoPath, repoUrl } from '../support/setup.mjs'

const workspaceRequire = createRequire(repoPath('package.json'))

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/features/cluster/data-access/cluster-provider') {
      const stub = 'data:text/javascript,export function useAppCluster(){ return { clusters: [] }; }'
      return { shortCircuit: true, url: stub }
    }
    if (specifier.startsWith('@/')) {
      const relative = specifier.slice(2)
      const target = pathToFileURL(path.resolve(SRC_ROOT, `${relative}.ts`)).href
      return nextResolve(target, context)
    }
    return nextResolve(specifier, context)
  },
})

const { QueryClient, QueryObserver } = await import(
  pathToFileURL(workspaceRequire.resolve('@tanstack/react-query')).href
)

const { analyzeTokenRisk, getTokenRiskQueryKey, shouldRetryRiskRequest } = await import(
  repoUrl('src/features/risk-intelligence/data-access/use-token-risk.ts')
)
const { clearRiskDataCache, DEFAULT_MAINNET_RPC_URL } = await import(
  repoUrl('src/features/risk-intelligence/data-access/risk-data-api.ts')
)
const { TokenScanError } = await import(repoUrl('src/features/scanner/data-access/token-scanner-api.ts'))

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

const jsonResp = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

function createMockTransport(mint, options = {}) {
  let calls = 0
  const fetchImpl = async (url) => {
    calls += 1
    if (options.failMode === '429') {
      return jsonResp(429, {})
    }
    if (options.failMode === '503-once' && calls <= 4) {
      return jsonResp(503, {})
    }
    const target = String(url)
    if (target.includes('mainnet-beta.solana.com')) {
      if (options.unlisted) {
        return jsonResp(200, { jsonrpc: '2.0', id: 1, result: { value: null } })
      }
      if (options.rpcDown) {
        return jsonResp(503, {})
      }
      return jsonResp(200, {
        jsonrpc: '2.0',
        id: 1,
        result: {
          value: {
            owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
            data: {
              parsed: {
                type: 'mint',
                info: {
                  decimals: 6,
                  freezeAuthority: options.freezeAuth ?? null,
                  isInitialized: true,
                  mintAuthority: options.mintAuth ?? null,
                  supply: '1000000000',
                },
              },
            },
          },
        },
      })
    }
    if (target.includes('coingecko.com')) {
      if (options.unlisted) return jsonResp(404, {})
      return jsonResp(200, {
        id: 'usd-coin',
        name: options.name ?? 'Mock Token',
        symbol: options.symbol ?? 'MOCK',
        market_data: { current_price: { usd: 1 }, market_cap: { usd: 100_000_000 } },
      })
    }
    if (target.includes('geckoterminal.com')) {
      if (options.unlisted) return jsonResp(404, {})
      return jsonResp(200, {
        data: {
          attributes: {
            name: options.name ?? 'Mock Token',
            symbol: options.symbol ?? 'MOCK',
            total_reserve_in_usd: String(options.liquidityUsd ?? 5_000_000),
            volume_usd: { h24: String(options.liquidityUsd ?? 5_000_000) },
          },
        },
        included: [
          {
            id: 'pool_1',
            type: 'pool',
            attributes: {
              address: 'Pool111',
              name: 'MOCK / SOL',
              pool_created_at: '2024-01-01T00:00:00Z',
              reserve_in_usd: String((options.liquidityUsd ?? 5_000_000) / 2),
              volume_usd: { h24: String((options.liquidityUsd ?? 5_000_000) / 2) },
              transactions: { h24: { buys: 250, sells: 250, buyers: 100, sellers: 100, unique_traders: 200 } },
            },
          },
          {
            id: 'pool_2',
            type: 'pool',
            attributes: {
              address: 'Pool222',
              name: 'MOCK / USDC',
              pool_created_at: '2024-01-01T00:00:00Z',
              reserve_in_usd: String((options.liquidityUsd ?? 5_000_000) / 2),
              volume_usd: { h24: String((options.liquidityUsd ?? 5_000_000) / 2) },
              transactions: { h24: { buys: 250, sells: 250, buyers: 100, sellers: 100, unique_traders: 150 } },
            },
          },
        ],
      })
    }
    if (target.includes('jup.ag')) {
      if (options.unlisted) return jsonResp(200, [])
      return jsonResp(200, [
        {
          id: mint,
          name: options.name ?? 'Mock Token',
          symbol: options.symbol ?? 'MOCK',
          decimals: 6,
          isVerified: true,
          holderCount: 10_000,
          liquidity: options.liquidityUsd ?? 5_000_000,
          firstPool: { createdAt: '2024-01-01T00:00:00Z' },
          audit: { topHoldersPercentage: 25, devBalancePercentage: 0 },
          stats24h: { buyVolume: 5_000_000, sellVolume: 5_000_000, numBuys: 500, numSells: 500, numTraders: 350 },
        },
      ])
    }
    return jsonResp(404, {})
  }
  return { fetchImpl, getCalls: () => calls }
}

async function main() {
  clearRiskDataCache()

  // 1. Retry policy checks
  assert.equal(shouldRetryRiskRequest(0, new TokenScanError('RATE_LIMITED', '429', 'Rate limit')), false)
  assert.equal(shouldRetryRiskRequest(0, new TokenScanError('EMPTY_ADDRESS', 'Empty', 'Empty')), false)
  assert.equal(shouldRetryRiskRequest(0, new TokenScanError('INVALID_ADDRESS', 'Invalid', 'Invalid')), false)
  assert.equal(shouldRetryRiskRequest(0, new TokenScanError('NETWORK_ERROR', 'Offline', 'Offline')), true)
  assert.equal(shouldRetryRiskRequest(1, new TokenScanError('NETWORK_ERROR', 'Offline', 'Offline')), false)
  console.log('PASS hook retry policy: skips 429/validation, allows 1 retry on transient error')

  // 2. React Query QueryObserver lifecycle: loading -> success + duplicate request prevention + Watchlist cache hit
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 5, gcTime: 60_000 } },
  })
  const usdcMock = createMockTransport(USDC, {
    mintAuth: 'MintAuthUSDC',
    freezeAuth: 'FreezeAuthUSDC',
    name: 'USD Coin',
    symbol: 'USDC',
  })
  const key = getTokenRiskQueryKey(USDC, DEFAULT_MAINNET_RPC_URL)
  const observer = new QueryObserver(queryClient, {
    queryKey: key,
    queryFn: () => analyzeTokenRisk(USDC, { fetchImpl: usdcMock.fetchImpl }),
    staleTime: 60_000,
    retry: shouldRetryRiskRequest,
  })
  const unsub = observer.subscribe(() => {})

  assert.equal(observer.getCurrentResult().isLoading, true)

  const report = await queryClient.fetchQuery({
    queryKey: key,
    queryFn: () => analyzeTokenRisk(USDC, { fetchImpl: usdcMock.fetchImpl }),
    staleTime: 60_000,
  })
  unsub()
  assert.equal(observer.getCurrentResult().isSuccess, true)
  assert.equal(report.assessment.score, 35)
  assert.equal(report.assessment.category, 'Moderate Risk')
  assert.ok(report.assessment.controlContextNotice)

  // Calls on initial fetch = 5 (1 RPC + 2 Scanner CG/GT + 1 Jupiter + 1 RugCheck).
  // Re-reading via React Query cache (Scanner -> Risk Intelligence -> Watchlist) must NOT invoke fetch again!
  const callsAfterFirst = usdcMock.getCalls()
  assert.equal(callsAfterFirst, 5)

  const cachedFromNav = await queryClient.fetchQuery({
    queryKey: key,
    queryFn: () => analyzeTokenRisk(USDC, { fetchImpl: usdcMock.fetchImpl }),
    staleTime: 60_000,
  })
  assert.equal(cachedFromNav.assessment.score, 35)
  assert.equal(usdcMock.getCalls(), callsAfterFirst)

  // Watchlist cache-only observer (enabled: false) sees cached report with 0 network calls
  const watchlistObserver = new QueryObserver(queryClient, {
    enabled: false,
    queryKey: key,
    queryFn: () => analyzeTokenRisk(USDC, { fetchImpl: usdcMock.fetchImpl }),
    staleTime: 60_000,
  })
  assert.equal(watchlistObserver.getCurrentResult().data?.assessment.category, 'Moderate Risk')
  assert.equal(watchlistObserver.getCurrentResult().data?.assessment.score, 35)
  assert.equal(usdcMock.getCalls(), callsAfterFirst)
  console.log(
    'PASS QueryObserver loading -> success, controlContextNotice, duplicate-request prevention, and Watchlist cache reuse',
  )

  // 3. Error + Retry recovery check
  const err429 = createMockTransport(BONK, { failMode: '429' })
  const err429Observer = new QueryObserver(queryClient, {
    queryKey: getTokenRiskQueryKey(BONK, DEFAULT_MAINNET_RPC_URL),
    queryFn: () => analyzeTokenRisk(BONK, { fetchImpl: err429.fetchImpl }),
    retry: shouldRetryRiskRequest,
    retryDelay: 5,
  })
  await err429Observer.refetch()
  assert.equal(err429Observer.getCurrentResult().isError, true)
  assert.ok(err429Observer.getCurrentResult().error instanceof TokenScanError)

  const retry503 = createMockTransport(BONK, { failMode: '503-once', name: 'Bonk', symbol: 'BONK' })
  const retryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 5 } } })
  const retryReport = await retryClient.fetchQuery({
    queryKey: ['retry-test', BONK],
    queryFn: () => analyzeTokenRisk(BONK, { fetchImpl: retry503.fetchImpl }),
    retry: shouldRetryRiskRequest,
  })
  assert.equal(retryReport.assessment.category, 'Low Risk')
  assert.equal(retryReport.assessment.score, 0)
  console.log('PASS hook error (429 no retry) and transient 503 auto-retry recovery')

  // 4. Insufficient Data & Partial Risk Points handling
  const rpcDownPartial = createMockTransport(BONK, { rpcDown: true, liquidityUsd: 2_000 })
  const partialRes = await analyzeTokenRisk(BONK, { fetchImpl: rpcDownPartial.fetchImpl })
  assert.equal(partialRes.assessment.category, 'Insufficient Data')
  assert.equal(partialRes.assessment.score, null)
  assert.equal(partialRes.assessment.partialRiskPoints, 18)
  assert.ok(partialRes.assessment.missingBaselineReasons.length > 0)

  const unlistedMock = createMockTransport(BONK, { unlisted: true })
  const unlistedRes = await analyzeTokenRisk(BONK, { fetchImpl: unlistedMock.fetchImpl })
  assert.equal(unlistedRes.assessment.category, 'Insufficient Data')
  assert.equal(unlistedRes.assessment.score, null)
  assert.equal(unlistedRes.assessment.unknownChecks.length, 14)
  console.log('PASS Insufficient Data + partialRiskPoints handling')

  // 5. UI & Navigation Contract Verification across screens
  const readSrc = (rel) => readFileSync(path.resolve(SRC_ROOT, rel), 'utf8')
  const riskRoute = readSrc('app/(tabs)/(home)/risk-intelligence.tsx')
  assert.match(riskRoute, /useLocalSearchParams/)
  assert.match(
    riskRoute,
    /<RiskFeatureEntry initialAddress=\{resolvedAddress\} key=\{resolvedAddress \?\? 'default'\} \/>/,
  )

  const riskEntry = readSrc('features/risk-intelligence/risk-feature-entry.tsx')
  assert.match(riskEntry, /useTokenRisk/)
  assert.match(riskEntry, /RiskUiSummaryCard/)
  assert.match(riskEntry, /RiskUiFindingsList/)
  assert.match(riskEntry, /Retry Analysis/)

  const summaryCard = readSrc('features/risk-intelligence/ui/risk-ui-summary-card.tsx')
  assert.match(summaryCard, /Partial points detected/)
  assert.match(summaryCard, /controlContextNotice/)
  assert.match(summaryCard, /Data Source Availability/)
  assert.match(summaryCard, /Last updated:/)

  const findingsList = readSrc('features/risk-intelligence/ui/risk-ui-findings-list.tsx')
  assert.match(findingsList, /Critical Findings/)
  assert.match(findingsList, /Warnings/)
  assert.match(findingsList, /Verified Information/)
  assert.match(findingsList, /Unknown \/ Unavailable/)

  const scannerResultCard = readSrc('features/scanner/ui/scanner-ui-result-card.tsx')
  assert.match(scannerResultCard, /pathname:\s*'\/intelligence'/)
  assert.match(scannerResultCard, /Analyze Risk/)
  assert.match(scannerResultCard, /useCachedTokenRisk/)

  const watchlistCard = readSrc('features/watchlist/ui/watchlist-ui-token-card.tsx')
  assert.match(watchlistCard, /pathname:\s*'\/intelligence'/)
  assert.match(watchlistCard, /Analyze Risk/)
  assert.match(watchlistCard, /useCachedTokenRisk/)

  const watchlistDetails = readSrc('features/watchlist/watchlist-feature-token-details.tsx')
  assert.match(watchlistDetails, /pathname:\s*'\/intelligence'/)
  assert.match(watchlistDetails, /Analyze Risk/)

  // Home reaches Risk Intelligence through the quick actions row
  assert.match(readSrc('features/home/home-feature-entry.tsx'), /<HomeUiQuickActions \/>/)
  assert.match(readSrc('features/home/ui/home-ui-quick-actions.tsx'), /href="\/intelligence"[^>]*title="Risk"/)
  console.log('PASS UI & Scanner/Watchlist/Home navigation wiring assertions')

  // 6. Live analyzeTokenRisk check (USDC + BONK)
  clearRiskDataCache()
  const usdcLive = await analyzeTokenRisk(USDC)
  assert.equal(usdcLive.assessment.category, 'Moderate Risk')
  assert.equal(usdcLive.assessment.score, 35)
  assert.ok(usdcLive.assessment.controlContextNotice)

  const bonkLive = await analyzeTokenRisk(BONK)
  assert.equal(bonkLive.assessment.category, 'Low Risk')
  assert.equal(bonkLive.assessment.score, 0)
  console.log(
    'PASS live analyzeTokenRisk:',
    JSON.stringify({
      usdc: { score: usdcLive.assessment.score, category: usdcLive.assessment.category },
      bonk: { score: bonkLive.assessment.score, category: bonkLive.assessment.category },
    }),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
