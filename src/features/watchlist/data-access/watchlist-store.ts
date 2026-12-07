import { isAddress } from '@solana/kit'
import { atom } from 'nanostores'

import type { SyncCache } from '@/features/cluster/data-access/sync-cache'
import { validateSolanaMintAddress } from '@/features/scanner/data-access/token-scanner-api'

export interface WatchlistToken {
  addedAt: number
  logoUrl: string | null
  mintAddress: string
  name: string
  symbol: string
}

export interface WatchlistTokenInput {
  logoUrl?: string | null
  mintAddress: string
  name?: string | null
  symbol?: string | null
}

export interface WatchlistAddResult {
  added: boolean
  item: WatchlistToken
}

export interface WatchlistStoreContext {
  cache: SyncCache<unknown>
}

interface StoredWatchlistState {
  tokens?: unknown[]
}

function parseNonEmptyText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function parseHttpImageUrl(value: unknown): string | null {
  const str = parseNonEmptyText(value)
  if (!str) {
    return null
  }
  return str.startsWith('https://') || str.startsWith('http://') ? str : null
}

function normalizeTokenEntry(raw: unknown): WatchlistToken | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }

  const candidate = raw as Record<string, unknown>
  const mintAddress = parseNonEmptyText(candidate.mintAddress)
  if (!mintAddress || !isAddress(mintAddress)) {
    return null
  }

  const name = parseNonEmptyText(candidate.name) ?? mintAddress
  const symbol = (parseNonEmptyText(candidate.symbol) ?? 'TOKEN').toUpperCase()
  const logoUrl = parseHttpImageUrl(candidate.logoUrl)
  const addedAt =
    typeof candidate.addedAt === 'number' && Number.isFinite(candidate.addedAt) && candidate.addedAt > 0
      ? candidate.addedAt
      : Date.now()

  return {
    addedAt,
    logoUrl,
    mintAddress,
    name,
    symbol,
  }
}

function normalizeState(value: unknown): WatchlistToken[] {
  let rawList: unknown[] = []

  if (Array.isArray(value)) {
    rawList = value
  } else if (value && typeof value === 'object') {
    const stored = value as StoredWatchlistState
    if (Array.isArray(stored.tokens)) {
      rawList = stored.tokens
    }
  }

  const seen = new Set<string>()
  const normalized: WatchlistToken[] = []

  for (const entry of rawList) {
    const item = normalizeTokenEntry(entry)
    if (item && !seen.has(item.mintAddress)) {
      seen.add(item.mintAddress)
      normalized.push(item)
    }
  }

  return normalized
}

function serializeState(tokens: WatchlistToken[]): { tokens: WatchlistToken[] } {
  return {
    tokens: tokens.map((token) => ({
      addedAt: token.addedAt,
      logoUrl: token.logoUrl,
      mintAddress: token.mintAddress,
      name: token.name,
      symbol: token.symbol,
    })),
  }
}

/** Persistent non-sensitive Watchlist store keyed by Solana mint address. */
export function createWatchlistStore(context: WatchlistStoreContext) {
  const { cache } = context
  const $tokens = atom<WatchlistToken[]>(normalizeState(cache.get()))

  function persist(nextTokens: WatchlistToken[]) {
    cache.set(serializeState(nextTokens))
    $tokens.set(nextTokens)
  }

  function addToken(input: WatchlistTokenInput): WatchlistAddResult {
    const mintAddress = validateSolanaMintAddress(input.mintAddress)
    const current = $tokens.get()
    const existing = current.find((item) => item.mintAddress === mintAddress)

    if (existing) {
      return { added: false, item: existing }
    }

    const item: WatchlistToken = {
      addedAt: Date.now(),
      logoUrl: parseHttpImageUrl(input.logoUrl),
      mintAddress,
      name: parseNonEmptyText(input.name) ?? mintAddress,
      symbol: (parseNonEmptyText(input.symbol) ?? 'TOKEN').toUpperCase(),
    }

    persist([item, ...current])
    return { added: true, item }
  }

  function removeToken(mintAddress: string): boolean {
    const trimmed = mintAddress.trim()
    const current = $tokens.get()
    const nextTokens = current.filter((item) => item.mintAddress !== trimmed)

    if (nextTokens.length === current.length) {
      return false
    }

    persist(nextTokens)
    return true
  }

  function isWatched(mintAddress: string): boolean {
    const trimmed = mintAddress.trim()
    return $tokens.get().some((item) => item.mintAddress === trimmed)
  }

  return {
    $tokens,
    addToken,
    isWatched,
    removeToken,
  }
}

export type WatchlistStore = ReturnType<typeof createWatchlistStore>
