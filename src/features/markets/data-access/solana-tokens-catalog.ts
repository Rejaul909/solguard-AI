import { isAddress } from '@solana/kit'

export interface VerifiedCatalogToken {
  coingeckoId: string
  mintAddress: string | null
  name: string
  symbol: string
}

/**
 * Verified Popular Solana Tokens with authoritative CoinGecko IDs and verified
 * on-chain mint addresses (`null` for native L1 SOL because native SOL has no SPL contract).
 */
export const POPULAR_SOLANA_TOKENS: readonly VerifiedCatalogToken[] = [
  {
    coingeckoId: 'solana',
    mintAddress: null,
    name: 'Solana',
    symbol: 'SOL',
  },
  {
    coingeckoId: 'usd-coin',
    mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    name: 'USDC',
    symbol: 'USDC',
  },
  {
    coingeckoId: 'bonk',
    mintAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    name: 'Bonk',
    symbol: 'BONK',
  },
  {
    coingeckoId: 'jupiter-exchange-solana',
    mintAddress: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    name: 'Jupiter',
    symbol: 'JUP',
  },
  {
    coingeckoId: 'raydium',
    mintAddress: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    name: 'Raydium',
    symbol: 'RAY',
  },
  {
    coingeckoId: 'paypal-usd',
    mintAddress: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
    name: 'PayPal USD',
    symbol: 'PYUSD',
  },
] as const

const CATALOG_BY_ID = new Map(POPULAR_SOLANA_TOKENS.map((item) => [item.coingeckoId, item]))

/** Resolves a verified Solana SPL/Token-2022 mint address only from authoritative metadata. */
export function resolveVerifiedSolanaMint(
  coingeckoId: string,
  platforms?: Record<string, unknown> | null,
): string | null {
  const platformMint = platforms && typeof platforms.solana === 'string' ? platforms.solana.trim() : ''
  if (platformMint && isAddress(platformMint)) {
    return platformMint
  }

  const catalogMint = CATALOG_BY_ID.get(coingeckoId)?.mintAddress ?? null
  if (catalogMint && isAddress(catalogMint)) {
    return catalogMint
  }

  return null
}

export function getCatalogTokenById(coingeckoId: string): VerifiedCatalogToken | undefined {
  return CATALOG_BY_ID.get(coingeckoId)
}
