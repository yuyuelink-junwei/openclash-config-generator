<script setup lang="ts">
import { computed, ref } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  createRuleDraft,
  createRuleProviderConfig,
  createRuleProviderDraft,
  getRuleProviderReferences,
  parseRule,
  serializeRule,
  validateRuleProviderMap,
  validateRules,
} from './rule-service'
import {
  DEFAULT_RULE_DRAFT,
  DEFAULT_RULE_PROVIDER_DRAFT,
  SUPPORTED_RULE_TYPES,
  type RuleDraft,
  type RuleProviderDraft,
  type SupportedRuleType,
} from './rule-types'
const configStore = useConfigStore()
const entries = computed(
  () => configStore.state?.entries.rules ?? [],
)
const rules = computed(
  () => entries.value.map((entry) => entry.value),
)
const ruleProviders = computed<Record<string, Record<string, unknown>>>(
  () => {
    const value = configStore.state?.['rule-providers'] ?? {}
    return value as Record<string, Record<string, unknown>>
  },
)
const ruleValidation = computed(() =>
  validateRules(rules.value, ruleProviders.value),
)
const providerValidation = computed(() =>
  validateRuleProviderMap(ruleProviders.value),
)
const editingRuleId = ref<string | null>(null)
const ruleDraft = ref<RuleDraft>({ ...DEFAULT_RULE_DRAFT })
const rawRuleDraft = ref('')
const isRawRuleEditor = ref(false)
const ruleError = ref('')
const draggedEntryId = ref<string | null>(null)
const providerDialogOpen = ref(false)
const editingProviderName = ref<string | null>(null)
const providerDraft = ref<RuleProviderDraft>({
  ...DEFAULT_RULE_PROVIDER_DRAFT,
})
const providerError = ref('')
const providerNames = computed(() =>
  Object.keys(ruleProviders.value).sort((a, b) =>
    a.localeCompare(b),
  ),
)
const ruleTypeOptions: SupportedRuleType[] = [
  ...SUPPORTED_RULE_TYPES,
]
function resetRuleForm(): void {
  editingRuleId.value = null
  ruleDraft.value = { ...DEFAULT_RULE_DRAFT }
  rawRuleDraft.value = ''
  isRawRuleEditor.value = false
  ruleError.value = ''
}
function startAddRule(): void {
  resetRuleForm()
}
function startEditRule(entryId: string, raw: string): void {
  const parsed = parseRule(raw)
  editingRuleId.value = entryId
  ruleError.value = ''
  if (parsed.supported && !parsed.error) {
    ruleDraft.value = createRuleDraft(parsed)
    isRawRuleEditor.value = false
    rawRuleDraft.value = ''
    return
  }
  isRawRuleEditor.value = true
  rawRuleDraft.value = raw
}
function saveRule(): void {
  if (!configStore.state) {
    ruleError.value = '配置尚未初始化'
    return
  }
  try {
    const value = isRawRuleEditor.value
      ? rawRuleDraft.value.trim()
      : serializeRule(ruleDraft.value)
    if (!value) {
      throw new Error('规则内容不能为空')
    }
    if (editingRuleId.value) {
      configStore.updateEntry(
        'rules',
        editingRuleId.value,
        value,
      )
    } else {
      configStore.addEntry('rules', value)
    }
    resetRuleForm()
  } catch (error) {
    ruleError.value =
      error instanceof Error
        ? error.message
        : '规则保存失败'
  }
}
function removeRule(entryId: string): void {
  if (!configStore.state) {
    return
  }
  configStore.deleteEntry('rules', entryId)
  if (editingRuleId.value === entryId) {
    resetRuleForm()
  }
}
function onRuleDragStart(entryId: string): void {
  draggedEntryId.value = entryId
}
function onRuleDragEnd(): void {
  draggedEntryId.value = null
}
function onRuleDrop(targetIndex: number): void {
  const sourceId = draggedEntryId.value
  if (!sourceId || !configStore.state) {
    draggedEntryId.value = null
    return
  }
  const sourceIndex = entries.value.findIndex(
    (entry) => entry.id === sourceId,
  )
  if (sourceIndex >= 0 && sourceIndex !== targetIndex) {
    configStore.moveEntry(
      'rules',
      sourceId,
      targetIndex,
    )
  }
  draggedEntryId.value = null
}
function openAddProvider(): void {
  editingProviderName.value = null
  providerDraft.value = { ...DEFAULT_RULE_PROVIDER_DRAFT }
  providerError.value = ''
  providerDialogOpen.value = true
}
function openEditProvider(name: string): void {
  const config = ruleProviders.value[name]
  if (!config) {
    return
  }
  editingProviderName.value = name
  providerDraft.value = createRuleProviderDraft(
    name,
    config,
  )
  providerError.value = ''
  providerDialogOpen.value = true
}
function closeProviderDialog(): void {
  providerDialogOpen.value = false
  editingProviderName.value = null
  providerError.value = ''
}
function saveProvider(): void {
  if (!configStore.state) {
    providerError.value = '配置尚未初始化'
    return
  }
  try {
    const name = providerDraft.value.name.trim()
    const oldName = editingProviderName.value
    if (
      oldName !== null &&
      name !== oldName &&
      Object.prototype.hasOwnProperty.call(
        ruleProviders.value,
        name,
      )
    ) {
      throw new Error(`规则集名称已存在:${name}`)
    }
    const created = createRuleProviderConfig(
      providerDraft.value,
    )
    const originalConfig =
      oldName !== null
        ? ruleProviders.value[oldName]
        : undefined
    const providers: Record<string, Record<string, unknown>> = {
      ...ruleProviders.value,
    }
    if (oldName !== null && oldName !== name) {
      delete providers[oldName]
    }
    providers[name] = {
      ...(originalConfig ?? {}),
      ...created,
    }
    configStore.updateProvider('rule-providers', providers)
    closeProviderDialog()
  } catch (error) {
    providerError.value =
      error instanceof Error
        ? error.message
        : '规则集保存失败'
  }
}
function removeProvider(name: string): void {
  if (!configStore.state) {
    return
  }
  const references = getRuleProviderReferences(
    rules.value,
    name,
  )
  if (references.length > 0) {
    const confirmed = window.confirm(
      `规则集 ${name} 当前被 ${references.length} 条 RULE-SET 规则引用。删除后这些规
则将失去对应规则集。仍要删除吗?`,
    )
    if (!confirmed) {
      return
    }
  }
  const providers: Record<string, Record<string, unknown>> = {
    ...ruleProviders.value,
  }
  delete providers[name]
  configStore.updateProvider('rule-providers', providers)
  if (editingProviderName.value === name) {
    closeProviderDialog()
  }
}
function setRuleType(value: string): void {
  if (
    SUPPORTED_RULE_TYPES.includes(
      value as SupportedRuleType,
    )
  ) {
    ruleDraft.value.type = value as SupportedRuleType
    ruleDraft.value.noResolve = false
  }
}
function textareaText(event: Event): string {
  return (event.target as HTMLTextAreaElement).value
}
function selectText(event: Event): string {
  return (event.target as HTMLSelectElement).value
}
const supportsNoResolve = computed(() =>
  ['GEOIP', 'IP-CIDR', 'RULE-SET'].includes(
    ruleDraft.value.type,
  ),
)
const isProviderHttp = computed(
  () => providerDraft.value.type === 'http',
)
const isProviderFile = computed(
  () => providerDraft.value.type === 'file',
)
</script>
<template>
  <main class="rules-manager">
    <header class="module-header">
      <div>
        <h2>分流规则</h2>
        <p>
        </p>
      </div>
      <button
        type="button"
        class="primary-button"
        @click="startAddRule"
      >
