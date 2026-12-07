import type { RawTokenRiskSignals, RiskSignalField } from '@/features/risk-intelligence/data-access/risk-data-api'

export type RiskCategory = 'Critical Risk' | 'High Risk' | 'Insufficient Data' | 'Low Risk' | 'Moderate Risk'

export type RiskFindingSeverity = 'CRITICAL' | 'PASS' | 'UNKNOWN' | 'WARN'

export type RiskFindingGroup = 'age' | 'authority' | 'holders' | 'liquidity' | 'market' | 'metadata' | 'supply'

export interface RiskFinding {
  evidence: string
  group: RiskFindingGroup
  id: string
  points: number
  severity: RiskFindingSeverity
  source: string | null
  title: string
}

export interface TokenRiskCoverage {
  availableSignals: number
  meetsMinimumBaseline: boolean
  percentage: number
  totalSignals: number
}

export interface TokenRiskAssessment {
  category: RiskCategory
  controlContextNotice: string | null
  coverage: TokenRiskCoverage
  criticalFindings: RiskFinding[]
  disclaimer: string
  mintAddress: string
  missingBaselineReasons: string[]
  partialRiskPoints: number
  rawUncappedPoints: number
  score: number | null
  unknownChecks: RiskFinding[]
  verifiedChecks: RiskFinding[]
  warnings: RiskFinding[]
}

export const RISK_ASSESSMENT_DISCLAIMER =
  'Informational risk indicators derived from public Solana on-chain and market data. Does not verify off-chain legal custody or guarantee token safety.'

const MINIMUM_COVERAGE_PCT = 65
const MAX_TOKEN_2022_EXTENSION_POINTS = 25
const TOTAL_TRACKED_SIGNALS = 14

const CONTROL_CONTEXT_NOTICE_TEXT =
  'Score reflects active on-chain issuer or Token-2022 control privileges (such as Mint, Freeze, Permanent Delegate, or Metadata Update authorities), not suspected fraud. Market liquidity, holder distribution, and trading activity checks passed. Regulated custodial tokens intentionally retain these controls; verify the official issuer independently.'

interface InternalFinding extends RiskFinding {
  isIssuerControlSignal?: boolean
}

function computeCoverageFromSignals(signals: RawTokenRiskSignals) {
  const tracked: { field: RiskSignalField<unknown>; group: RiskFindingGroup; id: string; title: string }[] = [
    { field: signals.onChain.mintAuthority, group: 'authority', id: 'mint-authority', title: 'Mint Authority' },
    { field: signals.onChain.freezeAuthority, group: 'authority', id: 'freeze-authority', title: 'Freeze Authority' },
    { field: signals.onChain.supply, group: 'supply', id: 'token-supply', title: 'Token Supply' },
    {
      field: signals.onChain.token2022Extensions,
      group: 'authority',
      id: 'token-2022-extensions',
      title: 'Token Program & Extensions',
    },
    { field: signals.market.liquidity, group: 'liquidity', id: 'dex-liquidity', title: 'DEX Liquidity Depth' },
    { field: signals.market.pools, group: 'liquidity', id: 'liquidity-pools', title: 'Liquidity Pool Distribution' },
    {
      field: signals.market.tradingActivity24h,
      group: 'market',
      id: 'trading-activity-24h',
      title: '24h Trading Activity',
    },
    {
      field: signals.holders.topHoldersPct,
      group: 'holders',
      id: 'top-holder-concentration',
      title: 'Top Holder Concentration',
    },
    {
      field: signals.holders.devBalancePct,
      group: 'holders',
      id: 'deployer-balance',
      title: 'Deployer Wallet Balance',
    },
    { field: signals.holders.holderCount, group: 'holders', id: 'holder-count', title: 'Holder Count' },
    { field: signals.holders.isVerified, group: 'holders', id: 'catalog-verification', title: 'Catalog Verification' },
    { field: signals.age.firstPoolCreatedAt, group: 'age', id: 'first-pool-age', title: 'First Liquidity Pool Age' },
    { field: signals.supplemental.lpLockedPct, group: 'liquidity', id: 'lp-lock-pct', title: 'LP Lock Percentage' },
    {
      field: signals.supplemental.mutableMetadata,
      group: 'metadata',
      id: 'metadata-mutability',
      title: 'Metadata Mutability',
    },
  ]

  const availableSignals = tracked.filter((entry) => entry.field.status !== 'UNKNOWN').length
  const percentage = Math.round((availableSignals / TOTAL_TRACKED_SIGNALS) * 100)
  const unknownChecks: InternalFinding[] = tracked
    .filter((entry) => entry.field.status === 'UNKNOWN')
    .map((entry) => ({
      evidence: entry.field.reason,
      group: entry.group,
      id: entry.id,
      points: 0,
      severity: 'UNKNOWN',
      source: entry.field.source,
      title: entry.title,
    }))

  return {
    availableSignals,
    percentage,
    totalSignals: TOTAL_TRACKED_SIGNALS,
    unknownChecks,
  }
}

