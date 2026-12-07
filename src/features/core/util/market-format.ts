/** Show CoinGecko's own price timestamp when available, plus when this device last checked. */
export function formatQuoteTimestamp(priceUpdatedAt: number | null, fetchedAt: number): string {
  const checked = new Date(fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (priceUpdatedAt === null) {
    return `Checked ${checked} · CoinGecko`
  }
  const asOf = new Date(priceUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return `Price as of ${asOf} · checked ${checked} · CoinGecko`
}

/**
 * Where the price sits in its 24h range, from 0 (at the low) to 1 (at the high).
 * Null when either bound is missing; a flat range reads as the middle.
 */
export function dayRangePosition(priceUsd: number, lowUsd: number | null, highUsd: number | null): number | null {
  if (lowUsd === null || highUsd === null || !Number.isFinite(priceUsd)) {
    return null
  }
  const span = highUsd - lowUsd
  if (!(span > 0)) {
    return 0.5
  }
  return Math.min(1, Math.max(0, (priceUsd - lowUsd) / span))
}

/** Approximate 24h change in USD from the current price and the 24h percentage change. */
export function absoluteChangeUsd(priceUsd: number, changePct: number | null): number | null {
  if (changePct === null || !Number.isFinite(changePct) || changePct <= -100) {
    return null
  }
  return priceUsd - priceUsd / (1 + changePct / 100)
}
