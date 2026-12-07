import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useConfigStore } from '../../stores/config.store'
import {
  DEFAULT_SUBSCRIPTION_FILTER,
} from './subscription-types'
import {
  parseSubscriptionContent,
} from './subscription-parser'
import {
  makeUniqueProxyNodes,
  transformSubscriptionNodes,
} from './subscription-transform'
import {
  fetchSubscriptionViaWorker,
} from './subscription-worker-client'
import { cloneValue as clone } from '../config-crud/crud-utils'
import type {
  SubscriptionFilter,
  SubscriptionImportPreview,
  SubscriptionImportResult,
  SubscriptionSource,
  SubscriptionSourceType,
  SubscriptionStoreState,
} from './subscription-types'
const STORAGE_KEY = 'openclash-subscriptions-v1'
export interface CreateSubscriptionInput {
  name: string
  type: SubscriptionSourceType
  url?: string
  content?: string
  format?: SubscriptionSource['format']
  enabled?: boolean
  filter?: Partial<SubscriptionFilter>
}
export type UpdateSubscriptionInput = Partial<
  Pick<
    SubscriptionSource,
    'name' | 'url' | 'content' | 'format' | 'enabled'
  >
> & {
  filter?: Partial<SubscriptionFilter>
}
function createId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }
  return `subscription-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`
}
function createSubscription(
  input: CreateSubscriptionInput,
): SubscriptionSource {
  const now = new Date().toISOString()
  return {
    id: createId(),
    name: input.name.trim() || '未命名订阅',
    type: input.type,
    url: input.url?.trim() ?? '',
    content: input.content ?? '',
    format: input.format ?? 'auto',
    enabled: input.enabled ?? true,
    filter: {
      ...clone(DEFAULT_SUBSCRIPTION_FILTER),
      ...clone(input.filter ?? {}),
    },
    createdAt: now,
    updatedAt: now,
    lastImportedAt: null,
    lastImportCount: 0,
  }
}
function isSubscriptionSource(
  value: unknown,
): value is SubscriptionSource {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return false
  }
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    (item.type === 'url' || item.type === 'manual') &&
    typeof item.url === 'string' &&
    typeof item.content === 'string' &&
    typeof item.enabled === 'boolean' &&
    typeof item.filter === 'object' &&
    item.filter !== null
  )
}
export const useSubscriptionStore = defineStore(
  'subscriptions',
  () => {
    const subscriptions = ref<SubscriptionSource[]>([])
    const initialized = ref(false)
    const lastError = ref('')
    const enabledSubscriptions = computed(
      () => subscriptions.value.filter((item) => item.enabled),
    )
    const manualSubscriptions = computed(
      () => subscriptions.value.filter((item) => item.type === 'manual'),
    )
    const urlSubscriptions = computed(
      () => subscriptions.value.filter((item) => item.type === 'url'),
    )
    function saveLocal(): void {
      if (typeof localStorage === 'undefined') {
        return
      }
      const payload: SubscriptionStoreState = {
        version: 1,
        subscriptions: clone(subscriptions.value),
      }
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(payload),
      )
    }
    function restoreLocal(): boolean {
      if (typeof localStorage === 'undefined') {
        return false
      }
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        initialized.value = true
        return false
      }
      try {
        const parsed = JSON.parse(raw) as Partial<SubscriptionStoreState>
        if (
          parsed.version !== 1 ||
          !Array.isArray(parsed.subscriptions) ||
          !parsed.subscriptions.every(isSubscriptionSource)
        ) {
          throw new Error('订阅本地数据结构不正确')
        }
        subscriptions.value = clone(parsed.subscriptions)
        initialized.value = true
        lastError.value = ''
        return true
      } catch (error) {
        lastError.value = error instanceof Error
          ? error.message
          : '订阅数据恢复失败'
        initialized.value = true
        return false
      }
    }
    function initialize(): void {
      if (initialized.value) {
        return
      }
      restoreLocal()
    }
    function addSubscription(
      input: CreateSubscriptionInput,
    ): SubscriptionSource {
      if (input.type === 'url') {
        if (!input.url?.trim()) {
          throw new Error('URL 订阅必须填写订阅地址')
        }
      }
      if (input.type === 'manual') {
        if (!input.content?.trim()) {
          throw new Error('手动订阅必须填写订阅内容')
        }
      }
      const subscription = createSubscription(input)
      subscriptions.value.push(subscription)
      initialized.value = true
      saveLocal()
      return subscription
    }
    function updateSubscription(
      id: string,
      patch: UpdateSubscriptionInput,
    ): void {
      const index = subscriptions.value.findIndex(
        (item) => item.id === id,
      )
      if (index === -1) {
        throw new Error(`找不到订阅源:${id}`)
      }
      const current = subscriptions.value[index]
      const updated: SubscriptionSource = {
        ...current,
        ...clone(patch),
        filter: {
          ...current.filter,
          ...(patch.filter ? clone(patch.filter) : {}),
        },
        updatedAt: new Date().toISOString(),
      }
      if (updated.type === 'url' && !updated.url.trim()) {
        throw new Error('URL 订阅必须填写订阅地址')
      }
      if (updated.type === 'manual' && !updated.content.trim()) {
        throw new Error('手动订阅必须填写订阅内容')
      }
      subscriptions.value[index] = updated
      saveLocal()
    }
    function deleteSubscription(id: string): boolean {
      const index = subscriptions.value.findIndex(
        (item) => item.id === id,
      )
      if (index === -1) {
        return false
      }
      subscriptions.value.splice(index, 1)
      saveLocal()
      return true
    }
    function getSubscription(
      id: string,
    ): SubscriptionSource | undefined {
      return subscriptions.value.find(
        (item) => item.id === id,
      )
    }
    function setEnabled(
      id: string,
      enabled: boolean,
    ): void {
      updateSubscription(id, { enabled })
    }
    function previewContent(
      id: string,
      contentOverride?: string,
    ): SubscriptionImportPreview {
      const subscription = getSubscription(id)
      if (!subscription) {
        throw new Error(`找不到订阅源:${id}`)
      }
      const content = contentOverride ?? subscription.content
      if (!content.trim()) {
        throw new Error('订阅内容为空')
      }
      const parsed = parseSubscriptionContent(
        content,
        subscription.format,
      )
      const transformed = transformSubscriptionNodes(
        parsed.nodes,
        subscription.filter,
      )
      const configStore = useConfigStore()
      const existingNames =
        configStore.state?.entries.proxies.map(
          (entry) => String(entry.value.name ?? ''),
        ) ?? []
      const existingNameSet = new Set(existingNames)
      const duplicateNames = transformed.nodes
        .map((item) => item.node.name)
        .filter((name) => {
          if (existingNameSet.has(name)) {
            return true
          }
          existingNameSet.add(name)
          return false
        })
      return {
        subscriptionId: id,
        parsed,
        transformed,
        duplicateNames,
      }
    }
    function importContent(
      id: string,
      contentOverride?: string,
    ): SubscriptionImportResult {
      const subscription = getSubscription(id)
      if (!subscription) {
        throw new Error(`找不到订阅源:${id}`)
      }
      const preview = previewContent(id, contentOverride)
      const configStore = useConfigStore()
      const existingNames =
        configStore.state?.entries.proxies.map(
          (entry) => String(entry.value.name ?? ''),
        ) ?? []
      const uniqueResult = makeUniqueProxyNodes(
        preview.transformed.nodes,
        existingNames,
      )
      let importedCount = 0
      for (const node of uniqueResult.nodes) {
        configStore.addProxy(node)
        importedCount += 1
      }
      const skippedCount =
        preview.parsed.nodes.length -
        preview.transformed.nodes.length
      const result: SubscriptionImportResult = {
        subscriptionId: id,
        parsedCount: preview.parsed.nodes.length,
        filteredCount: preview.transformed.filteredCount,
        importedCount,
        skippedCount,
        renamedCount:
          preview.transformed.renamedCount +
          uniqueResult.renamedCount,
        warnings: [
          ...preview.parsed.warnings,
          ...preview.transformed.warnings,
        ],
      }
      const index = subscriptions.value.findIndex(
        (item) => item.id === id,
      )
      if (index !== -1) {
        subscriptions.value[index] = {
          ...subscriptions.value[index],
          content: contentOverride ?? subscriptions.value[index].content,
          lastImportedAt: new Date().toISOString(),
          lastImportCount: importedCount,
          updatedAt: new Date().toISOString(),
        }
        saveLocal()
      }
      return result
    }
    async function importUrl(
      id: string,
      workerEndpoint: string,
    ): Promise<SubscriptionImportResult> {
      const subscription = getSubscription(id)
      if (!subscription) {
        throw new Error(`找不到订阅源:${id}`)
      }
      if (subscription.type !== 'url') {
        throw new Error('当前订阅源不是 URL 类型')
      }
      const response = await fetchSubscriptionViaWorker(
        { url: subscription.url },
        { endpoint: workerEndpoint },
      )
      return importContent(id, response.content)
    }
    function clearAll(): void {
      subscriptions.value = []
      saveLocal()
    }
    return {
      subscriptions,
      initialized,
      lastError,
      enabledSubscriptions,
      manualSubscriptions,
      urlSubscriptions,
      initialize,
      saveLocal,
      restoreLocal,
      addSubscription,
      updateSubscription,
      deleteSubscription,
      getSubscription,
      setEnabled,
      previewContent,
      importContent,
      importUrl,
      clearAll,
    }
  },
)