function classifyScoreToCategory(score: number): Exclude<RiskCategory, 'Insufficient Data'> {
  if (score <= 24) {
    return 'Low Risk'
  }
  if (score <= 49) {
    return 'Moderate Risk'
  }
  if (score <= 74) {
    return 'High Risk'
  }
  return 'Critical Risk'
}

/**
 * Deterministically evaluate normalized Phase 5.2 token signals into a 0–100 risk score,
 * explicit category, and separated Critical / Warning / Verified / Unknown evidence lists.
 */
export function evaluateTokenRisk(signals: RawTokenRiskSignals): TokenRiskAssessment {
  const coverageInfo = computeCoverageFromSignals(signals)
  const findings: InternalFinding[] = []
  const missingBaselineReasons: string[] = []

  const isInitializedMint =
    signals.sourceStatuses.solanaRpc.status === 'ok' &&
    signals.onChain.exists === true &&
    signals.onChain.isInitialized === true

  if (signals.onChain.exists === false) {
    missingBaselineReasons.push('Mint account does not exist on Solana Mainnet.')
  } else if (signals.onChain.exists === true && signals.onChain.isInitialized !== true) {
    missingBaselineReasons.push('Address exists on-chain but is not a valid initialized SPL Mint account.')
    findings.push({
      evidence: 'On-chain account is uninitialized or not a parsed SPL Mint account.',
      group: 'supply',
      id: 'invalid-mint-account',
      points: 0,
      severity: 'CRITICAL',
      source: 'Solana Mainnet RPC',
      title: 'Invalid or Uninitialized Mint Account',
    })
  } else if (signals.sourceStatuses.solanaRpc.status !== 'ok') {
    missingBaselineReasons.push(
      signals.sourceStatuses.solanaRpc.errorMessage ?? 'Solana Mainnet RPC authority data is unavailable.',
    )
  }

  if (signals.onChain.mintAuthority.status === 'UNKNOWN' || signals.onChain.freezeAuthority.status === 'UNKNOWN') {
    missingBaselineReasons.push('Core on-chain Mint or Freeze Authority state is unknown.')
  }

  if (signals.market.liquidity.status === 'UNKNOWN' && signals.holders.topHoldersPct.status === 'UNKNOWN') {
    missingBaselineReasons.push('Both DEX liquidity and top holder concentration are unavailable.')
  }

  if (coverageInfo.percentage < MINIMUM_COVERAGE_PCT) {
    missingBaselineReasons.push(
      `Data coverage is ${coverageInfo.percentage}% (${coverageInfo.availableSignals}/${coverageInfo.totalSignals} signals), below the ${MINIMUM_COVERAGE_PCT}% minimum required for classification.`,
    )
  }

  // Rule 1: Mint Authority (max 20)
  if (signals.onChain.mintAuthority.status !== 'UNKNOWN') {
    const mintAuth = signals.onChain.mintAuthority.value
    if (mintAuth === null) {
      findings.push({
        evidence: 'Mint authority is revoked (null); no new tokens can be minted.',
        group: 'authority',
        id: 'mint-authority',
        points: 0,
        severity: 'PASS',
        source: signals.onChain.mintAuthority.source,
        title: 'Mint Authority Revoked',
      })
    } else {
      findings.push({
        evidence: `Active mint authority (${mintAuth}) can mint additional token supply. SolGuard AI cannot verify off-chain issuer legitimacy from on-chain data alone.`,
        group: 'authority',
        id: 'mint-authority',
        isIssuerControlSignal: true,
        points: 20,
        severity: 'CRITICAL',
        source: signals.onChain.mintAuthority.source,
        title: 'Mint Authority Active',
      })
    }
  }

  // Rule 2: Freeze Authority (max 15)
  if (signals.onChain.freezeAuthority.status !== 'UNKNOWN') {
    const freezeAuth = signals.onChain.freezeAuthority.value
    if (freezeAuth === null) {
      findings.push({
        evidence: 'Freeze authority is revoked (null); holder accounts cannot be frozen.',
        group: 'authority',
        id: 'freeze-authority',
        points: 0,
        severity: 'PASS',
        source: signals.onChain.freezeAuthority.source,
        title: 'Freeze Authority Revoked',
      })
    } else {
      findings.push({
        evidence: `Active freeze authority (${freezeAuth}) can freeze holder token accounts.`,
        group: 'authority',
        id: 'freeze-authority',
        isIssuerControlSignal: true,
        points: 15,
        severity: 'WARN',
        source: signals.onChain.freezeAuthority.source,
        title: 'Freeze Authority Active',
      })
    }
  }

  // Rule 3: Token Supply for initialized mints (max 8)
  if (isInitializedMint && signals.onChain.supply.status !== 'UNKNOWN' && signals.onChain.supply.value) {
    const supply = signals.onChain.supply.value
    if (supply.rawSupply === '0') {
      findings.push({
        evidence: `Initialized mint currently reports 0 raw supply (${supply.decimals} decimals).`,
        group: 'supply',
        id: 'token-supply',
        points: 8,
        severity: 'WARN',
        source: signals.onChain.supply.source,
        title: 'Zero Token Supply',
      })
    } else {
      const uiText =
        supply.uiSupply !== null
          ? supply.uiSupply.toLocaleString('en-US', { maximumFractionDigits: 4 })
          : supply.rawSupply
      findings.push({
        evidence: `Verified on-chain supply of ${uiText} tokens (${supply.decimals} decimals).`,
        group: 'supply',
        id: 'token-supply',
        points: 0,
        severity: 'PASS',
        source: signals.onChain.supply.source,
        title: 'Token Supply Verified',
      })
    }
  }

  // Rule 4: Token-2022 Extensions (max 25 capped)
  if (signals.onChain.token2022Extensions.status !== 'UNKNOWN' && signals.onChain.token2022Extensions.value) {
    const ext = signals.onChain.token2022Extensions.value
    if (signals.onChain.tokenProgram === 'spl-token') {
      findings.push({
        evidence: 'Classic SPL Token program with no Token-2022 extensions.',
        group: 'authority',
        id: 'token-2022-extensions',
        points: 0,
        severity: 'PASS',
        source: signals.onChain.token2022Extensions.source,
        title: 'Standard SPL Token Program',
      })
    } else {
      let remainingExtCap = MAX_TOKEN_2022_EXTENSION_POINTS
      let anyRiskyExt = false

      if (ext.permanentDelegate !== null) {
        anyRiskyExt = true
        const pts = Math.min(20, remainingExtCap)
        remainingExtCap -= pts
        findings.push({
          evidence: `Token-2022 permanent delegate (${ext.permanentDelegate}) can transfer or burn tokens from any holder account without user approval.`,
          group: 'authority',
          id: 'token-2022-permanent-delegate',
          isIssuerControlSignal: true,
          points: pts,
          severity: 'CRITICAL',
          source: signals.onChain.token2022Extensions.source,
          title: 'Token-2022 Permanent Delegate Active',
        })
      }

      if (ext.transferHookProgramId !== null) {
        anyRiskyExt = true
        const pts = Math.min(15, remainingExtCap)
        remainingExtCap -= pts
        findings.push({
          evidence: `Token-2022 transfer hook invokes custom program (${ext.transferHookProgramId}) on transfers.`,
          group: 'authority',
          id: 'token-2022-transfer-hook',
          points: pts,
          severity: 'CRITICAL',
          source: signals.onChain.token2022Extensions.source,
          title: 'Token-2022 Transfer Hook Active',
        })
      }

      if (ext.transferFeeBps !== null && ext.transferFeeBps > 500) {
        anyRiskyExt = true
        const pts = Math.min(16, remainingExtCap)
        remainingExtCap -= pts
        findings.push({
          evidence: `Token-2022 transfer fee is ${ext.transferFeeBps} bps (${(ext.transferFeeBps / 100).toFixed(2)}%).`,
          group: 'authority',
          id: 'token-2022-transfer-fee',
          points: pts,
          severity: 'CRITICAL',
          source: signals.onChain.token2022Extensions.source,
          title: 'High Token-2022 Transfer Fee',
        })
      } else if (ext.transferFeeBps !== null && ext.transferFeeBps > 0) {
        anyRiskyExt = true
        const pts = Math.min(8, remainingExtCap)
        remainingExtCap -= pts
        findings.push({
          evidence: `Token-2022 transfer fee is ${ext.transferFeeBps} bps (${(ext.transferFeeBps / 100).toFixed(2)}%).`,
          group: 'authority',
          id: 'token-2022-transfer-fee',
          points: pts,
          severity: 'WARN',
          source: signals.onChain.token2022Extensions.source,
          title: 'Token-2022 Transfer Fee Active',
        })
      } else if (ext.transferFeeBps === 0 && ext.transferFeeConfigAuthority !== null) {
        anyRiskyExt = true
        const pts = Math.min(4, remainingExtCap)
        remainingExtCap -= pts
        findings.push({
          evidence: `Transfer fee is currently 0 bps, but fee config authority (${ext.transferFeeConfigAuthority}) can enable fees later.`,
          group: 'authority',
          id: 'token-2022-transfer-fee-authority',
          isIssuerControlSignal: true,
          points: pts,
          severity: 'WARN',
          source: signals.onChain.token2022Extensions.source,
          title: 'Token-2022 Fee Config Authority Active',
        })
      }

      if (ext.mintCloseAuthority !== null || ext.nonTransferable) {
        anyRiskyExt = true
        const rawPts = 4
        const pts = Math.min(rawPts, remainingExtCap)
        remainingExtCap -= pts
        const details = [
          ext.mintCloseAuthority ? `mintCloseAuthority (${ext.mintCloseAuthority})` : null,
          ext.nonTransferable ? 'nonTransferable' : null,
        ].filter(Boolean)
        findings.push({
          evidence: `Token-2022 extension(s) enabled: ${details.join(', ')}.${pts < rawPts ? ` Capped at ${MAX_TOKEN_2022_EXTENSION_POINTS} pts max across Token-2022 rules.` : ''}`,
          group: 'authority',
          id: 'token-2022-close-or-nontransferable',
          isIssuerControlSignal: true,
          points: pts,
          severity: 'WARN',
          source: signals.onChain.token2022Extensions.source,
          title: 'Token-2022 Mint Close / Non-Transferable Extension',
        })
      }

      if (!anyRiskyExt) {
        findings.push({
          evidence:
            ext.extensionNames.length > 0
              ? `Token-2022 extensions present without high-privilege transfer/delegate risks (${ext.extensionNames.join(', ')}).`
              : 'Token-2022 mint with no active extensions.',
          group: 'authority',
          id: 'token-2022-extensions',
          points: 0,
          severity: 'PASS',
          source: signals.onChain.token2022Extensions.source,
          title: 'Token-2022 Extensions Checked',
        })
      }
    }
  }

  // Rule 5: DEX Liquidity Depth (max 18)
  if (signals.market.liquidity.status !== 'UNKNOWN' && signals.market.liquidity.value !== null) {
    const liq = signals.market.liquidity.value
    const ageDays = signals.age.firstPoolCreatedAt.value?.ageDays ?? null
    const mintRevoked = signals.onChain.mintAuthority.status === 'PASS' && signals.onChain.mintAuthority.value === null
    const freezeRevoked =
      signals.onChain.freezeAuthority.status === 'PASS' && signals.onChain.freezeAuthority.value === null

    if (liq >= 100_000) {
      findings.push({
        evidence: `Tracked DEX liquidity is $${Math.round(liq).toLocaleString('en-US')}.`,
        group: 'liquidity',
        id: 'dex-liquidity',
        points: 0,
        severity: 'PASS',
        source: signals.market.liquidity.source,
        title: 'Healthy DEX Liquidity',
      })
    } else if (liq >= 10_000) {
      findings.push({
        evidence: `Moderate DEX liquidity ($${Math.round(liq).toLocaleString('en-US')}) increases price slippage exposure.`,
        group: 'liquidity',
        id: 'dex-liquidity',
        points: 8,
        severity: 'WARN',
        source: signals.market.liquidity.source,
        title: 'Moderate DEX Liquidity',
      })
    } else if (ageDays !== null && ageDays < 14 && mintRevoked && freezeRevoked) {
      findings.push({
        evidence: `Low DEX liquidity ($${liq.toFixed(2)}) on a young (< 14d) token with Mint & Freeze authorities revoked.`,
        group: 'liquidity',
        id: 'dex-liquidity',
        points: 12,
        severity: 'WARN',
        source: signals.market.liquidity.source,
        title: 'Low Liquidity on New Launch',
      })
    } else {
      findings.push({
        evidence: `Shallow DEX liquidity ($${liq.toFixed(2)}) poses high slippage and exit liquidity risk.`,
        group: 'liquidity',
        id: 'dex-liquidity',
        points: 18,
        severity: 'CRITICAL',
        source: signals.market.liquidity.source,
        title: 'Shallow DEX Liquidity',
      })
    }
  }

  // Rule 6: Pool Concentration & LP Lock (max 13: 5 + 8)
  if (signals.market.pools.status !== 'UNKNOWN' && signals.market.pools.value) {
    const pools = signals.market.pools.value
    if (pools.count === 1 && pools.topPoolSharePct !== null && pools.topPoolSharePct > 90) {
      findings.push({
        evidence: `Single tracked pool holds ${pools.topPoolSharePct.toFixed(1)}% of observed DEX liquidity.`,
        group: 'liquidity',
        id: 'liquidity-pools',
        points: 5,
        severity: 'WARN',
        source: signals.market.pools.source,
        title: 'Single-Pool Liquidity Concentration',
      })
    } else {
      findings.push({
        evidence:
          pools.topPoolSharePct !== null
            ? `Observed ${pools.count} DEX pool(s); top pool share is ${pools.topPoolSharePct.toFixed(1)}%.`
            : `Observed ${pools.count} DEX pool(s).`,
        group: 'liquidity',
        id: 'liquidity-pools',
        points: 0,
        severity: 'PASS',
        source: signals.market.pools.source,
        title: 'Liquidity Pool Distribution',
      })
    }
  }

  if (signals.supplemental.lpLockedPct.status !== 'UNKNOWN' && signals.supplemental.lpLockedPct.value !== null) {
    const lpLocked = signals.supplemental.lpLockedPct.value
    if (lpLocked >= 80) {
      findings.push({
        evidence: `Estimated ${lpLocked.toFixed(1)}% of tracked LP tokens are locked.`,
        group: 'liquidity',
        id: 'lp-lock-pct',
        points: 0,
        severity: 'PASS',
        source: signals.supplemental.lpLockedPct.source,
        title: 'LP Liquidity Locked',
      })
    } else if (lpLocked >= 10) {
      findings.push({
        evidence: `Partially locked LP (${lpLocked.toFixed(1)}% locked across tracked markets).`,
        group: 'liquidity',
        id: 'lp-lock-pct',
        points: 3,
        severity: 'WARN',
        source: signals.supplemental.lpLockedPct.source,
        title: 'Partial LP Lock',
      })
    } else {
      findings.push({
        evidence: `Low LP lock ratio (${lpLocked.toFixed(1)}% locked); LP withdrawal risk remains.`,
        group: 'liquidity',
        id: 'lp-lock-pct',
        points: 8,
        severity: 'WARN',
        source: signals.supplemental.lpLockedPct.source,
        title: 'Low LP Lock Percentage',
      })
    }
  }

  // Rule 7: Top Holder Concentration (max 15)
  if (signals.holders.topHoldersPct.status !== 'UNKNOWN' && signals.holders.topHoldersPct.value !== null) {
    const pct = signals.holders.topHoldersPct.value
    const commonContext = '(may include exchange custody, treasury, or liquidity pool vaults)'
    if (pct <= 35) {
      findings.push({
        evidence: `Top indexed token accounts hold ${pct.toFixed(2)}% of supply ${commonContext}.`,
        group: 'holders',
        id: 'top-holder-concentration',
        points: 0,
        severity: 'PASS',
        source: signals.holders.topHoldersPct.source,
        title: 'Top Holder Concentration Within Threshold',
      })
    } else if (pct <= 60) {
      findings.push({
        evidence: `Top indexed token accounts hold ${pct.toFixed(2)}% of supply ${commonContext}.`,
        group: 'holders',
        id: 'top-holder-concentration',
        points: 8,
        severity: 'WARN',
        source: signals.holders.topHoldersPct.source,
        title: 'Elevated Top Account Concentration',
      })
    } else {
      findings.push({
        evidence: `Top indexed token accounts hold ${pct.toFixed(2)}% of supply ${commonContext}.`,
        group: 'holders',
        id: 'top-holder-concentration',
        points: 15,
        severity: 'CRITICAL',
        source: signals.holders.topHoldersPct.source,
        title: 'High Top Account Concentration',
      })
    }
  }

  // Rule 8: Deployer Balance (max 10; devMints explicitly excluded)
  if (signals.holders.devBalancePct.status !== 'UNKNOWN' && signals.holders.devBalancePct.value !== null) {
    const devPct = signals.holders.devBalancePct.value
    if (devPct <= 5) {
      findings.push({
        evidence: `Deployer wallet holds ${devPct.toFixed(4)}% of supply.`,
        group: 'holders',
        id: 'deployer-balance',
        points: 0,
        severity: 'PASS',
        source: signals.holders.devBalancePct.source,
        title: 'Low Deployer Share',
      })
    } else if (devPct <= 15) {
      findings.push({
        evidence: `Deployer wallet holds ${devPct.toFixed(2)}% of supply.`,
        group: 'holders',
        id: 'deployer-balance',
        points: 6,
        severity: 'WARN',
        source: signals.holders.devBalancePct.source,
        title: 'Moderate Deployer Balance',
      })
    } else {
      findings.push({
        evidence: `Deployer wallet retains ${devPct.toFixed(2)}% of token supply.`,
        group: 'holders',
        id: 'deployer-balance',
        points: 10,
        severity: 'CRITICAL',
        source: signals.holders.devBalancePct.source,
        title: 'High Deployer Balance',
      })
    }
  }

  // Rule 9: Holder Base & Catalog Verification (max 8: 4 + 4)
  if (signals.holders.holderCount.status !== 'UNKNOWN' && signals.holders.holderCount.value !== null) {
    const count = signals.holders.holderCount.value
    if (count < 500) {
      findings.push({
        evidence: `Small holder base (${Math.round(count).toLocaleString('en-US')} holders indexed).`,
        group: 'holders',
        id: 'holder-count',
        points: 4,
        severity: 'WARN',
        source: signals.holders.holderCount.source,
        title: 'Low Holder Count',
      })
    } else {
      findings.push({
        evidence: `${Math.round(count).toLocaleString('en-US')} token holders indexed.`,
        group: 'holders',
        id: 'holder-count',
        points: 0,
        severity: 'PASS',
        source: signals.holders.holderCount.source,
        title: 'Established Holder Base',
      })
    }
  }

  if (signals.holders.isVerified.status !== 'UNKNOWN' && signals.holders.isVerified.value) {
    const ver = signals.holders.isVerified.value
    if (ver.verified) {
      findings.push({
        evidence: `Listed as verified in Jupiter catalog${ver.tags.length > 0 ? ` (${ver.tags.join(', ')})` : ''}.`,
        group: 'holders',
        id: 'catalog-verification',
        points: 0,
        severity: 'PASS',
        source: signals.holders.isVerified.source,
        title: 'Verified in Token Catalog',
      })
    } else {
      findings.push({
        evidence: 'Not marked verified in Jupiter token catalog.',
        group: 'holders',
        id: 'catalog-verification',
        points: 4,
        severity: 'WARN',
        source: signals.holders.isVerified.source,
        title: 'Unverified Catalog Listing',
      })
    }
  }

  // Rule 10: Token / First Pool Age (max 10)
  if (signals.age.firstPoolCreatedAt.status !== 'UNKNOWN' && signals.age.firstPoolCreatedAt.value) {
    const { ageDays, iso } = signals.age.firstPoolCreatedAt.value
    if (ageDays >= 30) {
      findings.push({
        evidence: `Earliest tracked DEX pool is ${Math.floor(ageDays)} days old (${iso}).`,
        group: 'age',
        id: 'first-pool-age',
        points: 0,
        severity: 'PASS',
        source: signals.age.firstPoolCreatedAt.source,
        title: 'Established Pool History',
      })
    } else if (ageDays >= 7) {
      findings.push({
        evidence: `Earliest tracked DEX pool is ${Math.floor(ageDays)} days old (${iso}).`,
        group: 'age',
        id: 'first-pool-age',
        points: 4,
        severity: 'WARN',
        source: signals.age.firstPoolCreatedAt.source,
        title: 'Relatively Young Pool (< 30d)',
      })
    } else if (ageDays >= 1) {
      findings.push({
        evidence: `Earliest tracked DEX pool is ${Math.floor(ageDays)} day(s) old (${iso}).`,
        group: 'age',
        id: 'first-pool-age',
        points: 7,
        severity: 'WARN',
        source: signals.age.firstPoolCreatedAt.source,
        title: 'New Pool (< 7d)',
      })
    } else {
      const hasUnrevokedAuthority =
        signals.onChain.mintAuthority.value !== null || signals.onChain.freezeAuthority.value !== null
      const shallowLiquidity = signals.market.liquidity.value !== null && signals.market.liquidity.value < 10_000
      const severity: RiskFindingSeverity = hasUnrevokedAuthority || shallowLiquidity ? 'CRITICAL' : 'WARN'
      findings.push({
        evidence: `Earliest tracked DEX pool is under 24 hours old (${iso}).`,
        group: 'age',
        id: 'first-pool-age',
        points: 10,
        severity,
        source: signals.age.firstPoolCreatedAt.source,
        title: 'Newly Created Pool (< 24h)',
      })
    }
  }

  // Rule 11: 24h Trading & Suspicious Activity Heuristics (mutually exclusive, max 15)
  if (signals.market.tradingActivity24h.status !== 'UNKNOWN' && signals.market.tradingActivity24h.value) {
    const act = signals.market.tradingActivity24h.value
    const totalTxns = act.buys !== null && act.sells !== null ? act.buys + act.sells : null

    if (act.buyRatioPct !== null && totalTxns !== null && totalTxns >= 20 && act.buyRatioPct >= 95) {
      findings.push({
        evidence: `24h trading shows ${act.buyRatioPct.toFixed(1)}% buys across ${totalTxns} transactions (${act.buys} buys / ${act.sells} sells), which may indicate sell restrictions.`,
        group: 'market',
        id: 'trading-activity-24h',
        points: 15,
        severity: 'CRITICAL',
        source: signals.market.tradingActivity24h.source,
        title: 'Extreme Buy/Sell Imbalance',
      })
    } else if (
      act.organicScoreLabel === 'low' ||
      (act.volumeToLiquidityRatio !== null && act.volumeToLiquidityRatio > 15)
    ) {
      findings.push({
        evidence:
          act.organicScoreLabel === 'low'
            ? 'Jupiter organic trading score is low; exercise caution for artificial volume.'
            : `24h volume is ${act.volumeToLiquidityRatio!.toFixed(1)}x tracked liquidity.`,
        group: 'market',
        id: 'trading-activity-24h',
        points: 7,
        severity: 'WARN',
        source: signals.market.tradingActivity24h.source,
        title: 'Unusual 24h Trading Pattern',
      })
    } else {
      findings.push({
        evidence:
          act.buys !== null && act.sells !== null
            ? `Balanced 24h activity (${act.buys.toLocaleString('en-US')} buys / ${act.sells.toLocaleString('en-US')} sells).`
            : '24h trading metrics show no severe imbalance.',
        group: 'market',
        id: 'trading-activity-24h',
        points: 0,
        severity: 'PASS',
        source: signals.market.tradingActivity24h.source,
        title: '24h Trading Activity Normal',
      })
    }
  }

  // Rule 12: Metadata Mutability (max 3)
  const extMetadataUpdateAuth =
    signals.onChain.tokenProgram === 'spl-token-2022' &&
    signals.onChain.token2022Extensions.value?.extensionNames.includes('tokenMetadata')
      ? {
          isMutable: signals.onChain.token2022Extensions.value.metadataUpdateAuthority !== null,
          source: 'Solana Mainnet RPC',
          updateAuth: signals.onChain.token2022Extensions.value.metadataUpdateAuthority,
        }
      : null

  if (
    signals.supplemental.mutableMetadata.status !== 'UNKNOWN' &&
    signals.supplemental.mutableMetadata.value !== null
  ) {
    const isMutable = signals.supplemental.mutableMetadata.value
    findings.push({
      evidence: isMutable ? 'Token metadata is mutable and can be updated.' : 'Token metadata is immutable.',
      group: 'metadata',
      id: 'metadata-mutability',
      isIssuerControlSignal: isMutable,
      points: isMutable ? 3 : 0,
      severity: isMutable ? 'WARN' : 'PASS',
      source: signals.supplemental.mutableMetadata.source,
      title: isMutable ? 'Mutable Token Metadata' : 'Immutable Token Metadata',
    })
  } else if (extMetadataUpdateAuth !== null) {
    findings.push({
      evidence: extMetadataUpdateAuth.isMutable
        ? `Token-2022 metadata update authority (${extMetadataUpdateAuth.updateAuth}) can modify token metadata.`
        : 'Token-2022 metadata update authority is revoked (null).',
      group: 'metadata',
      id: 'metadata-mutability',
      isIssuerControlSignal: extMetadataUpdateAuth.isMutable,
      points: extMetadataUpdateAuth.isMutable ? 3 : 0,
      severity: extMetadataUpdateAuth.isMutable ? 'WARN' : 'PASS',
      source: extMetadataUpdateAuth.source,
      title: extMetadataUpdateAuth.isMutable ? 'Mutable Token Metadata' : 'Immutable Token Metadata',
    })
  }

  const rawUncappedPoints = findings.reduce((sum, item) => sum + item.points, 0)
  const partialRiskPoints = Math.min(100, rawUncappedPoints)
  const meetsMinimumBaseline = missingBaselineReasons.length === 0

  const category: RiskCategory = meetsMinimumBaseline ? classifyScoreToCategory(partialRiskPoints) : 'Insufficient Data'
  const score = meetsMinimumBaseline ? partialRiskPoints : null

  const riskFindingsWithPoints = findings.filter((item) => item.points > 0)
  const onlyIssuerControlRisks =
    riskFindingsWithPoints.length > 0 && riskFindingsWithPoints.every((item) => Boolean(item.isIssuerControlSignal))
  const isCatalogVerified =
    signals.holders.isVerified.status === 'PASS' && signals.holders.isVerified.value?.verified === true

  const controlContextNotice =
    (category === 'Moderate Risk' || category === 'High Risk') && onlyIssuerControlRisks && isCatalogVerified
      ? CONTROL_CONTEXT_NOTICE_TEXT
      : null

  const stripInternal = ({ isIssuerControlSignal: _ignored, ...rest }: InternalFinding): RiskFinding => rest

  return {
    category,
    controlContextNotice,
    coverage: {
      availableSignals: coverageInfo.availableSignals,
      meetsMinimumBaseline,
      percentage: coverageInfo.percentage,
      totalSignals: coverageInfo.totalSignals,
    },
    criticalFindings: findings.filter((item) => item.severity === 'CRITICAL').map(stripInternal),
    disclaimer: RISK_ASSESSMENT_DISCLAIMER,
    mintAddress: signals.mintAddress,
    missingBaselineReasons,
    partialRiskPoints,
    rawUncappedPoints,
    score,
    unknownChecks: coverageInfo.unknownChecks.map(stripInternal),
    verifiedChecks: findings.filter((item) => item.severity === 'PASS').map(stripInternal),
    warnings: findings.filter((item) => item.severity === 'WARN').map(stripInternal),
  }
}
