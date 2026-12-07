<script setup lang="ts">
import { computed, ref } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  createProxyGroupConfig,
  createProxyGroupDraft,
  getProxyGroupTypeLabel,
  mergeProxyGroupConfig,
  validateProxyGroups,
} from './group-service'
import {
  DEFAULT_PROXY_GROUP_DRAFT,
  PROXY_GROUP_TYPES,
  type ProxyGroupDraft,
  type ProxyGroupType,
} from './group-types'
const configStore = useConfigStore()
const groupEntries = computed(
  () => configStore.state?.entries['proxy-groups'] ?? [],
)
const proxyEntries = computed(
  () => configStore.state?.entries.proxies ?? [],
)
const proxyProviderMap = computed<Record<string, unknown>>(
  () => configStore.state?.['proxy-providers'] ?? {},
)
const groupValues = computed(
  () => groupEntries.value.map((entry) => entry.value),
)
const proxyNames = computed(() =>
  proxyEntries.value
    .map((entry) => entry.value.name)
    .filter((name): name is string => Boolean(name)),
)
const groupNames = computed(() =>
  groupValues.value
    .map((group) => group.name)
    .filter(Boolean),
)
const providerNames = computed(() =>
  Object.keys(proxyProviderMap.value),
)
const validation = computed(() =>
  validateProxyGroups(
    groupValues.value,
    proxyNames.value,
    providerNames.value,
  ),
)
const editingId = ref<string | null>(null)
const editingOriginal = ref<Record<string, unknown> | null>(null)
const draft = ref<ProxyGroupDraft>({
  ...DEFAULT_PROXY_GROUP_DRAFT,
})
const formError = ref('')
const draggedEntryId = ref<string | null>(null)
const groupTypeOptions = [...PROXY_GROUP_TYPES]
const isSelect = computed(
  () => draft.value.type === 'select',
)
const isUrlTest = computed(
  () => draft.value.type === 'url-test',
)
const isLoadBalance = computed(
  () => draft.value.type === 'load-balance',
)
const showHealthSettings = computed(
  () => draft.value.type !== 'select',
)
const selectableProxyNames = computed(() =>
  proxyNames.value,
)
const selectableGroupNames = computed(() =>
  groupNames.value.filter(
    (name) => name !== draft.value.name.trim(),
  ),
)
function resetForm(): void {
  editingId.value = null
  editingOriginal.value = null
  draft.value = { ...DEFAULT_PROXY_GROUP_DRAFT }
  formError.value = ''
}
function startAdd(): void {
  resetForm()
}
function startEdit(
  id: string,
  value: Record<string, unknown>,
): void {
  editingId.value = id
  editingOriginal.value = { ...value }
  draft.value = createProxyGroupDraft(value)
  formError.value = ''
}
function toggleArrayValue(
  key: 'proxies' | 'use',
  value: string,
  checked: boolean,
): void {
  const current = draft.value[key]
  if (checked) {
    if (!current.includes(value)) {
      draft.value[key] = [...current, value]
    }
    return
  }
  draft.value[key] = current.filter(
    (item) => item !== value,
  )
}
function isArrayValueChecked(
  key: 'proxies' | 'use',
  value: string,
): boolean {
  return draft.value[key].includes(value)
}
function setGroupType(value: string): void {
  if (
    PROXY_GROUP_TYPES.includes(value as ProxyGroupType)
  ) {
    draft.value.type = value as ProxyGroupType
    formError.value = ''
  }
}
function saveGroup(): void {
  if (!configStore.state) {
    formError.value = '配置尚未初始化'
    return
  }
  try {
    const config = createProxyGroupConfig(draft.value)
    const duplicate = groupEntries.value.some(
      (entry) =>
        entry.value.name === config.name &&
        entry.id !== editingId.value,
    )
    if (duplicate) {
      throw new Error(
        `代理组名称已存在:${config.name}`,
      )
    }
    if (editingId.value) {
      const original = editingOriginal.value ?? {}
      const merged = mergeProxyGroupConfig(
        original,
        config,
      )
      configStore.updateEntry(
        'proxy-groups',
        editingId.value,
        merged,
      )
    } else {
      configStore.addEntry(
        'proxy-groups',
        config,
      )
    }
    resetForm()
  } catch (error) {
    formError.value =
      error instanceof Error
        ? error.message
        : '代理组保存失败'
  }
}
function removeGroup(
  id: string,
  name: string,
): void {
  if (!configStore.state) {
    return
  }
  const referencedBy = groupValues.value
    .filter((group) =>
      Array.isArray(group.proxies)
        ? group.proxies.includes(name)
        : false,
    )
    .map((group) => group.name)
  const message =
    referencedBy.length > 0
      ? `代理组 ${name} 被以下组引用:${referencedBy.join('、')}。删除后这些引用将失
效。仍要删除吗?`
      : `确定删除代理组 ${name} 吗?`
  if (!window.confirm(message)) {
    return
  }
  configStore.deleteEntry('proxy-groups', id)
  if (editingId.value === id) {
    resetForm()
  }
}
function onDragStart(id: string): void {
  draggedEntryId.value = id
}
function onDragEnd(): void {
  draggedEntryId.value = null
}
function onDrop(targetIndex: number): void {
  const sourceId = draggedEntryId.value
  if (!sourceId || !configStore.state) {
    draggedEntryId.value = null
    return
  }
  const sourceIndex = groupEntries.value.findIndex(
    (entry) => entry.id === sourceId,
  )
  if (sourceIndex >= 0 && sourceIndex !== targetIndex) {
    configStore.moveEntry(
      'proxy-groups',
      sourceId,
      targetIndex,
    )
  }
  draggedEntryId.value = null
}
function selectText(event: Event): string {
  return (event.target as HTMLSelectElement).value
}
function formatMembers(value: unknown): string {
  if (!Array.isArray(value)) {
    return '无'
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .join('、') || '无'
}
function groupSummary(
  value: Record<string, unknown>,
): string {
  const parts: string[] = []
  if (Array.isArray(value.proxies)) {
    parts.push(`显式成员 ${value.proxies.length}`)
  }
  if (Array.isArray(value.use)) {
    parts.push(`订阅提供者 ${value.use.length}`)
  }
  if (typeof value.filter === 'string' && value.filter) {
    parts.push('已设置正则筛选')
  }
  return parts.join(' · ') || '未配置成员'
}
</script>
<template>
  <main class="groups-manager">
    <header class="module-header">
      <div>
        <h2>代理组</h2>
        <p>
        </p>
      </div>
      <button
        type="button"
        class="primary-button"
        @click="startAdd"
      >
新增代理组
      </button>
    </header>
    <section class="groups-section">
      <div class="section-heading">
        <div>
          <h3>代理组列表</h3>
          <p>拖动左侧手柄调整代理组顺序。</p>
        </div>
        <span class="count-label">
          {{ groupEntries.length }} 个代理组
        </span>
      </div>
      <div
        v-if="groupEntries.length === 0"
        class="empty-state"
      >
      </div>
      <article
        v-for="(entry, index) in groupEntries"
        :key="entry.id"
        class="group-row"
        :class="{          dragging: draggedEntryId === entry.id,          selected: editingId === entry.id,        }"
        draggable="true"
        @dragstart="onDragStart(entry.id)"
        @dragend="onDragEnd"
        @dragover.prevent
        @drop.prevent="onDrop(index)"
      >
        <span
          class="drag-handle"
          title="拖动排序"
          aria-label="拖动排序"
        >
⠿
        </span>
        <span class="group-index">
          {{ index + 1 }}
        </span>
        <div class="group-content">
          <div class="group-title">
            <strong>{{ entry.value.name }}</strong>
            <span class="type-tag">
              {{ getProxyGroupTypeLabel(entry.value.type as ProxyGroupType) }}
            </span>
          </div>
          <code>{{ groupSummary(entry.value) }}</code>
          <small>
成员:{{ formatMembers(entry.value.proxies) }}
          </small>
          <small v-if="Array.isArray(entry.value.use)">
            Provider:{{ formatMembers(entry.value.use) }}
          </small>
          <small v-if="entry.value.filter">
            filter:{{ entry.value.filter }}
          </small>
        </div>
        <div class="row-actions">
          <button
            type="button"
            class="secondary-button"
            @click="startEdit(entry.id, entry.value)"
          >
编辑
          </button>
          <button
            type="button"
            class="danger-button"
            @click="removeGroup(entry.id, entry.value.name)"
          >
删除
          </button>
        </div>
      </article>
    </section>
    <section class="groups-section">
      <div class="section-heading">
        <div>
          <h3>
            {{ editingId ? '编辑代理组' : '新增代理组' }}
          </h3>
          <p>
          </p>
        </div>
      </div>
      <div class="form-grid">
        <label class="form-field">
          <span>代理组名称</span>
          <input
            v-model="draft.name"
            type="text"
            placeholder="例如节点选择"
          />
        </label>
        <label class="form-field">
          <span>代理组类型</span>
          <select
            :value="draft.type"
            @change="setGroupType(selectText($event))"
          >
            <option
              v-for="type in groupTypeOptions"
              :key="type"
              :value="type"
            >
              {{ type }}
            </option>
          </select>
        </label>
      </div>
      <div class="member-section">
        <h4>显式成员 proxies</h4>
        <p>
        </p>
        <div
          v-if="selectableProxyNames.length === 0 && selectableGroupNames.length === 0"
          class="empty-state"
        >
        </div>
        <div
          v-if="selectableProxyNames.length"
          class="member-list"
        >
          <label
            v-for="name in selectableProxyNames"
            :key="`proxy-${name}`"
            class="member-option"
          >
            <input
              type="checkbox"
              :checked="isArrayValueChecked('proxies', name)"
              @change="                toggleArrayValue(                  'proxies',                  name,                  ($event.target as HTMLInputElement).checked,                )              "
            />
            <span>{{ name }}</span>
            <small>节点</small>
          </label>
        </div>
        <div
          v-if="selectableGroupNames.length"
          class="member-list nested-list"
        >
          <label
            v-for="name in selectableGroupNames"
            :key="`group-${name}`"
            class="member-option"
          >
            <input
              type="checkbox"
              :checked="isArrayValueChecked('proxies', name)"
              @change="                toggleArrayValue(                  'proxies',                  name,                  ($event.target as HTMLInputElement).checked,                )              "
            />
            <span>{{ name }}</span>
            <small>嵌套代理组</small>
          </label>
        </div>
      </div>
      <div class="member-section">
        <h4>订阅提供者 use</h4>
        <p>
          filter 和 exclude-filter 作用于动态引入的成员。
        </p>
        <div
          v-if="providerNames.length === 0"
          class="empty-state"
        >
        </div>
        <div
          v-else
          class="member-list"
        >
          <label
            v-for="name in providerNames"
            :key="`provider-${name}`"
            class="member-option"
          >
            <input
              type="checkbox"
              :checked="isArrayValueChecked('use', name)"
              @change="                toggleArrayValue(                  'use',                  name,                  ($event.target as HTMLInputElement).checked,                )              "
            />
            <span>{{ name }}</span>
            <small>Provider</small>
          </label>
        </div>
      </div>
      <div class="form-grid">
        <label class="form-field full-width">
          <span>filter 正则</span>
          <input
            v-model="draft.filter"
            type="text"
            spellcheck="false"
            placeholder="例如 (?i)香港|HK"
          />
          <small>筛选动态引入的节点名称。</small>
        </label>
        <label class="form-field full-width">
          <span>exclude-filter 正则</span>
          <input
            v-model="draft.excludeFilter"
            type="text"
            spellcheck="false"
            placeholder="例如套餐|到期|剩余流量"
          />
          <small>排除名称匹配该正则的动态成员。</small>
        </label>
      </div>
      <section
        v-if="showHealthSettings"
        class="health-section"
      >
        <h4>健康检查</h4>
        <label class="form-field">
          <span>健康检查 URL</span>
          <input
            v-model="draft.url"
            type="url"
            placeholder="https://www.gstatic.com/generate_204"
          />
        </label>
        <div class="form-grid">
          <label class="form-field">
            <span>检查间隔(秒)</span>
            <input
              v-model="draft.interval"
              type="number"
              min="1"
              step="1"
            />
          </label>
          <label class="form-field">
            <span>超时时间(毫秒)</span>
            <input
              v-model="draft.timeout"
              type="number"
              min="1"
              step="1"
            />
          </label>
          <label class="form-field">
            <span>最大连续失败次数</span>
            <input
              v-model="draft.maxFailedTimes"
              type="number"
              min="1"
              step="1"
            />
          </label>
          <label
            v-if="isUrlTest"
            class="form-field"
          >
            <span>延迟切换容差(毫秒)</span>
            <input
              v-model="draft.tolerance"
              type="number"
              min="0"
              step="1"
            />
          </label>
        </div>
        <label class="checkbox-option">
          <input
            v-model="draft.lazy"
            type="checkbox"
          />
          <span>延迟健康检查(lazy)</span>
        </label>
      </section>
      <section
        v-if="isLoadBalance"
        class="health-section"
      >
        <h4>负载均衡</h4>
        <label class="form-field">
          <span>负载均衡策略</span>
          <select v-model="draft.strategy">
            <option value="consistent-hashing">
              consistent-hashing
            </option>
            <option value="round-robin">
              round-robin
            </option>
          </select>
        </label>
      </section>
      <section class="health-section">
        <h4>其他选项</h4>
        <label
          v-if="isSelect"
          class="form-field"
        >
          <span>默认选中成员</span>
          <input
            v-model="draft.defaultSelected"
            type="text"
            placeholder="填写成员名称"
          />
        </label>
        <label class="form-field">
          <span>空组回退目标(empty-fallback)</span>
          <input
            v-model="draft.emptyFallback"
            type="text"
            placeholder="填写代理名称"
          />
          <small>填写代理名称,不要填写代理组名称。</small>
        </label>
        <label class="form-field">
          <span>健康检查预期状态码(可选)</span>
          <input
            v-model="draft.expectedStatus"
            type="text"
            placeholder="例如 204 或 200-204"
          />
        </label>
        <label class="checkbox-option">
          <input
            v-model="draft.disableUdp"
            type="checkbox"
          />
          <span>禁用 UDP(disable-udp)</span>
        </label>
        <label class="checkbox-option">
          <input
            v-model="draft.hidden"
            type="checkbox"
          />
          <span>在面板中隐藏该组(hidden)</span>
        </label>
      </section>
      <p
        v-if="formError"
        class="form-error"
      >
        {{ formError }}
      </p>
      <div class="form-actions">
        <button
          type="button"
          class="primary-button"
          @click="saveGroup"
        >
          {{ editingId ? '保存修改' : '添加代理组' }}
        </button>
        <button
          type="button"
          class="secondary-button"
          @click="resetForm"
        >
清空表单
        </button>
      </div>
    </section>
    <section
      v-if="validation.errors.length || validation.warnings.length"
      class="validation-section"
    >
      <h3>代理组检查</h3>
      <div
        v-for="(issue, index) in validation.errors"
        :key="`group-error-${index}`"
        class="validation-item error"
      >
        <strong>错误</strong>
        <span>{{ issue.message }}</span>
      </div>
      <div
        v-for="(issue, index) in validation.warnings"
        :key="`group-warning-${index}`"
        class="validation-item warning"
      >
        <strong>提示</strong>
        <span>{{ issue.message }}</span>
      </div>
    </section>
    <section
      v-else
      class="validation-section validation-ok"
    >
    </section>
    <p class="security-note">
    </p>
  </main>
</template>
<style scoped>
.groups-manager {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.module-header,
.section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}
.module-header h2,
.section-heading h3 {
  margin: 0;
}
.module-header p,
.section-heading p,
.member-section p {
  margin: 6px 0 0;
  color: var(--text-secondary, #888);
  font-size: 13px;
  line-height: 1.6;
}
.groups-section,
.validation-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 17px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 10px;
}
.section-heading {
  align-items: center;
}
.section-heading h3 {
  font-size: 16px;
}
.count-label {
  flex: 0 0 auto;
  color: var(--text-secondary, #888);
  font-size: 12px;
}
.group-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 8px;
}
.group-row.dragging {
  opacity: 0.45;
}
.group-row.selected {
  border-color: var(--accent-color, #4778d8);
}
.drag-handle {
  flex: 0 0 auto;
  color: var(--text-secondary, #888);
  cursor: grab;
  font-size: 20px;
  user-select: none;
}
.group-index {
  flex: 0 0 22px;
  color: var(--text-secondary, #888);
  font-size: 12px;
  text-align: center;
}
.group-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.group-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.group-title strong {
  overflow-wrap: anywhere;
  font-size: 14px;
}
.type-tag {
  padding: 3px 7px;
  border-radius: 5px;
  background: var(--tag-background, #eee);
  color: var(--text-primary, #333);
  font-size: 10px;
}
.group-content code,
.group-content small {
  overflow-wrap: anywhere;
  color: var(--text-secondary, #888);
  font-size: 11px;
  line-height: 1.5;
}
.row-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13px;
}
.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
}
.form-field input,
.form-field select {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--border-color, #ccc);
  border-radius: 7px;
  background: var(--input-background, transparent);
  color: var(--text-primary, inherit);
  font: inherit;
  font-weight: 400;
}
.form-field small {
  color: var(--text-secondary, #888);
  font-size: 11px;
  font-weight: 400;
  line-height: 1.5;
}
.full-width {
  grid-column: 1 / -1;
}
.member-section,
.health-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 13px;
  border-top: 1px solid var(--border-color, #ddd);
}
.member-section h4,
.health-section h4 {
  margin: 0;
  font-size: 14px;
}
.member-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.nested-list {
  padding-top: 8px;
  border-top: 1px dashed var(--border-color, #ddd);
}
.member-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 7px;
  font-size: 12px;
}
.member-option input {
  flex: 0 0 auto;
}
.member-option span {
  flex: 1;
  overflow-wrap: anywhere;
}
.member-option small {
  flex: 0 0 auto;
  color: var(--text-secondary, #888);
  font-size: 10px;
}
.checkbox-option {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.checkbox-option input {
  width: 16px;
  height: 16px;
}
.primary-button,
.secondary-button,
.danger-button {
  padding: 8px 11px;
  border: 1px solid var(--border-color, #ccc);
  border-radius: 7px;
  font-size: 12px;
  cursor: pointer;
}
.primary-button {
  border-color: var(--accent-color, #4778d8);
  background: var(--accent-color, #4778d8);
  color: white;
}
.secondary-button {
  background: transparent;
  color: var(--text-primary, inherit);
}
.danger-button {
  border-color: #d66;
  background: transparent;
  color: #c44;
}
.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.form-error {
  margin: 0;
  color: #c44;
  font-size: 12px;
}
.empty-state {
  padding: 16px;
  color: var(--text-secondary, #888);
  font-size: 12px;
  text-align: center;
}
.validation-section h3 {
  margin: 0;
  font-size: 14px;
}
.validation-item {
  display: flex;
  gap: 9px;
  font-size: 12px;
  line-height: 1.5;
}
.validation-item strong {
  flex: 0 0 auto;
}
.validation-item.error strong {
  color: #c44;
}
.validation-item.warning strong {
  color: #b7791f;
}
.validation-ok {
  color: #27834a;
  font-size: 12px;
}
.security-note {
  margin: 0;
  color: var(--text-secondary, #888);
  font-size: 12px;
  line-height: 1.7;
}
@media (max-width: 700px) {
  .module-header,
  .section-heading {
    align-items: stretch;
    flex-direction: column;
  }
  .form-grid,
  .member-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .group-row {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .row-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .group-content {
    flex-basis: calc(100% - 70px);
  }
}
</style>
