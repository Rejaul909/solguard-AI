import { useMutation } from '@tanstack/react-query'

import { scanSolanaToken, type ScannedTokenResult } from '@/features/scanner/data-access/token-scanner-api'

/** Mutation hook wrapping real Solana token scanning with loading and error state management. */
export function useTokenScan() {
  return useMutation<ScannedTokenResult, Error, string>({
    mutationFn: (mintAddress) => scanSolanaToken(mintAddress),
  })
}
