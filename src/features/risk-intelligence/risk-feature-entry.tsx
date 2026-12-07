import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Alert } from 'heroui-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Keyboard, Text, View } from 'react-native'

import { DataNetworkChip } from '@/features/cluster/ui/network-ui-chips'

import { GuardSectionHeader, GuardStateCard } from '@/features/core/ui/guard-ui'
import { useTokenRisk } from '@/features/risk-intelligence/data-access/use-token-risk'
import { RiskUiFindingsList } from '@/features/risk-intelligence/ui/risk-ui-findings-list'
import { RiskUiSummaryCard } from '@/features/risk-intelligence/ui/risk-ui-summary-card'
import { TokenScanError, validateSolanaMintAddress } from '@/features/scanner/data-access/token-scanner-api'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { formatError } from '@/features/wallet/util/format-error'
import { useWatchlist } from '@/features/watchlist/data-access/watchlist-provider'

function getRiskAlertDetails(error: unknown) {
  if (error instanceof TokenScanError) {
    return {
      description: error.message,
      status:
        error.code === 'EMPTY_ADDRESS' || error.code === 'INVALID_ADDRESS' || error.code === 'RATE_LIMITED'
          ? ('warning' as const)
          : ('danger' as const),
      title: error.title,
    }
  }
  return {
    description: formatError(error),
    status: 'danger' as const,
    title: 'Risk analysis failed',
  }
}

/** Functional Risk Intelligence screen evaluating Solana SPL and Token-2022 security signals. */
export function RiskFeatureEntry({ initialAddress }: { initialAddress?: string }) {
  const { colors } = useTheme()
  const { tokens: watchlistTokens } = useWatchlist()
  const trimmedInitial = initialAddress?.trim() ?? ''

  const [prevInitialAddress, setPrevInitialAddress] = useState(trimmedInitial)
  const [addressInput, setAddressInput] = useState(trimmedInitial)
  const [selectedMint, setSelectedMint] = useState<string | undefined>(() => {
    if (!trimmedInitial) {
      return undefined
    }
    try {
      return validateSolanaMintAddress(trimmedInitial)
    } catch {
      return undefined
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
        setSelectedMint(valid)
        setValidationError(null)
      } catch (error) {
        setSelectedMint(undefined)
        setValidationError(
          error instanceof TokenScanError
            ? error
            : new TokenScanError('INVALID_ADDRESS', 'Invalid Solana address', formatError(error)),
        )
      }
    }
  }

  const risk = useTokenRisk(selectedMint)

  function handleAnalyze(rawAddress = addressInput) {
    if (risk.isFetching) {
      return
    }
    Keyboard.dismiss()
    try {
      const valid = validateSolanaMintAddress(rawAddress)
      setAddressInput(valid)
      setValidationError(null)
      if (valid === selectedMint) {
        void risk.refresh()
      } else {
        setSelectedMint(valid)
      }
    } catch (error) {
      setSelectedMint(undefined)
      setValidationError(
        error instanceof TokenScanError
          ? error
          : new TokenScanError('INVALID_ADDRESS', 'Invalid Solana address', formatError(error)),
      )
    }
  }

  function handleClear() {
    setAddressInput('')
    setSelectedMint(undefined)
    setValidationError(null)
  }

  const activeError = validationError ?? (risk.isError ? risk.error : null)
  const alertInfo = activeError ? getRiskAlertDetails(activeError) : null

  return (
    <ShellUiPage keyboardAware>
      <Card className="gap-4 border border-border bg-surface p-5">
        <GuardSectionHeader
          icon="analytics-outline"
          subtitle="Evaluate on-chain Mint/Freeze authorities, Token-2022 extensions, DEX liquidity, and trading signals."
          title="Risk Intelligence"
          trailing={<DataNetworkChip />}
        />

        <Input
          autoCapitalize="none"
          autoCorrect={false}
          className="font-mono text-xs"
          editable={!risk.isFetching}
          onChangeText={(value) => {
            setAddressInput(value)
            if (validationError) {
              setValidationError(null)
            }
          }}
          onSubmitEditing={() => handleAnalyze()}
          placeholder="Solana token mint address"
          returnKeyType="search"
          value={addressInput}
        />

        <View className="gap-2.5">
          <Button isDisabled={risk.isFetching} onPress={() => handleAnalyze()}>
            <View className="flex-row items-center justify-center gap-1.5">
              <Ionicons color={colors.accentForeground} name="shield-checkmark" size={16} />
              <Button.Label>{risk.isFetching ? 'Analyzing...' : 'Analyze Risk'}</Button.Label>
            </View>
          </Button>
          {(selectedMint && !validationError) || addressInput.length > 0 || activeError ? (
            <View className="flex-row gap-2.5">
              {selectedMint && !validationError ? (
                <Button
                  className="flex-1"
                  isDisabled={risk.isFetching}
                  onPress={() => void risk.refresh()}
                  size="sm"
                  variant="outline"
                >
                  Refresh
                </Button>
              ) : null}
              {addressInput.length > 0 || selectedMint || activeError ? (
                <Button className="flex-1" isDisabled={risk.isFetching} onPress={handleClear} size="sm" variant="ghost">
                  Clear
                </Button>
              ) : null}
            </View>
          ) : null}
        </View>

        {watchlistTokens.length > 0 ? (
          <View className="gap-2 pt-0.5">
            <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Saved Watchlist Tokens
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {watchlistTokens.map((item) => (
                <Button
                  isDisabled={risk.isFetching}
                  key={item.mintAddress}
                  onPress={() => handleAnalyze(item.mintAddress)}
                  size="sm"
                  variant={selectedMint === item.mintAddress ? 'primary' : 'outline'}
                >
                  {item.symbol}
                </Button>
              ))}
            </View>
          </View>
        ) : null}
      </Card>

      {!selectedMint && !activeError && !risk.isLoading ? (
        <GuardStateCard
          action={
            <>
              <Link asChild href="/scanner">
                <Button size="sm" variant="outline">
                  Open Scanner
                </Button>
              </Link>
              <Link asChild href="/watchlist">
                <Button size="sm" variant="ghost">
                  Open Watchlist
                </Button>
              </Link>
            </>
          }
          description="Enter a Solana token mint address above, pick a saved Watchlist token, or launch risk analysis directly from Token Scanner results."
          icon="shield-outline"
          title="Ready to Inspect"
        />
      ) : null}

      {risk.isLoading ? (
        <GuardStateCard
          description="Fetching Mainnet authorities, liquidity pools, holder metrics, and computing risk score..."
          loading
          title="Running Security Analysis"
        />
      ) : null}

      {alertInfo && !risk.isFetching ? (
        <View className="gap-3">
          <Alert status={alertInfo.status}>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{alertInfo.title}</Alert.Title>
              <Alert.Description>{alertInfo.description}</Alert.Description>
            </Alert.Content>
          </Alert>
          {selectedMint && !validationError ? (
            <Button onPress={() => void risk.refresh()} size="sm" variant="outline">
              Retry Analysis
            </Button>
          ) : null}
        </View>
      ) : null}

      {risk.data && !risk.isLoading ? (
        <>
          <RiskUiSummaryCard assessment={risk.data.assessment} signals={risk.data.signals} />
          <RiskUiFindingsList assessment={risk.data.assessment} />
        </>
      ) : null}
    </ShellUiPage>
  )
}
