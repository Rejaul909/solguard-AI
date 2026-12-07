import Ionicons from '@expo/vector-icons/Ionicons'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useEffect, useState } from 'react'
import { Keyboard, Text, View } from 'react-native'

import { DataNetworkChip } from '@/features/cluster/ui/network-ui-chips'

import { GuardSectionHeader, GuardStateCard } from '@/features/core/ui/guard-ui'
import { TokenScanError, validateSolanaMintAddress } from '@/features/scanner/data-access/token-scanner-api'
import { useTokenScan } from '@/features/scanner/data-access/use-token-scan'
import { ScannerUiResultCard } from '@/features/scanner/ui/scanner-ui-result-card'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { formatError } from '@/features/wallet/util/format-error'

const QUICK_LOOKUP_TOKENS = [
  { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC' },
  { address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK' },
  { address: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', symbol: 'PYUSD' },
] as const

function getAlertDetails(error: unknown) {
  if (error instanceof TokenScanError) {
    return {
      description: error.message,
      status:
        error.code === 'EMPTY_ADDRESS' || error.code === 'INVALID_ADDRESS' ? ('warning' as const) : ('danger' as const),
      title: error.title,
    }
  }
  return {
    description: formatError(error),
    status: 'danger' as const,
    title: 'Scan failed',
  }
}

/** Functional Solana Token Scanner entry screen using live CoinGecko token & DEX data. */
export function ScannerFeatureEntry({ initialAddress }: { initialAddress?: string } = {}) {
  const { colors } = useTheme()
  const trimmedInitial = initialAddress?.trim() ?? ''
  const [prevInitialAddress, setPrevInitialAddress] = useState(trimmedInitial)
  const [addressInput, setAddressInput] = useState(trimmedInitial)
  const [autoScanMint, setAutoScanMint] = useState<string | null>(() => {
    if (!trimmedInitial) {
      return null
    }
    try {
      return validateSolanaMintAddress(trimmedInitial)
    } catch {
      return null
    }
  })
  const [validationError, setValidationError] = useState<TokenScanError | null>(() => {
    if (!trimmedInitial) {
      return null
    }
    try {
      validateSolanaMintAddress(trimmedInitial)
      return null
    } catch (error) {
      return error instanceof TokenScanError
        ? error
        : new TokenScanError('INVALID_ADDRESS', 'Invalid Solana address', formatError(error))
    }
  })

  if (trimmedInitial !== prevInitialAddress) {
    setPrevInitialAddress(trimmedInitial)
    if (trimmedInitial) {
      setAddressInput(trimmedInitial)
      try {
        const valid = validateSolanaMintAddress(trimmedInitial)
        setValidationError(null)
        setAutoScanMint(valid)
      } catch (error) {
        setAutoScanMint(null)
        setValidationError(
          error instanceof TokenScanError
            ? error
            : new TokenScanError('INVALID_ADDRESS', 'Invalid Solana address', formatError(error)),
        )
      }
    }
  }

  const scan = useTokenScan()
  const mutateScan = scan.mutate

  useEffect(() => {
    if (!autoScanMint) {
      return
    }
    mutateScan(autoScanMint)
  }, [autoScanMint, mutateScan])

  function handleScan(rawInput = addressInput) {
    if (scan.isPending) {
      return
    }
    Keyboard.dismiss()

    try {
      const mintAddress = validateSolanaMintAddress(rawInput)
      setAddressInput(mintAddress)
      setValidationError(null)
      scan.mutate(mintAddress)
    } catch (error) {
      scan.reset()
      setValidationError(
        error instanceof TokenScanError
          ? error
          : new TokenScanError('INVALID_ADDRESS', 'Invalid Solana address', formatError(error)),
      )
    }
  }

  function handleReset() {
    setAddressInput('')
    setValidationError(null)
    scan.reset()
  }

  const activeError = validationError ?? (scan.isError ? scan.error : null)
  const alertInfo = activeError ? getAlertDetails(activeError) : null

  return (
    <ShellUiPage keyboardAware>
      <Card className="gap-4 border border-border bg-surface p-5">
        <GuardSectionHeader
          icon="scan-outline"
          subtitle="Paste a Solana SPL or Token-2022 mint address for live price, market cap, and pool liquidity."
          title="Token Scanner"
          trailing={<DataNetworkChip />}
        />

        <Input
          autoCapitalize="none"
          autoCorrect={false}
          className="font-mono text-xs"
          editable={!scan.isPending}
          onChangeText={(value) => {
            setAddressInput(value)
            if (validationError) {
              setValidationError(null)
            }
          }}
          onSubmitEditing={() => handleScan()}
          placeholder="Solana token mint address"
          returnKeyType="search"
          value={addressInput}
        />

        <View className="flex-row gap-2.5">
          <Button className="flex-1" isDisabled={scan.isPending} onPress={() => handleScan()}>
            <View className="flex-row items-center justify-center gap-2">
              <Ionicons color={colors.accentForeground} name="search" size={16} />
              <Button.Label>{scan.isPending ? 'Scanning...' : 'Scan Token'}</Button.Label>
            </View>
          </Button>
          {addressInput.length > 0 || scan.data || activeError ? (
            <Button isDisabled={scan.isPending} onPress={handleReset} variant="outline">
              Clear
            </Button>
          ) : null}
        </View>

        <View className="gap-2 pt-0.5">
          <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted">Quick Lookup</Text>
          <View className="flex-row flex-wrap gap-2">
            {QUICK_LOOKUP_TOKENS.map((preset) => (
              <Button
                isDisabled={scan.isPending}
                key={preset.address}
                onPress={() => handleScan(preset.address)}
                size="sm"
                variant={scan.data?.address === preset.address ? 'primary' : 'outline'}
              >
                {preset.symbol}
              </Button>
            ))}
          </View>
        </View>
      </Card>

      {scan.isPending ? (
        <GuardStateCard
          description="Querying live token identity, CoinGecko spot market metrics, and Solana DEX pools..."
          loading
          title="Scanning Solana Token"
        />
      ) : null}

      {alertInfo && !scan.isPending ? (
        <Alert status={alertInfo.status}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{alertInfo.title}</Alert.Title>
            <Alert.Description>{alertInfo.description}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      {!scan.data && !scan.isPending && !alertInfo ? (
        <GuardStateCard
          description="Scan any valid base58 mint address to inspect real-time CoinGecko pricing, FDV, DEX depth, and jump straight into Risk Intelligence."
          icon="shield-outline"
          title="Ready to Scan"
        />
      ) : null}

      {scan.data && !scan.isPending ? <ScannerUiResultCard onScanAgain={handleReset} result={scan.data} /> : null}
    </ShellUiPage>
  )
}
