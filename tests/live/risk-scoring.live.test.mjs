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

const { evaluateTokenRisk } = await import(repoUrl('src/features/risk-intelligence/data-access/risk-scoring-engine.ts'))
const { clearRiskDataCache, fetchTokenRiskSignals } = await import(
  repoUrl('src/features/risk-intelligence/data-access/risk-data-api.ts')
)

const pass = (value, source = 'Test', reason = 'OK') => ({ reason, source, status: 'PASS', value })
const warn = (value, source = 'Test', reason = 'Warn') => ({ reason, source, status: 'WARN', value })
const crit = (value, source = 'Test', reason = 'Critical') => ({ reason, source, status: 'CRITICAL', value })
const unk = (reason = 'Unavailable', source = null) => ({ reason, source, status: 'UNKNOWN', value: null })

function makeCleanSignals(overrides = {}) {
  const base = {
    age: {
      firstPoolCreatedAt: pass({ ageDays: 400, iso: '2025-01-01T00:00:00Z' }, 'Jupiter'),
    },
    coverage: { availableSignals: 14, percentage: 100, totalSignals: 14 },
    fetchedAt: 1_796_490_000_000,
    fromCache: false,
    holders: {
      devBalancePct: pass(0, 'Jupiter'),
      devMints: 10, // must be ignored by scoring engine
      holderCount: pass(1_000_000, 'Jupiter'),
      isVerified: pass({ tags: ['verified'], verified: true }, 'Jupiter'),
      topHoldersPct: pass(25, 'Jupiter'),
    },
    identity: { decimals: 6, logoUrl: null, name: 'Test Token', symbol: 'TEST' },
    market: {
      fdvUsd: 100_000_000,
      liquidity: pass(5_000_000, 'CoinGecko Onchain'),
      marketCapUsd: pass(100_000_000, 'CoinGecko'),
      pools: pass({ count: 3, topPoolSharePct: 55, topPools: [] }, 'CoinGecko Onchain'),
      priceChange24hPct: 1.2,
      priceUsd: 1,
      tradingActivity24h: pass(
        {
          buyRatioPct: 50,
          buyVolumeUsd: 100_000,
          buyers: 500,
          buys: 1000,
          organicScore: 85,
          organicScoreLabel: 'high',
          sellVolumeUsd: 100_000,
          sellers: 500,
          sells: 1000,
          uniqueTraders: 800,
          volumeToLiquidityRatio: 0.5,
        },
        'Jupiter',
      ),
      volume24hUsd: pass(200_000, 'CoinGecko'),
    },
    mintAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    onChain: {
      exists: true,
      freezeAuthority: pass(null, 'Solana Mainnet RPC'),
      isInitialized: true,
      mintAuthority: pass(null, 'Solana Mainnet RPC'),
      supply: pass(
        { circulatingSupply: 1_000_000, decimals: 6, rawSupply: '1000000000000', uiSupply: 1_000_000 },
        'Solana Mainnet RPC',
      ),
      token2022Extensions: pass(
        {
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
        },
        'Solana Mainnet RPC',
      ),
      tokenProgram: 'spl-token',
    },
    rpcEndpoint: 'https://api.mainnet-beta.solana.com',
    sourceStatuses: {
      jupiter: { errorMessage: null, status: 'ok' },
      marketData: { errorMessage: null, status: 'ok' },
      rugCheck: { errorMessage: null, status: 'ok' },
      solanaRpc: { errorMessage: null, status: 'ok' },
    },
    supplemental: {
      detectedAt: '2026-12-01T00:00:00Z',
      isStale: false,
      lpLockedPct: pass(95, 'RugCheck'),
      mutableMetadata: pass(false, 'RugCheck'),
    },
  }

  return {
    ...base,
    ...overrides,
    age: { ...base.age, ...(overrides.age ?? {}) },
    holders: { ...base.holders, ...(overrides.holders ?? {}) },
    market: { ...base.market, ...(overrides.market ?? {}) },
    onChain: { ...base.onChain, ...(overrides.onChain ?? {}) },
    sourceStatuses: { ...base.sourceStatuses, ...(overrides.sourceStatuses ?? {}) },
    supplemental: { ...base.supplemental, ...(overrides.supplemental ?? {}) },
  }
}

function sumFindingPoints(assessment) {
  return [
    ...assessment.criticalFindings,
    ...assessment.warnings,
    ...assessment.verifiedChecks,
    ...assessment.unknownChecks,
  ].reduce((sum, item) => sum + item.points, 0)
}