新增规则
      </button>
    </header>
    <section class="rules-section">
      <div class="section-title-row">
        <div>
          <h3>规则列表</h3>
          <p>拖动左侧手柄可以调整规则优先级。</p>
        </div>
        <span class="count-label">
          {{ entries.length }} 条规则
        </span>
      </div>
      <div
        v-if="entries.length === 0"
        class="empty-state"
      >
      </div>
      <div
        v-for="(entry, index) in entries"
        :key="entry.id"
        class="rule-row"
        :class="{          dragging: draggedEntryId === entry.id,          selected: editingRuleId === entry.id,        }"
        draggable="true"
        @dragstart="onRuleDragStart(entry.id)"
        @dragend="onRuleDragEnd"
        @dragover.prevent
        @drop.prevent="onRuleDrop(index)"
      >
        <span
          class="drag-handle"
          title="拖动排序"
          aria-label="拖动排序"
        >
⠿
        </span>
        <span class="rule-index">
          {{ index + 1 }}
        </span>
        <div class="rule-content">
          <template v-if="parseRule(entry.value).supported">
            <div class="rule-tags">
              <span class="type-tag">
                {{ parseRule(entry.value).type }}
              </span>
              <span
                v-if="parseRule(entry.value).noResolve"
                class="option-tag"
              >
                no-resolve
              </span>
            </div>
            <code>{{ entry.value }}</code>
            <small
              v-if="parseRule(entry.value).error"
              class="inline-error"
            >
              {{ parseRule(entry.value).error }}
            </small>
          </template>
          <template v-else>
            <div class="rule-tags">
              <span class="raw-tag">原始规则</span>
            </div>
            <code>{{ entry.value }}</code>
          </template>
        </div>
        <div class="rule-actions">
          <button
            type="button"
            class="secondary-button"
            @click="startEditRule(entry.id, entry.value)"
          >
