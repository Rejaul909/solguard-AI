import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { AppClusterSwitcher } from '@/features/core/ui/app-cluster-switcher'
import { GuardSectionHeader } from '@/features/core/ui/guard-ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

export function SettingsFeatureCluster() {
  const { cluster, clusters, resetClusters, updateClusterUrl } = useAppCluster()
  const [selectedClusterId, setSelectedClusterId] = useState(cluster.id)
  const selectedCluster = clusters.find((item) => item.id === selectedClusterId) ?? clusters[0]
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<string | null>(null)
  const url = selectedCluster ? (draftUrls[selectedCluster.id] ?? selectedCluster.url) : ''

  return (
    <ShellUiPage keyboardAware>
      <Card className="gap-4 border border-border bg-surface p-5">
        <GuardSectionHeader icon="server-outline" subtitle="RPC and wallet authorization target." title="Cluster" />
        <AppClusterSwitcher
          onSelectCluster={(clusterId) => {
            setSelectedClusterId(clusterId)
            setStatus(null)
          }}
          selectedClusterId={selectedClusterId}
        />
      </Card>

      {selectedCluster ? (
        <Card className="gap-4 border border-border bg-surface p-5">
          <GuardSectionHeader
            icon="link-outline"
            subtitle={
              selectedCluster.isEnabled
                ? 'Leave the URL empty to keep this cluster visible but disabled.'
                : `${selectedCluster.label} has no RPC URL configured and is currently disabled.`
            }
            title={`${selectedCluster.label} URL`}
          />
          {!selectedCluster.isEnabled ? (
            <View className="rounded-xl border border-border bg-surface-secondary px-3.5 py-2.5">
              <Text className="text-xs leading-relaxed text-muted">
                {selectedCluster.id === 'solana:mainnet'
                  ? 'SolGuard AI does not hardcode a shared public Mainnet RPC for wallet traffic. Enter your preferred HTTPS Mainnet RPC URL below to enable Mainnet wallet queries.'
                  : `Enter an RPC URL below to enable ${selectedCluster.label}.`}
              </Text>
            </View>
          ) : null}
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            className="font-mono text-xs"
            keyboardType="url"
            onChangeText={(value) => {
              setDraftUrls((current) => ({
                ...current,
                [selectedCluster.id]: value,
              }))
            }}
            placeholder="RPC URL"
            value={url}
          />
          {status ? <Text className="text-sm text-muted">{status}</Text> : null}
          <View className="gap-2.5">
            <Button
              variant="outline"
              onPress={() => {
                try {
                  updateClusterUrl(selectedCluster.id, url)
                  const trimmedUrl = url.trim()
                  setDraftUrls((current) => {
                    const next = { ...current }
                    delete next[selectedCluster.id]
                    return next
                  })
                  if (!trimmedUrl) {
                    setStatus(`${selectedCluster.label} URL cleared and cluster disabled.`)
                  } else if (selectedCluster.id !== cluster.id) {
                    setStatus(
                      `${selectedCluster.label} URL saved. Tap ${selectedCluster.label} above to make it active.`,
                    )
                  } else {
                    setStatus(`${selectedCluster.label} URL updated.`)
                  }
                } catch (error) {
                  setStatus(error instanceof Error ? error.message : 'Unable to update cluster URL.')
                }
              }}
            >
              Update URL
            </Button>
            <Button
              variant="ghost"
              onPress={() => {
                resetClusters()
                setDraftUrls({})
                setStatus('Cluster settings reset to default.')
              }}
            >
              Reset to Default
            </Button>
          </View>
        </Card>
      ) : null}
    </ShellUiPage>
  )
}