async function main() {
  // 1. Maximum uncapped sum verification (must equal exact 160)
  const worstCase = makeCleanSignals({
    age: { firstPoolCreatedAt: crit({ ageDays: 0.2, iso: '2026-12-05T18:00:00Z' }, 'Jupiter') },
    holders: {
      devBalancePct: crit(25, 'Jupiter'),
      holderCount: warn(50, 'Jupiter'),
      isVerified: warn({ tags: [], verified: false }, 'Jupiter'),
      topHoldersPct: crit(85, 'Jupiter'),
    },
    market: {
      liquidity: crit(2_000, 'CoinGecko Onchain'),
      pools: warn({ count: 1, topPoolSharePct: 100, topPools: [] }, 'CoinGecko Onchain'),
      tradingActivity24h: crit(
        {
          buyRatioPct: 98,
          buyVolumeUsd: 50_000,
          buyers: 50,
          buys: 59,
          organicScore: 5,
          organicScoreLabel: 'low',
          sellVolumeUsd: 500,
          sellers: 1,
          sells: 1,
          uniqueTraders: 51,
          volumeToLiquidityRatio: 25,
        },
        'Jupiter',
      ),
    },
    onChain: {
      freezeAuthority: warn('FreezeAuth111', 'Solana Mainnet RPC'),
      mintAuthority: crit('MintAuth111', 'Solana Mainnet RPC'),
      supply: pass({ circulatingSupply: null, decimals: 6, rawSupply: '0', uiSupply: 0 }, 'Solana Mainnet RPC'),
      token2022Extensions: crit(
        {
          confidentialTransferAuthority: null,
          defaultAccountState: null,
          extensionNames: ['permanentDelegate', 'transferHook', 'transferFeeConfig', 'mintCloseAuthority'],
          metadataUpdateAuthority: 'MetaAuth111',
          mintCloseAuthority: 'CloseAuth111',
          nonTransferable: true,
          permanentDelegate: 'Delegate111',
          transferFeeBps: 800,
          transferFeeConfigAuthority: 'FeeAuth111',
          transferFeeMaxAmount: '1000',
          transferHookAuthority: 'HookAuth111',
          transferHookProgramId: 'HookProg111',
        },
        'Solana Mainnet RPC',
      ),
      tokenProgram: 'spl-token-2022',
    },
    supplemental: {
      lpLockedPct: warn(0, 'RugCheck'),
      mutableMetadata: warn(true, 'RugCheck'),
    },
  })
  const worstAssessment = evaluateTokenRisk(worstCase)
  assert.equal(worstAssessment.rawUncappedPoints, 160)
  assert.equal(worstAssessment.score, 100)
  assert.equal(worstAssessment.category, 'Critical Risk')
  assert.equal(sumFindingPoints(worstAssessment), worstAssessment.rawUncappedPoints)
  assert.equal(worstAssessment.controlContextNotice, null)
  console.log('PASS max uncapped score invariant: 160 raw -> 100 clamped (Critical Risk)')

  // 2. BONK fixture (0/100, Low Risk; devMints=10 excluded, topHolders=30.63%, stale RugCheck UNKNOWN)
  const bonkFixture = makeCleanSignals({
    holders: {
      devBalancePct: pass(0.0001, 'Jupiter'),
      devMints: 10,
      holderCount: pass(1_021_907, 'Jupiter'),
      isVerified: pass({ tags: ['verified', 'strict'], verified: true }, 'Jupiter'),
      topHoldersPct: pass(30.63, 'Jupiter'),
    },
    supplemental: {
      detectedAt: '2024-06-13T13:21:32Z',
      isStale: true,
      lpLockedPct: unk('RugCheck LP lock report is stale and excluded.', 'RugCheck'),
      mutableMetadata: unk('RugCheck metadata report is stale and excluded.', 'RugCheck'),
    },
  })
  const bonkRes = evaluateTokenRisk(bonkFixture)
  assert.equal(bonkRes.score, 0)
  assert.equal(bonkRes.category, 'Low Risk')
  assert.equal(bonkRes.coverage.availableSignals, 12)
  assert.equal(bonkRes.coverage.percentage, 86)
  assert.equal(bonkRes.criticalFindings.length, 0)
  assert.equal(bonkRes.warnings.length, 0)
  assert.equal(bonkRes.unknownChecks.length, 2)
  assert.equal(bonkRes.controlContextNotice, null)
  console.log('PASS BONK fixture: 0/100 (Low Risk), devMints=10 excluded, stale RugCheck UNKNOWN')

  // 3. USDC fixture (35/100, Moderate Risk; 1 Critical + 1 Warn + controlContextNotice)
  const usdcFixture = makeCleanSignals({
    holders: { topHoldersPct: pass(25.7, 'Jupiter') },
    onChain: {
      freezeAuthority: warn('7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar', 'Solana Mainnet RPC'),
      mintAuthority: warn('BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG', 'Solana Mainnet RPC'),
    },
    supplemental: {
      detectedAt: '2026-04-15T13:21:48Z',
      isStale: true,
      lpLockedPct: unk('LP lock percentage is unavailable.', 'RugCheck'),
      mutableMetadata: unk('Metadata mutability is unavailable.', 'RugCheck'),
    },
  })
  const usdcRes = evaluateTokenRisk(usdcFixture)
  assert.equal(usdcRes.score, 35)
  assert.equal(usdcRes.category, 'Moderate Risk')
  assert.equal(usdcRes.criticalFindings.length, 1)
  assert.equal(usdcRes.warnings.length, 1)
  assert.ok(usdcRes.controlContextNotice)
  console.log(
    'PASS USDC fixture: 35/100 (Moderate Risk), 1 CRITICAL finding != Critical Risk, controlContextNotice active',
  )

  // 4. PYUSD Token-2022 fixture (63/100, High Risk; capped at 25 for ext + null transferHook ignored)
  const pyusdFixture = makeCleanSignals({
    onChain: {
      freezeAuthority: warn('2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk', 'Solana Mainnet RPC'),
      mintAuthority: warn('DRXA1H9SjZPyPCEeuAWpfwk8GqVW6dZsKFAtdfpFwApX', 'Solana Mainnet RPC'),
      token2022Extensions: crit(
        {
          confidentialTransferAuthority: '2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk',
          defaultAccountState: null,
          extensionNames: [
            'mintCloseAuthority',
            'permanentDelegate',
            'transferFeeConfig',
            'confidentialTransferMint',
            'transferHook',
            'metadataPointer',
            'tokenMetadata',
          ],
          metadataUpdateAuthority: '2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk',
          mintCloseAuthority: '2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk',
          nonTransferable: false,
          permanentDelegate: '2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk',
          transferFeeBps: 0,
          transferFeeConfigAuthority: '2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk',
          transferFeeMaxAmount: '0',
          transferHookAuthority: '2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk',
          transferHookProgramId: null, // MUST be ignored!
        },
        'Solana Mainnet RPC',
      ),
      tokenProgram: 'spl-token-2022',
    },
    supplemental: {
      lpLockedPct: unk('LP lock percentage is unavailable.'),
      mutableMetadata: unk('Metadata mutability is unavailable.'),
    },
  })
  const pyusdRes = evaluateTokenRisk(pyusdFixture)
  assert.equal(pyusdRes.score, 63)
  assert.equal(pyusdRes.rawUncappedPoints, 63)
  assert.equal(pyusdRes.category, 'High Risk')
  assert.equal(
    pyusdRes.criticalFindings.some((f) => f.id === 'token-2022-transfer-hook'),
    false,
  )
  assert.equal(sumFindingPoints(pyusdRes), 63)
  assert.ok(pyusdRes.controlContextNotice)
  console.log(
    'PASS PYUSD fixture: 63/100 (High Risk), Token-2022 25-pt cap, null transferHook ignored, controlContextNotice active',
  )

  // 5. New Legitimate Launch fixture (32/100, Moderate Risk)
  const newLaunchRes = evaluateTokenRisk(
    makeCleanSignals({
      age: { firstPoolCreatedAt: crit({ ageDays: 3, iso: '2026-12-02T00:00:00Z' }, 'Jupiter') },
      holders: {
        devBalancePct: pass(1, 'Jupiter'),
        holderCount: warn(250, 'Jupiter'),
        isVerified: warn({ tags: [], verified: false }, 'Jupiter'),
        topHoldersPct: pass(22, 'Jupiter'),
      },
      market: {
        liquidity: crit(8_000, 'CoinGecko Onchain'),
        pools: warn({ count: 1, topPoolSharePct: 100, topPools: [] }, 'CoinGecko Onchain'),
      },
      supplemental: {
        lpLockedPct: unk('Unavailable'),
        mutableMetadata: unk('Unavailable'),
      },
    }),
  )
  assert.equal(newLaunchRes.score, 32)
  assert.equal(newLaunchRes.category, 'Moderate Risk')
  assert.equal(newLaunchRes.criticalFindings.length, 0)
  console.log('PASS New Legitimate Launch fixture: 32/100 (Moderate Risk), 0 Critical findings')

  // 6. High-Risk Meme Rug fixture (without Dev Balance & Buy Skew = 91/100; with both = 100 clamped from 116)
  const memeBase = makeCleanSignals({
    age: { firstPoolCreatedAt: crit({ ageDays: 0.5, iso: '2026-12-05T12:00:00Z' }, 'Jupiter') },
    holders: {
      holderCount: warn(120, 'Jupiter'),
      isVerified: warn({ tags: [], verified: false }, 'Jupiter'),
      topHoldersPct: crit(68, 'Jupiter'),
    },
    market: {
      liquidity: crit(3_500, 'CoinGecko Onchain'),
      pools: warn({ count: 1, topPoolSharePct: 100, topPools: [] }, 'CoinGecko Onchain'),
    },
    onChain: {
      freezeAuthority: warn('FreezeRug111', 'Solana Mainnet RPC'),
      mintAuthority: crit('MintRug111', 'Solana Mainnet RPC'),
    },
    supplemental: { lpLockedPct: unk('Unavailable'), mutableMetadata: unk('Unavailable') },
  })
  const meme91 = evaluateTokenRisk(memeBase)
  assert.equal(meme91.score, 91)
  assert.equal(meme91.category, 'Critical Risk')
  assert.equal(meme91.controlContextNotice, null)

  const memeFull = evaluateTokenRisk({
    ...memeBase,
    holders: { ...memeBase.holders, devBalancePct: crit(18, 'Jupiter') },
    market: {
      ...memeBase.market,
      tradingActivity24h: crit(
        {
          buyRatioPct: 97,
          buyVolumeUsd: 40_000,
          buyers: 58,
          buys: 58,
          organicScore: 10,
          organicScoreLabel: 'low',
          sellVolumeUsd: 100,
          sellers: 2,
          sells: 2,
          uniqueTraders: 59,
          volumeToLiquidityRatio: 11,
        },
        'Jupiter',
      ),
    },
  })
  assert.equal(memeFull.rawUncappedPoints, 116)
  assert.equal(memeFull.score, 100)
  assert.equal(memeFull.category, 'Critical Risk')
  console.log('PASS High-Risk Meme Rug fixtures: 91/100 and 116->100/100 (Critical Risk)')

  // 7. Single-signal isolation: no single rule alone triggers High or Critical Risk
  const singleSignalMutations = [
    { onChain: { mintAuthority: warn('Mint111', 'Solana Mainnet RPC') } },
    { onChain: { freezeAuthority: warn('Freeze111', 'Solana Mainnet RPC') } },
    { market: { liquidity: crit(500, 'CoinGecko Onchain') } },
    { holders: { topHoldersPct: crit(90, 'Jupiter') } },
    { holders: { devBalancePct: crit(50, 'Jupiter') } },
    { age: { firstPoolCreatedAt: crit({ ageDays: 0.1, iso: '2026-12-05T20:00:00Z' }, 'Jupiter') } },
    {
      market: {
        tradingActivity24h: crit(
          {
            buyRatioPct: 99,
            buyVolumeUsd: 1000,
            buyers: 50,
            buys: 50,
            organicScore: 5,
            organicScoreLabel: 'low',
            sellVolumeUsd: 0,
            sellers: 0,
            sells: 0,
            uniqueTraders: 50,
            volumeToLiquidityRatio: 1,
          },
          'Jupiter',
        ),
      },
    },
  ]
  for (const mutation of singleSignalMutations) {
    const res = evaluateTokenRisk(makeCleanSignals(mutation))
    assert.ok(res.score !== null && res.score <= 25, `Single rule exceeded 25 pts: ${res.score}`)
    assert.notEqual(res.category, 'High Risk')
    assert.notEqual(res.category, 'Critical Risk')
  }
  console.log('PASS single-signal isolation: max <= 25 pts across all individual rules')

  // 8. Coverage Gate: 9/14 (64%) -> Insufficient Data; 10/14 (71%) -> Low Risk
  const coverage9of14 = evaluateTokenRisk(
    makeCleanSignals({
      age: { firstPoolCreatedAt: unk() },
      holders: { devBalancePct: unk(), holderCount: unk() },
      supplemental: { lpLockedPct: unk(), mutableMetadata: unk() },
    }),
  )
  assert.equal(coverage9of14.coverage.availableSignals, 9)
  assert.equal(coverage9of14.coverage.percentage, 64)
  assert.equal(coverage9of14.coverage.meetsMinimumBaseline, false)
  assert.equal(coverage9of14.score, null)
  assert.equal(coverage9of14.category, 'Insufficient Data')

  const coverage10of14 = evaluateTokenRisk(
    makeCleanSignals({
      holders: { devBalancePct: unk(), holderCount: unk() },
      supplemental: { lpLockedPct: unk(), mutableMetadata: unk() },
    }),
  )
  assert.equal(coverage10of14.coverage.availableSignals, 10)
  assert.equal(coverage10of14.coverage.percentage, 71)
  assert.equal(coverage10of14.coverage.meetsMinimumBaseline, true)
  assert.equal(coverage10of14.score, 0)
  assert.equal(coverage10of14.category, 'Low Risk')
  console.log('PASS coverage gate: 64% (9/14) -> Insufficient Data, 71% (10/14) -> Low Risk')

  // 9. Initialization & nonexistent account & partial failure consistency
  const nonexistent = evaluateTokenRisk(
    makeCleanSignals({
      onChain: {
        exists: false,
        freezeAuthority: unk('Mint not found'),
        isInitialized: null,
        mintAuthority: unk('Mint not found'),
        supply: unk('Mint not found'),
        token2022Extensions: unk('Mint not found'),
        tokenProgram: null,
      },
      sourceStatuses: { solanaRpc: { errorMessage: 'Mint not found', status: 'not_found' } },
    }),
  )
  assert.equal(nonexistent.category, 'Insufficient Data')
  assert.equal(nonexistent.score, null)

  const uninitialized = evaluateTokenRisk(
    makeCleanSignals({
      onChain: { exists: true, isInitialized: false },
    }),
  )
  assert.equal(uninitialized.category, 'Insufficient Data')
  assert.equal(uninitialized.score, null)
  assert.equal(
    uninitialized.criticalFindings.some((f) => f.id === 'invalid-mint-account'),
    true,
  )

  const rpcFailedPartial = evaluateTokenRisk(
    makeCleanSignals({
      market: { liquidity: crit(2000, 'Jupiter') },
      onChain: {
        exists: null,
        freezeAuthority: unk('RPC 429'),
        isInitialized: null,
        mintAuthority: unk('RPC 429'),
        supply: unk('RPC 429'),
        token2022Extensions: unk('RPC 429'),
        tokenProgram: null,
      },
      sourceStatuses: { solanaRpc: { errorMessage: '429', status: 'rate_limited' } },
    }),
  )
  assert.equal(rpcFailedPartial.category, 'Insufficient Data')
  assert.equal(rpcFailedPartial.score, null)
  assert.equal(rpcFailedPartial.partialRiskPoints, 18)
  console.log('PASS initialization & partial failure states (nonexistent, uninitialized, RPC failure)')

  // 10. Live integration evaluation: USDC, BONK, PYUSD, UNLISTED
  clearRiskDataCache()
  const usdcLive = evaluateTokenRisk(await fetchTokenRiskSignals('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'))
  assert.equal(usdcLive.category, 'Moderate Risk')
  assert.equal(usdcLive.score, 35)
  assert.ok(usdcLive.controlContextNotice)

  const bonkLive = evaluateTokenRisk(await fetchTokenRiskSignals('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'))
  assert.equal(bonkLive.category, 'Low Risk')
  assert.equal(bonkLive.score, 0)

  const pyusdLive = evaluateTokenRisk(await fetchTokenRiskSignals('2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'))
  assert.ok(pyusdLive.category === 'High Risk' || pyusdLive.category === 'Critical Risk')
  console.log(
    'PASS live evaluation:',
    JSON.stringify({
      usdc: {
        score: usdcLive.score,
        category: usdcLive.category,
        coverage: usdcLive.coverage.percentage,
        controlContextNotice: Boolean(usdcLive.controlContextNotice),
      },
      bonk: { score: bonkLive.score, category: bonkLive.category, coverage: bonkLive.coverage.percentage },
      pyusd: {
        score: pyusdLive.score,
        category: pyusdLive.category,
        coverage: pyusdLive.coverage.percentage,
      },
    }),
  )

  const unlistedLive = evaluateTokenRisk(await fetchTokenRiskSignals('7vcPHUScmNSjADCy9wq42562iDbofExMJYEgMLhKJB9N'))
  assert.equal(unlistedLive.category, 'Insufficient Data')
  assert.equal(unlistedLive.score, null)
  assert.equal(unlistedLive.coverage.percentage, 0)
  assert.equal(unlistedLive.unknownChecks.length, 14)
  console.log('PASS live UNLISTED: Insufficient Data, 0% coverage, 14 UNKNOWN checks')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