编辑
          </button>
          <button
            type="button"
            class="danger-button"
            @click="removeRule(entry.id)"
          >
删除
          </button>
        </div>
      </div>
    </section>
    <section class="rules-section">
      <div class="section-title-row">
        <div>
          <h3>规则编辑器</h3>
          <p>
            GEOSITE、IP-CIDR、PROCESS-NAME、RULE-SET。
          </p>
        </div>
      </div>
      <div class="editor-grid">
        <label class="form-field">
          <span>规则类型</span>
          <select
            :value="ruleDraft.type"
            :disabled="isRawRuleEditor"
            @change="setRuleType(selectText($event))"
          >
            <option
              v-for="type in ruleTypeOptions"
              :key="type"
              :value="type"
            >
              {{ type }}
            </option>
          </select>
        </label>
        <label class="form-field">
          <span>策略目标</span>
          <input
            v-model="ruleDraft.target"
            :disabled="isRawRuleEditor"
            type="text"
            placeholder="DIRECT / REJECT / 代理组名称"
          />
        </label>
        <label
          v-if="!isRawRuleEditor"
          class="form-field full-width"
        >
          <span>
            {{
              ruleDraft.type === 'RULE-SET'
                ? '规则集名称'
                : '匹配值'
            }}
          </span>
          <input
            v-model="ruleDraft.value"
            type="text"
            :placeholder="              ruleDraft.type === 'RULE-SET'                ? '例如 geolocation-!cn'                : '填写域名、网段、进程名或 Geo 数据集名称'            "
          />
        </label>
        <label
          v-if="isRawRuleEditor"
          class="form-field full-width"
        >
          <span>原始规则字符串</span>
          <textarea
            :value="rawRuleDraft"
            rows="3"
            spellcheck="false"
            @input="rawRuleDraft = textareaText($event)"
          />
        </label>
        <label
          v-if="supportsNoResolve && !isRawRuleEditor"
          class="checkbox-field full-width"
        >
          <input
            v-model="ruleDraft.noResolve"
            type="checkbox"
          />
          <span>no-resolve</span>
        </label>
      </div>
      <p
        v-if="ruleError"
        class="form-error"
      >
        {{ ruleError }}
      </p>
      <div class="form-actions">
        <button
          type="button"
          class="primary-button"
          @click="saveRule"
        >
          {{ editingRuleId ? '保存修改' : '添加规则' }}
        </button>
        <button
          type="button"
          class="secondary-button"
          @click="resetRuleForm"
        >
清空编辑器
        </button>
      </div>
    </section>
    <section class="rules-section">
      <div class="section-title-row">
        <div>
          <h3>Rule Providers</h3>
          <p>
