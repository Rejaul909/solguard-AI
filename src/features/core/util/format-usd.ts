const usdStandardFormatter = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  style: 'currency',
})

/** Format USD currency amounts for token spot prices, preserving precision for sub-cent tokens. */
export function formatUsdPrice(value: number) {
  if (value === 0) {
    return '$0.00'
  }
  if (Math.abs(value) >= 1) {
    return usdStandardFormatter.format(value)
  }
  if (Math.abs(value) >= 0.01) {
    return `$${value.toFixed(4)}`
  }
  return `$${value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')}`
}

/** Format large USD metrics (market cap, volume, liquidity) into compact single-line strings. */
export function formatCompactUsd(value: number) {
  if (value >= 1_000_000_000_000) {
    return `$${(value / 1_000_000_000_000).toFixed(2)}T`
  }
  if (value >= 1_000_000_000) {
    return `$${(value / 1_000_000_000).toFixed(2)}B`
  }
  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`
  }
  if (value >= 1_000) {
    return `$${(value / 1_000).toFixed(2)}K`
  }
  return usdStandardFormatter.format(value)
}

/** Format signed percentage changes while normalizing near-zero values to +0.00% (never -0.00%). */
export function formatPercentChange(value: number, suffix = ''): { isPositive: boolean; label: string } {
  const normalized = Math.abs(value) < 0.005 ? 0 : value
  const isPositive = normalized >= 0
  return {
    isPositive,
    label: `${isPositive ? '+' : ''}${normalized.toFixed(2)}%${suffix}`,
  }
}
