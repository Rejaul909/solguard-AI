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

const { clearRiskDataCache, fetchTokenRiskSignals, resolveMainnetRpcUrl } = await import(
  repoUrl('src/features/risk-intelligence/data-access/risk-data-api.ts')
)
const { TokenScanError } = await import(repoUrl('src/features/scanner/data-access/token-scanner-api.ts'))

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const PYUSD = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'
const UNLISTED = '7vcPHUScmNSjADCy9wq42562iDbofExMJYEgMLhKJB9N'

const jsonResp = (status, body) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

async function main() {
  clearRiskDataCache()

  // 1. Validation & Mainnet RPC enforcement
  await assert.rejects(
    () => fetchTokenRiskSignals('   '),
    (err) => err instanceof TokenScanError && err.code === 'EMPTY_ADDRESS',
  )
  await assert.rejects(
    () => fetchTokenRiskSignals('not-a-solana-mint'),
    (err) => err instanceof TokenScanError && err.code === 'INVALID_ADDRESS',
  )
  assert.equal(resolveMainnetRpcUrl('https://api.devnet.solana.com'), 'https://api.mainnet-beta.solana.com')
  assert.equal(resolveMainnetRpcUrl('https://api.testnet.solana.com'), 'https://api.mainnet-beta.solana.com')
  assert.equal(
    resolveMainnetRpcUrl('https://mainnet.helius-rpc.com/?api-key=test'),
    'https://mainnet.helius-rpc.com/?api-key=test',
  )
  console.log('PASS validation & Mainnet-only RPC resolution')

  // 2. Total failures: 429, 503, network error, malformed JSON
  await assert.rejects(
    () => fetchTokenRiskSignals(BONK, { fetchImpl: async () => jsonResp(429, {}) }),
    (err) => err instanceof TokenScanError && err.code === 'RATE_LIMITED',
  )
  await assert.rejects(
    () => fetchTokenRiskSignals(BONK, { fetchImpl: async () => jsonResp(503, {}) }),
    (err) => err instanceof TokenScanError && err.code === 'API_UNAVAILABLE',
  )
  await assert.rejects(
    () =>
      fetchTokenRiskSignals(BONK, {
        fetchImpl: async () => {
          throw new TypeError('Network offline')
        },
      }),
    (err) => err instanceof TokenScanError && err.code === 'NETWORK_ERROR',
  )
  await assert.rejects(
    () => fetchTokenRiskSignals(BONK, { fetchImpl: async () => jsonResp(200, '{bad-json') }),
    (err) => err instanceof TokenScanError && err.code === 'UNEXPECTED_RESPONSE',
  )
  console.log('PASS total failure classification: 429, 503, NETWORK_ERROR, UNEXPECTED_RESPONSE')

  // 3. Partial source failure + Token-2022 + fresh RugCheck + suspicious buy skew
  const nowMs = Date.UTC(2026, 11, 5)
  const freshIso = new Date(nowMs - 2 * 24 * 60 * 60 * 1000).toISOString()

  const mockedToken2022 = await fetchTokenRiskSignals(PYUSD, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('mainnet-beta.solana.com')) {
        return jsonResp(200, {
          jsonrpc: '2.0',
          id: 1,
          result: {
            value: {
              owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
              data: {
                parsed: {
                  type: 'mint',
                  info: {
                    decimals: 6,
                    freezeAuthority: null,
                    isInitialized: true,
                    mintAuthority: null,
                    supply: '5000000000',
                    extensions: [
                      { extension: 'permanentDelegate', state: { delegate: 'DelegateAddr111' } },
                      {
                        extension: 'transferFeeConfig',
                        state: {
                          newerTransferFee: { transferFeeBasisPoints: 250, maximumFee: '100000' },
                          transferFeeConfigAuthority: 'FeeAuth111',
                        },
                      },
                      { extension: 'transferHook', state: { authority: 'HookAuth111', programId: 'HookProg111' } },
                    ],
                  },
                },
              },
            },
          },
        })
      }
      if (target.includes('coingecko.com') || target.includes('geckoterminal.com')) {
        return jsonResp(429, {})
      }
      if (target.includes('jup.ag')) {
        return jsonResp(200, [
          {
            id: PYUSD,
            name: 'Mock Token 2022',
            symbol: 'M22',
            decimals: 6,
            isVerified: false,
            holderCount: 420,
            liquidity: 50000,
            firstPool: { createdAt: freshIso },
            audit: { topHoldersPercentage: 45, devBalancePercentage: 2 },
            stats24h: { numBuys: 49, numSells: 1, numTraders: 12 },
          },
        ])
      }
      if (target.includes('rugcheck.xyz')) {
        return jsonResp(200, {
          detectedAt: freshIso,
          tokenMeta: { mutable: true },
          markets: [{ lp: { baseUSD: 10000, quoteUSD: 10000, lpLockedPct: 80 } }],
        })
      }
      throw new Error('Unexpected URL ' + target)
    },
  })

  assert.equal(mockedToken2022.onChain.tokenProgram, 'spl-token-2022')
  assert.equal(mockedToken2022.onChain.mintAuthority.status, 'PASS')
  assert.equal(mockedToken2022.onChain.token2022Extensions.status, 'CRITICAL')
  assert.equal(mockedToken2022.onChain.token2022Extensions.value?.permanentDelegate, 'DelegateAddr111')
  assert.equal(mockedToken2022.onChain.token2022Extensions.value?.transferFeeBps, 250)
  assert.equal(mockedToken2022.onChain.token2022Extensions.value?.transferHookProgramId, 'HookProg111')
  assert.equal(mockedToken2022.market.marketCapUsd.status, 'UNKNOWN')
  assert.equal(mockedToken2022.sourceStatuses.marketData.status, 'rate_limited')
  assert.equal(mockedToken2022.market.liquidity.status, 'WARN')
  assert.equal(mockedToken2022.market.liquidity.source, 'Jupiter')
  assert.equal(mockedToken2022.holders.topHoldersPct.status, 'WARN')
  assert.equal(mockedToken2022.market.tradingActivity24h.status, 'CRITICAL')
  assert.equal(mockedToken2022.supplemental.isStale, false)
  assert.equal(mockedToken2022.supplemental.lpLockedPct.status, 'PASS')
  assert.equal(mockedToken2022.supplemental.mutableMetadata.status, 'WARN')
  console.log('PASS mocked Token-2022, partial 429 preservation, fresh RugCheck, and buy-skew detection')

  // 4. Stale RugCheck must mark supplemental fields as UNKNOWN
  const staleIso = new Date(nowMs - 120 * 24 * 60 * 60 * 1000).toISOString()
  const staleRcResult = await fetchTokenRiskSignals(USDC, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('rugcheck.xyz')) {
        return jsonResp(200, {
          detectedAt: staleIso,
          tokenMeta: { mutable: false },
          markets: [{ lp: { baseUSD: 10000, quoteUSD: 10000, lpLockedPct: 99 } }],
        })
      }
      return jsonResp(404, {})
    },
  })
  assert.equal(staleRcResult.supplemental.isStale, true)
  assert.equal(staleRcResult.supplemental.lpLockedPct.status, 'UNKNOWN')
  assert.equal(staleRcResult.supplemental.lpLockedPct.value, null)
  assert.equal(staleRcResult.supplemental.mutableMetadata.status, 'UNKNOWN')
  console.log('PASS stale RugCheck forced to UNKNOWN')

  // 4b. Deterministic Solana DEX volumeToLiquidityRatio vs CoinGecko global volume tests
  // Case A: GT Solana DEX volume (2x) used instead of huge CoinGecko global volume (400x)
  const dexVsGlobal = await fetchTokenRiskSignals(USDC, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('coingecko.com')) {
        return jsonResp(200, {
          id: 'usd-coin',
          name: 'USDC',
          symbol: 'usdc',
          market_data: {
            current_price: { usd: 1 },
            total_volume: { usd: 40_000_000_000 },
            market_cap: { usd: 60_000_000_000 },
          },
        })
      }
      if (target.includes('geckoterminal.com')) {
        return jsonResp(200, {
          data: {
            attributes: {
              name: 'USDC',
              symbol: 'USDC',
              total_reserve_in_usd: '100000000',
              volume_usd: { h24: '200000000' },
            },
          },
          included: [],
        })
      }
      return jsonResp(404, {})
    },
  })
  assert.equal(dexVsGlobal.market.volume24hUsd.value, 40_000_000_000)
  assert.equal(dexVsGlobal.market.tradingActivity24h.status, 'PASS')
  assert.equal(dexVsGlobal.market.tradingActivity24h.value?.dexVolume24hUsd, 200_000_000)
  assert.equal(dexVsGlobal.market.tradingActivity24h.value?.volumeToLiquidityRatio, 2)

  // Case B: Jupiter Solana DEX volume fallback triggers WARN (>15x) when GT lacks volume
  const jupDexFallback = await fetchTokenRiskSignals(BONK, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('coingecko.com')) {
        return jsonResp(200, {
          id: 'bonk',
          name: 'Bonk',
          symbol: 'bonk',
          market_data: { current_price: { usd: 0.00001 }, total_volume: { usd: 500_000 } },
        })
      }
      if (target.includes('geckoterminal.com')) {
        return jsonResp(200, {
          data: { attributes: { name: 'Bonk', symbol: 'BONK', total_reserve_in_usd: '100000' } },
          included: [],
        })
      }
      if (target.includes('jup.ag')) {
        return jsonResp(200, [
          {
            id: BONK,
            name: 'Bonk',
            symbol: 'BONK',
            stats24h: { buyVolume: 900_000, sellVolume: 900_000, numBuys: 50, numSells: 50, numTraders: 30 },
          },
        ])
      }
      return jsonResp(404, {})
    },
  })
  assert.equal(jupDexFallback.market.tradingActivity24h.status, 'WARN')
  assert.equal(jupDexFallback.market.tradingActivity24h.value?.dexVolume24hUsd, 1_800_000)
  assert.equal(jupDexFallback.market.tradingActivity24h.value?.volumeToLiquidityRatio, 18)

  // Case C: Only CoinGecko global volume present (no Solana DEX volume/txns/organic) -> must be UNKNOWN, never PASS
  const globalOnlyUnknown = await fetchTokenRiskSignals(USDC, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('coingecko.com')) {
        return jsonResp(200, {
          id: 'usd-coin',
          name: 'USDC',
          symbol: 'usdc',
          market_data: { current_price: { usd: 1 }, total_volume: { usd: 50_000_000 } },
        })
      }
      return jsonResp(404, {})
    },
  })
  assert.equal(globalOnlyUnknown.market.volume24hUsd.value, 50_000_000)
  assert.equal(globalOnlyUnknown.market.tradingActivity24h.status, 'UNKNOWN')
  assert.equal(globalOnlyUnknown.market.tradingActivity24h.value, null)

  // Case D: Valid buys/sells with missing volume -> ratio must be null (not 0), buys/sells still checked
  const missingVolWithTxns = await fetchTokenRiskSignals(BONK, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('jup.ag')) {
        return jsonResp(200, [
          {
            id: BONK,
            name: 'Bonk',
            symbol: 'BONK',
            liquidity: 100_000,
            stats24h: { numBuys: 25, numSells: 25, numTraders: 20 },
          },
        ])
      }
      return jsonResp(404, {})
    },
  })
  assert.equal(missingVolWithTxns.market.tradingActivity24h.status, 'PASS')
  assert.equal(missingVolWithTxns.market.tradingActivity24h.value?.dexVolume24hUsd, null)
  assert.equal(missingVolWithTxns.market.tradingActivity24h.value?.volumeToLiquidityRatio, null)

  // Case E: Zero trades & missing DEX volume -> must be UNKNOWN, not PASS
  const zeroTradesUnknown = await fetchTokenRiskSignals(BONK, {
    nowMs,
    fetchImpl: async (url) => {
      const target = String(url)
      if (target.includes('jup.ag')) {
        return jsonResp(200, [
          {
            id: BONK,
            name: 'Bonk',
            symbol: 'BONK',
            stats24h: { numBuys: 0, numSells: 0, numTraders: 0 },
          },
        ])
      }
      return jsonResp(404, {})
    },
  })
  assert.equal(zeroTradesUnknown.market.tradingActivity24h.status, 'UNKNOWN')
  assert.equal(zeroTradesUnknown.market.tradingActivity24h.value, null)
  console.log('PASS deterministic Solana DEX volumeToLiquidityRatio & missing-volume tests (Cases A-E)')

  // 5. Live API checks: USDC, BONK, PYUSD, Unlisted + Cache hit
  clearRiskDataCache()
  const usdcLive = await fetchTokenRiskSignals(USDC)
  assert.equal(usdcLive.onChain.exists, true)
  assert.equal(usdcLive.onChain.tokenProgram, 'spl-token')
  assert.equal(usdcLive.onChain.mintAuthority.status, 'WARN')
  assert.equal(usdcLive.onChain.freezeAuthority.status, 'WARN')
  assert.equal(usdcLive.identity.decimals, 6)
  assert.ok((usdcLive.market.liquidity.value ?? 0) > 1_000_000)
  assert.equal(usdcLive.holders.isVerified.value?.verified, true)
  assert.ok(usdcLive.coverage.availableSignals >= 10)
  console.log(
    'PASS live USDC:',
    JSON.stringify({
      program: usdcLive.onChain.tokenProgram,
      mintAuth: usdcLive.onChain.mintAuthority.status,
      freezeAuth: usdcLive.onChain.freezeAuthority.status,
      liq: Math.round(usdcLive.market.liquidity.value ?? 0),
      topHoldersPct: usdcLive.holders.topHoldersPct.value?.toFixed(2),
      ageDays: Math.round(usdcLive.age.firstPoolCreatedAt.value?.ageDays ?? 0),
      coverage: usdcLive.coverage,
    }),
  )

  // Verify cache hit on second call
  const usdcCached = await fetchTokenRiskSignals(USDC)
  assert.equal(usdcCached.fromCache, true)
  assert.equal(usdcCached.fetchedAt, usdcLive.fetchedAt)
  console.log('PASS live cache hit on repeat USDC fetch')

  const bonkLive = await fetchTokenRiskSignals(BONK)
  assert.equal(bonkLive.onChain.exists, true)
  assert.equal(bonkLive.onChain.mintAuthority.status, 'PASS')
  assert.equal(bonkLive.onChain.freezeAuthority.status, 'PASS')
  assert.equal(bonkLive.supplemental.isStale, true)
  assert.equal(bonkLive.supplemental.lpLockedPct.status, 'UNKNOWN')
  console.log(
    'PASS live BONK:',
    JSON.stringify({
      mintAuth: bonkLive.onChain.mintAuthority.status,
      freezeAuth: bonkLive.onChain.freezeAuthority.status,
      buys24h: bonkLive.market.tradingActivity24h.value?.buys,
      sells24h: bonkLive.market.tradingActivity24h.value?.sells,
      rcStale: bonkLive.supplemental.isStale,
      coverage: bonkLive.coverage,
    }),
  )

  const pyusdLive = await fetchTokenRiskSignals(PYUSD)
  assert.equal(pyusdLive.onChain.exists, true)
  assert.equal(pyusdLive.onChain.tokenProgram, 'spl-token-2022')
  assert.equal(pyusdLive.onChain.token2022Extensions.status, 'CRITICAL')
  assert.ok(pyusdLive.onChain.token2022Extensions.value?.permanentDelegate)
  console.log(
    'PASS live PYUSD (Token-2022):',
    JSON.stringify({
      program: pyusdLive.onChain.tokenProgram,
      extStatus: pyusdLive.onChain.token2022Extensions.status,
      extensions: pyusdLive.onChain.token2022Extensions.value?.extensionNames,
      coverage: pyusdLive.coverage,
    }),
  )

  const unlistedLive = await fetchTokenRiskSignals(UNLISTED)
  assert.equal(unlistedLive.onChain.exists, false)
  assert.equal(unlistedLive.onChain.mintAuthority.status, 'UNKNOWN')
  assert.equal(unlistedLive.market.liquidity.status, 'UNKNOWN')
  assert.equal(unlistedLive.coverage.availableSignals, 0)
  console.log('PASS live UNLISTED mint: 0% coverage, all signals UNKNOWN')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