规则集定义保存在基础层 rule-providers,
            RULE-SET 规则通过名称引用这里的配置。
          </p>
        </div>
        <button
          type="button"
          class="primary-button"
          @click="openAddProvider"
        >
新增规则集
        </button>
      </div>
      <div
        v-if="providerNames.length === 0"
        class="empty-state"
      >
      </div>
      <div
        v-for="name in providerNames"
        :key="name"
        class="provider-row"
      >
        <div class="provider-content">
          <strong>{{ name }}</strong>
          <code>{{ JSON.stringify(ruleProviders[name]) }}</code>
          <small>
被 {{ getRuleProviderReferences(rules, name).length }}
条 RULE-SET 规则引用
          </small>
        </div>
        <div class="rule-actions">
          <button
            type="button"
            class="secondary-button"
            @click="openEditProvider(name)"
          >
编辑
          </button>
          <button
            type="button"
            class="danger-button"
            @click="removeProvider(name)"
          >
删除
          </button>
        </div>
      </div>
    </section>
    <section
      v-if="ruleValidation.errors.length || ruleValidation.warnings.length"
      class="validation-section"
    >
      <h3>规则检查</h3>
      <div
        v-for="(issue, index) in ruleValidation.errors"
        :key="`rule-error-${index}`"
        class="validation-item error"
      >
        <strong>错误</strong>
        <span>{{ issue.message }}</span>
      </div>
      <div
        v-for="(issue, index) in ruleValidation.warnings"
        :key="`rule-warning-${index}`"
        class="validation-item warning"
      >
        <strong>提示</strong>
        <span>{{ issue.message }}</span>
      </div>
    </section>
    <section
      v-if="providerValidation.errors.length"
      class="validation-section"
    >
      <h3>规则集检查</h3>
      <div
        v-for="(issue, index) in providerValidation.errors"
        :key="`provider-error-${index}`"
        class="validation-item error"
      >
        <strong>错误</strong>
        <span>{{ issue.message }}</span>
      </div>
    </section>
    <div
      v-if="providerDialogOpen"
      class="dialog-backdrop"
      @click.self="closeProviderDialog"
    >
      <section
        class="provider-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="provider-dialog-title"
      >
        <header>
          <h3 id="provider-dialog-title">
            {{ editingProviderName ? '编辑规则集' : '新增规则集' }}
          </h3>
          <button
            type="button"
            class="icon-button"
            aria-label="关闭"
            @click="closeProviderDialog"
          >
            ×
          </button>
        </header>
        <div class="dialog-fields">
          <label class="form-field">
            <span>规则集名称</span>
            <input
              v-model="providerDraft.name"
              :disabled="editingProviderName !== null"
              type="text"
              placeholder="例如 geolocation-!cn"
            />
          </label>
          <label class="form-field">
            <span>类型</span>
            <select v-model="providerDraft.type">
              <option value="http">http</option>
              <option value="file">file</option>
              <option value="inline">inline</option>
            </select>
          </label>
          <label class="form-field">
            <span>Behavior</span>
            <select v-model="providerDraft.behavior">
              <option value="domain">domain</option>
              <option value="ipcidr">ipcidr</option>
              <option value="classical">classical</option>
            </select>
          </label>
          <label
            v-if="providerDraft.type !== 'inline'"
            class="form-field"
          >
            <span>Format</span>
            <select v-model="providerDraft.format">
              <option value="yaml">yaml</option>
              <option value="text">text</option>
              <option value="mrs">mrs</option>
            </select>
          </label>
          <label
            v-if="isProviderHttp"
            class="form-field"
          >
            <span>URL</span>
            <input
              v-model="providerDraft.url"
              type="url"
              placeholder="https://example.com/rules.yaml"
            />
          </label>
          <label
            v-if="isProviderHttp || isProviderFile"
            class="form-field"
          >
            <span>本地 Path</span>
            <input
              v-model="providerDraft.path"
              type="text"
              placeholder="./rule-providers/example.yaml"
            />
          </label>
          <label
            v-if="isProviderHttp"
            class="form-field"
          >
            <span>更新间隔(秒)</span>
            <input
              v-model="providerDraft.interval"
              type="number"
              min="1"
              step="1"
            />
          </label>
          <label class="form-field">
            <span>下载使用的代理组(可选)</span>
            <input
              v-model="providerDraft.proxy"
              type="text"
              placeholder="例如 PROXY"
            />
          </label>
        </div>
        <p
          v-if="providerError"
          class="form-error"
        >
          {{ providerError }}
        </p>
        <footer class="form-actions">
          <button
            type="button"
            class="primary-button"
            @click="saveProvider"
          >
