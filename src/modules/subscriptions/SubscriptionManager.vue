<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useSubscriptionStore } from './subscription.store'
import { useConfigStore } from '../../stores/config.store'
import type {
  SubscriptionImportPreview,
  SubscriptionImportResult,
  SubscriptionSource,
  SubscriptionSourceType,
} from './subscription-types'
const subscriptionStore = useSubscriptionStore()
const configStore = useConfigStore()
const sourceType = ref<SubscriptionSourceType>('manual')
const newName = ref('')
const newUrl = ref('')
const newContent = ref('')
const newFormat = ref<'auto' | 'clash-yaml' | 'base64' | 'share-links'>('auto')
const selectedId = ref('')
const editName = ref('')
const editUrl = ref('')
const editContent = ref('')
const editFormat = ref<'auto' | 'clash-yaml' | 'base64' | 'share-links'>
('auto')
const includeNameRegex = ref('')
const excludeNameRegex = ref('')
const renamePattern = ref('')
const renameReplacement = ref('')
const renameFlags = ref('g')
const workerEndpoint = ref(
  import.meta.env.VITE_SUBSCRIPTION_WORKER_URL ?? '',
)
const preview = ref<SubscriptionImportPreview | null>(null)
const lastImport = ref<SubscriptionImportResult | null>(null)
const errorMessage = ref('')
const successMessage = ref('')
const busy = ref(false)
const selectedSubscription = computed(
  () => subscriptionStore.getSubscription(selectedId.value),
)
const parsedNodes = computed(
  () => preview.value?.transformed.nodes ?? [],
)
const previewWarnings = computed(() => {
  if (!preview.value) {
    return []
  }
  return [
    ...preview.value.parsed.warnings,
    ...preview.value.transformed.warnings,
  ]
})
onMounted(() => {
  subscriptionStore.initialize()
  if (subscriptionStore.subscriptions.length > 0) {
    selectSubscription(subscriptionStore.subscriptions[0])
  }
})
watch(
  selectedSubscription,
  (subscription) => {
    if (subscription) {
      syncEditor(subscription)
    }
  },
)
function syncEditor(subscription: SubscriptionSource): void {
  editName.value = subscription.name
  editUrl.value = subscription.url
  editContent.value = subscription.content
  editFormat.value = subscription.format
  includeNameRegex.value = subscription.filter.includeNameRegex
  excludeNameRegex.value = subscription.filter.excludeNameRegex
  renamePattern.value = subscription.filter.renamePattern
  renameReplacement.value = subscription.filter.renameReplacement
  renameFlags.value = subscription.filter.renameFlags
  preview.value = null
  lastImport.value = null
}
function selectSubscription(
  subscription: SubscriptionSource,
): void {
  selectedId.value = subscription.id
  syncEditor(subscription)
  errorMessage.value = ''
  successMessage.value = ''
}
function createSubscription(): void {
  errorMessage.value = ''
  successMessage.value = ''
  try {
    const subscription = subscriptionStore.addSubscription({
      name: newName.value,
      type: sourceType.value,
      url: sourceType.value === 'url' ? newUrl.value : '',
      content: sourceType.value === 'manual' ? newContent.value : '',
      format: newFormat.value,
    })
    selectSubscription(subscription)
    newName.value = ''
    newUrl.value = ''
    newContent.value = ''
    successMessage.value = '订阅源已添加'
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '新增订阅源失败'
  }
}
function saveSubscription(): void {
  if (!selectedId.value) {
    return
  }
  errorMessage.value = ''
  successMessage.value = ''
  try {
    subscriptionStore.updateSubscription(selectedId.value, {
      name: editName.value,
      url: editUrl.value,
      content: editContent.value,
      format: editFormat.value,
      filter: {
        includeNameRegex: includeNameRegex.value,
        excludeNameRegex: excludeNameRegex.value,
        renamePattern: renamePattern.value,
        renameReplacement: renameReplacement.value,
        renameFlags: renameFlags.value,
      },
    })
    successMessage.value = '订阅设置已保存'
    preview.value = null
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '保存订阅设置失败'
  }
}
function deleteSelectedSubscription(): void {
  if (!selectedId.value) {
    return
  }
  const deleted = subscriptionStore.deleteSubscription(
    selectedId.value,
  )
  if (!deleted) {
    errorMessage.value = '删除订阅源失败'
    return
  }
  selectedId.value = ''
  preview.value = null
  lastImport.value = null
  errorMessage.value = ''
  successMessage.value = '订阅源已删除;已导入节点不会被删除'
  const next = subscriptionStore.subscriptions[0]
  if (next) {
    selectSubscription(next)
  } else {
    clearEditor()
  }
}
function clearEditor(): void {
  editName.value = ''
  editUrl.value = ''
  editContent.value = ''
  editFormat.value = 'auto'
  includeNameRegex.value = ''
  excludeNameRegex.value = ''
  renamePattern.value = ''
  renameReplacement.value = ''
  renameFlags.value = 'g'
}
function toggleEnabled(
  subscription: SubscriptionSource,
  enabled: boolean,
): void {
  subscriptionStore.setEnabled(subscription.id, enabled)
}
function createPreview(): void {
  if (!selectedId.value) {
    errorMessage.value = '请先选择订阅源'
    return
  }
  errorMessage.value = ''
  successMessage.value = ''
  lastImport.value = null
  try {
    saveSubscription()
    preview.value = subscriptionStore.previewContent(
      selectedId.value,
      editContent.value,
    )
    successMessage.value = `解析完成:识别 ${preview.value.parsed.nodes.length} 
个节点,过滤后剩余 ${preview.value.transformed.nodes.length} 个`
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '订阅解析失败'
  }
}
function importManualPreview(): void {
  if (!preview.value || !selectedId.value) {
    errorMessage.value = '请先生成解析预览'
    return
  }
  errorMessage.value = ''
  successMessage.value = ''
  try {
    saveSubscription()
    lastImport.value = subscriptionStore.importContent(
      selectedId.value,
      editContent.value,
    )
    successMessage.value =
      `导入完成:新增 ${lastImport.value.importedCount} 个节点,` +
      `过滤 ${lastImport.value.filteredCount} 个,` +
      `自动重命名 ${lastImport.value.renamedCount} 个`
    preview.value = null
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '导入订阅失败'
  }
}
async function importUrlSubscription(): Promise<void> {
  if (!selectedSubscription.value) {
    errorMessage.value = '请先选择订阅源'
    return
  }
  if (selectedSubscription.value.type !== 'url') {
    errorMessage.value = '当前订阅源不是 URL 类型'
    return
  }
  if (!workerEndpoint.value.trim()) {
    errorMessage.value = '请配置 Cloudflare Worker endpoint'
    return
  }
  busy.value = true
  errorMessage.value = ''
  successMessage.value = ''
  lastImport.value = null
  try {
    saveSubscription()
    lastImport.value = await subscriptionStore.importUrl(
      selectedId.value,
      workerEndpoint.value,
    )
    successMessage.value =
      `订阅获取并导入完成:新增 ${lastImport.value.importedCount} 个节点,` +
      `过滤 ${lastImport.value.filteredCount} 个,` +
      `自动重命名 ${lastImport.value.renamedCount} 个`
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'URL 订阅导入失败'
  } finally {
    busy.value = false
  }
}
function importPreview(): void {
  if (!preview.value || !selectedId.value) {
    return
  }
  if (selectedSubscription.value?.type === 'url') {
    importUrlSubscription()
    return
  }
  importManualPreview()
}
function clearMessages(): void {
  errorMessage.value = ''
  successMessage.value = ''
}
function nodeSummary(node: Record<string, unknown>): string {
  const type = String(node.type ?? 'unknown')
  const server = typeof node.server === 'string'
    ? node.server
    : '未知服务器'
  const port = typeof node.port === 'number'
    ? String(node.port)
    : '未知端口'
  return `${type} · ${server}:${port}`
}
function formatTimestamp(value: string | null): string {
  if (!value) {
    return '从未导入'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString()
}
</script>
<template>
  <section class="subscription-manager">
    <header class="subscription-header">
      <div>
        <h2>节点订阅管理</h2>
        <p>管理多个订阅源,解析节点后统一导入当前配置。</p>
      </div>
      <div class="subscription-count">
        {{ subscriptionStore.subscriptions.length }} 个订阅源
      </div>
    </header>
    <section class="subscription-create">
      <h3>添加订阅源</h3>
      <div class="field-row">
        <label>
订阅类型
          <select v-model="sourceType">
            <option value="manual">手动粘贴</option>
            <option value="url">URL 订阅</option>
          </select>
        </label>
        <label class="grow">
订阅名称
          <input
            v-model="newName"
            type="text"
            placeholder="例如:机场 A"
          />
        </label>
        <label>
内容格式
          <select v-model="newFormat">
            <option value="auto">自动识别</option>
            <option value="clash-yaml">Clash YAML</option>
            <option value="base64">Base64</option>
            <option value="share-links">分享链接</option>
          </select>
        </label>
      </div>
      <label v-if="sourceType === 'url'">
订阅 URL
        <input
          v-model="newUrl"
          type="url"
          placeholder="https://example.com/subscribe"
        />
      </label>
      <label v-else>
订阅正文
        <textarea
          v-model="newContent"
          rows="5"
          spellcheck="false"
          placeholder="粘贴 Clash YAML、Base64 订阅或 ss://、vmess://、vless:// 等分享链接"
        />
      </label>
      <button
        type="button"
        class="primary-button"
        @click="createSubscription"
      >
添加订阅源
      </button>
    </section>
    <div class="subscription-layout">
      <aside class="subscription-list">
        <h3>订阅源列表</h3>
        <button
          v-for="subscription in subscriptionStore.subscriptions"
          :key="subscription.id"
          type="button"
          class="subscription-item"
          :class="{ selected: selectedId === subscription.id }"
          @click="selectSubscription(subscription)"
        >
          <span class="subscription-item-title">
            {{ subscription.name }}
          </span>
          <span class="subscription-item-meta">
            {{ subscription.type === 'url' ? 'URL' : '手动' }}
            · {{ subscription.lastImportCount }} 个上次导入
          </span>
          <span class="subscription-item-state">
            {{ subscription.enabled ? '已启用' : '已停用' }}
          </span>
        </button>
        <p
          v-if="subscriptionStore.subscriptions.length === 0"
          class="empty-state"
        >
尚未添加订阅源
        </p>
      </aside>
      <div class="subscription-editor">
        <template v-if="selectedSubscription">
          <header class="editor-heading">
            <div>
              <h3>{{ selectedSubscription.name }}</h3>
              <p>
最后导入:{{ 
formatTimestamp(selectedSubscription.lastImportedAt) }}
              </p>
            </div>
            <button
              type="button"
              class="danger-button"
              @click="deleteSelectedSubscription"
            >
删除订阅源
            </button>
          </header>
          <div class="field-grid">
            <label>
名称
              <input v-model="editName" type="text" />
            </label>
            <label>
内容格式
              <select v-model="editFormat">
                <option value="auto">自动识别</option>
                <option value="clash-yaml">Clash YAML</option>
                <option value="base64">Base64</option>
                <option value="share-links">分享链接</option>
              </select>
            </label>
          </div>
          <label v-if="selectedSubscription.type === 'url'">
订阅 URL
            <input
              v-model="editUrl"
              type="url"
              placeholder="https://example.com/subscribe"
            />
          </label>
          <label>
手动订阅正文
            <textarea
              v-model="editContent"
              rows="9"
              spellcheck="false"
              placeholder="可在这里粘贴或更新订阅正文。URL 类型也可以在此粘贴已获取的内容。"
            />
          </label>
          <div class="filter-section">
            <h4>名称过滤与重命名</h4>
            <label>
              包含名称正则
              <input
                v-model="includeNameRegex"
                type="text"
                placeholder="例如：香港|日本|新加坡"
              />
              <small>留空表示不按包含规则过滤。</small>
            </label>
            <label>
              排除名称正则
              <input
                v-model="excludeNameRegex"
                type="text"
                placeholder="例如：过期|剩余流量"
              />
              <small>匹配的节点会被排除。</small>
            </label>
            <div class="field-grid">
              <label>
                重命名正则
                <input
                  v-model="renamePattern"
                  type="text"
                  placeholder="例如：^(.*)$"
                />
              </label>
              <label>
                替换文本
                <input
                  v-model="renameReplacement"
                  type="text"
                  placeholder="例如：[机场A] $1"
                />
              </label>
              <label>
                正则 flags
                <input
                  v-model="renameFlags"
                  type="text"
                  placeholder="g"
                />
              </label>
            </div>
          </div>
          <div class="worker-section">
            <h4>Cloudflare Worker 接口</h4>
            <label>
              Worker endpoint
              <input
                v-model="workerEndpoint"
                type="url"
                placeholder="https://your-worker.example.workers.dev/api/fetch-subscription"
              />
            </label>
            <small>
              URL 订阅通过该 endpoint 转发。未配置 endpoint 时不会直接从浏览器请求订阅站点。
            </small>
          </div>
          <div class="editor-actions">
            <label class="enabled-toggle">
              <input
                type="checkbox"
                :checked="selectedSubscription.enabled"
                @change="toggleEnabled(
                  selectedSubscription,
                  ($event.target as HTMLInputElement).checked
                )"              />启用订阅源            </label>            <button              type="button"              class="secondary-button"              @click="saveSubscription"            >保存订阅设置            </button>            <button              type="button"              class="primary-button"              :disabled="busy"              @click="createPreview"            >解析并预览            </button>            <button              v-if="selectedSubscription.type === 'url'"              type="button"              class="primary-button"              :disabled="busy"              @click="importUrlSubscription"            >              {{ busy ? '获取中......' : '通过 Worker 获取并导入' }}            </button>          </div>          <section v-if="preview" class="preview-section">            <header class="preview-heading">              <div>                <h4>解析预览</h4>                <p>格式:{{ preview.parsed.format }}                  · 解析 {{ preview.parsed.nodes.length }} 个                  · 过滤后 {{ preview.transformed.nodes.length }} 个                </p>              </div>              <button                type="button"                class="primary-button"                :disabled="parsedNodes.length === 0"                @click="importPreview"              >导入预览节点              </button>            </header>            <div              v-if="preview.duplicateNames.length > 0"              class="warning-panel"            >              <strong>发现重名节点</strong>              <p>                {{ preview.duplicateNames.join('、') }}              </p>              <small>导入时会自动添加数字后缀,不覆盖现有节点。</small>            </div>            <div class="node-preview-list">              <article                v-for="(item, index) in parsedNodes"                :key="`${item.node.name}:${index}`"                class="node-preview-item"              >                <div>                  <strong>{{ item.node.name }}</strong>                  <p>{{ nodeSummary(item.node) }}</p>                </div>                <span                  class="protocol-tag"                  :class="{ unknown: item.isUnknownProtocol }"                >                  {{ item.protocol }}                  {{ item.isUnknownProtocol ? '· 原始对象保留' : '' }}                </span>              </article>              <p                v-if="parsedNodes.length === 0"                class="empty-state"              >没有可导入的节点              </p>            </div>            <div              v-if="previewWarnings.length > 0"              class="warning-panel"            >              <strong>解析警告</strong>              <ul>                <li                  v-for="(warning, index) in previewWarnings"                  :key="`${warning.code}:${index}`"                >                  {{ warning.message }}                </li>              </ul>            </div>          </section>        </template>        <p v-else class="empty-state">从左侧选择订阅源,或先创建一个新订阅源        </p>      </div>    </div>    <section v-if="lastImport" class="import-result">      <h3>最近一次导入结果</h3>      <div class="result-grid">        <div>          <strong>{{ lastImport.parsedCount }}</strong>          <span>解析节点</span>        </div>        <div>          <strong>{{ lastImport.importedCount }}</strong>          <span>导入节点</span>        </div>        <div>          <strong>{{ lastImport.filteredCount }}</strong>          <span>过滤节点</span>        </div>        <div>          <strong>{{ lastImport.renamedCount }}</strong>          <span>重命名节点</span>        </div>      </div>      <ul v-if="lastImport.warnings.length > 0">        <li          v-for="(warning, index) in lastImport.warnings"          :key="`${warning.code}:${index}`"        >          {{ warning.message }}        </li>      </ul>    </section>    <p v-if="errorMessage" class="message error">      {{ errorMessage }}    </p>    <p v-if="successMessage" class="message success">      {{ successMessage }}    </p>    <button      v-if="errorMessage || successMessage"      type="button"      class="clear-message"      @click="clearMessages"    >清除提示    </button>    <p class="config-node-count">当前配置中的节点:{{ configStore.proxyCount }}    </p>  </section></template><style scoped>.subscription-manager {  display: flex;  flex-direction: column;  gap: 18px;  min-width: 0;}.subscription-header,.editor-heading,.preview-heading {  display: flex;  align-items: center;  justify-content: space-between;  gap: 12px;}.subscription-header h2,.subscription-create h3,.subscription-list h3,.editor-heading h3,.preview-heading h4 {  margin: 0 0 6px;}.subscription-header p,.editor-heading p,.preview-heading p {  margin: 0;  color: #9ca3af;  font-size: 12px;}.subscription-count {  color: #cbd5e1;  font-size: 13px;}.subscription-create,.subscription-list,.subscription-editor,.import-result {  padding: 14px;  border: 1px solid #303846;  border-radius: 8px;  background: #171c26;}.subscription-create {  display: flex;  flex-direction: column;  gap: 12px;}.subscription-manager label {  display: flex;  flex-direction: column;  gap: 6px;  min-width: 0;  color: #cbd5e1;  font-size: 12px;}.subscription-manager input:not([type="checkbox"]),.subscription-manager select,.subscription-manager textarea {  width: 100%;  min-width: 0;  padding: 9px 10px;  border: 1px solid #3b4252;  border-radius: 6px;  color: #e5e7eb;  background: #10151e;  font: inherit;  font-size: 12px;}.subscription-manager textarea {  resize: vertical;  line-height: 1.6;  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;}.subscription-manager small {  color: #9ca3af;  font-size: 11px;}.field-row,.field-grid {  display: grid;  grid-template-columns: repeat(3, minmax(0, 1fr));  gap: 10px;}.field-row .grow {  grid-column: span 1;}.primary-button,.secondary-button,.danger-button {  padding: 8px 12px;  border: 1px solid #3b4252;  border-radius: 6px;  color: #e5e7eb;  background: #252b38;  cursor: pointer;  font-size: 12px;}.primary-button {  border-color: #4778c7;  background: #244b80;}.secondary-button {  background: #303846;}.danger-button {  border-color: #8d3c46;  background: #54242c;}button:disabled {  opacity: 0.5;  cursor: not-allowed;}.subscription-layout {  display: grid;  grid-template-columns: minmax(190px, 0.7fr) minmax(0, 2fr);  gap: 12px;  min-width: 0;}.subscription-list {  display: flex;  flex-direction: column;  gap: 8px;  align-self: start;}.subscription-item {  display: flex;  flex-direction: column;  align-items: flex-start;  gap: 5px;  padding: 10px;  border: 1px solid transparent;  border-radius: 6px;  color: #e5e7eb;  background: #202633;  text-align: left;  cursor: pointer;}.subscription-item.selected {  border-color: #4778c7;  background: #202f45;}.subscription-item-title {  font-weight: 600;}.subscription-item-meta,.subscription-item-state {  color: #9ca3af;  font-size: 11px;}.subscription-editor {  display: flex;  flex-direction: column;  gap: 14px;  min-width: 0;}.editor-heading {  padding-bottom: 10px;  border-bottom: 1px solid #303846;}.field-grid {  grid-template-columns: repeat(2, minmax(0, 1fr));}.filter-section,.worker-section {  display: flex;  flex-direction: column;  gap: 10px;  padding: 12px;  border: 1px solid #303846;  border-radius: 7px;  background: #131923;}.filter-section h4,.worker-section h4 {  margin: 0;  font-size: 13px;}.editor-actions {  display: flex;  flex-wrap: wrap;  align-items: center;  gap: 8px;}.enabled-toggle {  flex-direction: row !important;  align-items: center;  margin-right: auto;}.preview-section {  display: flex;  flex-direction: column;  gap: 12px;  padding-top: 14px;  border-top: 1px solid #303846;}.preview-heading {  align-items: flex-start;}.node-preview-list {  display: flex;  flex-direction: column;  gap: 7px;  max-height: 400px;  overflow: auto;}.node-preview-item {  display: flex;  align-items: center;  justify-content: space-between;  gap: 12px;  padding: 9px;  border: 1px solid #303846;  border-radius: 6px;  background: #121823;}.node-preview-item strong {  font-size: 12px;}.node-preview-item p {  margin: 5px 0 0;  color: #9ca3af;  font-size: 11px;}.protocol-tag {  flex-shrink: 0;  padding: 4px 6px;  border-radius: 4px;  color: #bfdbfe;  background: #1e3a5f;  font-size: 10px;}.protocol-tag.unknown {  color: #fde68a;  background: #493a1c;}.warning-panel {  padding: 10px;  border: 1px solid #6b4b38;  border-radius: 6px;  color: #fcd9a5;  background: #2b211b;  font-size: 12px;}.warning-panel p {  margin: 6px 0;}.warning-panel ul,.import-result ul {  margin: 8px 0 0;  padding-left: 20px;}.warning-panel li,.import-result li {  margin: 5px 0;}.import-result h3 {  margin: 0 0 12px;  font-size: 14px;}.result-grid {  display: grid;  grid-template-columns: repeat(4, minmax(0, 1fr));  gap: 8px;}.result-grid div {  display: flex;  flex-direction: column;  gap: 5px;  padding: 10px;  border-radius: 6px;  background: #202633;}.result-grid strong {  font-size: 18px;}.result-grid span {  color: #9ca3af;  font-size: 11px;}.empty-state {  margin: auto;  color: #9ca3af;  font-size: 12px;  text-align: center;}.message {  margin: 0;  font-size: 12px;}.message.error {  color: #fca5a5;}.message.success {  color: #86efac;}.clear-message {  align-self: flex-start;  padding: 5px 8px;  border: 1px solid #3b4252;  border-radius: 5px;  color: #cbd5e1;  background: #252b38;  cursor: pointer;  font-size: 11px;}.config-node-count {  margin: 0;  color: #9ca3af;  font-size: 12px;}@media (max-width: 850px) {  .subscription-layout {    grid-template-columns: 1fr;  }  .subscription-list {    max-height: 240px;    overflow: auto;  }}@media (max-width: 600px) {  .field-row,  .field-grid,  .result-grid {    grid-template-columns: 1fr;  }  .subscription-header,  .editor-heading,  .preview-heading {    align-items: flex-start;    flex-direction: column;  }}</style>