保存规则集
          </button>
          <button
            type="button"
            class="secondary-button"
            @click="closeProviderDialog"
          >
取消
          </button>
        </footer>
      </section>
    </div>
  </main>
</template>
<style scoped>
.rules-manager {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.module-header,
.section-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}
.module-header h2,
.section-title-row h3 {
  margin: 0;
}
.module-header p,
.section-title-row p {
  margin: 6px 0 0;
  color: var(--text-secondary, #888);
  font-size: 13px;
  line-height: 1.6;
}
.rules-section,
.validation-section {
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 17px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 10px;
}
.section-title-row {
  align-items: center;
}
.section-title-row h3 {
  font-size: 16px;
}
.count-label {
  flex: 0 0 auto;
  color: var(--text-secondary, #888);
  font-size: 12px;
}
.rule-row,
.provider-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 11px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 8px;
  background: var(--surface-background, transparent);
}
.rule-row.dragging {
  opacity: 0.45;
}
.rule-row.selected {
  border-color: var(--accent-color, #4778d8);
}
.drag-handle {
  flex: 0 0 auto;
  cursor: grab;
  color: var(--text-secondary, #888);
  font-size: 20px;
  user-select: none;
}
.rule-index {
  flex: 0 0 24px;
  color: var(--text-secondary, #888);
  font-size: 12px;
  text-align: center;
}
.rule-content,
.provider-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.rule-content code,
.provider-content code {
  overflow-wrap: anywhere;
  color: var(--text-primary, inherit);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
}
.rule-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.type-tag,
.option-tag,
.raw-tag {
  display: inline-flex;
  width: fit-content;
  padding: 3px 7px;
  border-radius: 5px;
  background: var(--tag-background, #eee);
  color: var(--text-primary, #333);
  font-size: 10px;
  font-weight: 600;
}
.raw-tag {
  background: var(--warning-background, #f5edda);
}
.inline-error,
.provider-content small {
  color: var(--text-secondary, #888);
  font-size: 11px;
}
.rule-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
}
button {
  cursor: pointer;
  font: inherit;
}
.primary-button,
.secondary-button,
.danger-button {
  padding: 8px 11px;
  border: 1px solid var(--border-color, #ccc);
  border-radius: 7px;
  font-size: 12px;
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
.editor-grid,
.dialog-fields {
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
.form-field select,
.form-field textarea {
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
.full-width {
  grid-column: 1 / -1;
}
.checkbox-field {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.checkbox-field input {
  width: 16px;
  height: 16px;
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
  padding: 20px;
  color: var(--text-secondary, #888);
  font-size: 13px;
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
.dialog-backdrop {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgb(0 0 0 / 45%);
}
.provider-dialog {
  display: flex;
  flex-direction: column;
  gap: 17px;
  width: min(560px, 100%);
  max-height: 90vh;
  overflow: auto;
  padding: 19px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 12px;
  background: var(--panel-background, #fff);
  color: var(--text-primary, #222);
}
.provider-dialog header,
.provider-dialog footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.provider-dialog h3 {
  margin: 0;
  font-size: 16px;
}
.icon-button {
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 24px;
}
@media (max-width: 700px) {
  .module-header,
  .section-title-row {
    align-items: stretch;
    flex-direction: column;
  }
  .editor-grid,
  .dialog-fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .rule-row,
  .provider-row {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .rule-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .rule-content {
    flex-basis: calc(100% - 70px);
  }
}
</style>
