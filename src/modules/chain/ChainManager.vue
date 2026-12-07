<script setup lang="ts">
import { computed, ref } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  applyDialerProxy,
  getChainRelationships,
  removeDialerProxy,
  validateChainConfiguration,
} from './chain-service'
const configStore = useConfigStore()
const selectedEntryId = ref('')
const selectedLandingId = ref('')
const operationMessage = ref('')
const operationError = ref(false)
const proxyEntries = computed(() => {
  return configStore.state?.entries.proxies ?? []
})
const proxyOptions = computed(() => {
  return proxyEntries.value.map((entry) => ({
    id: entry.id,
    name: entry.value.name,
    type: entry.value.type,
    dialerProxy:
      typeof entry.value['dialer-proxy'] === 'string'
        ? entry.value['dialer-proxy']
        : '',
  }))
})
const chainRelationships = computed(() => {
  return getChainRelationships(proxyEntries.value)
})
const chainValidation = computed(() => {
  return validateChainConfiguration(proxyEntries.value)
})
const selectedEntry = computed(() => {
  return proxyEntries.value.find(
    (entry) => entry.id === selectedEntryId.value,
  )
})
const selectedLanding = computed(() => {
  return proxyEntries.value.find(
    (entry) => entry.id === selectedLandingId.value,
  )
})
const availableEntryOptions = computed(() => {
  if (!selectedLandingId.value) {
    return proxyOptions.value
  }
  return proxyOptions.value.filter(
    (option) => option.id !== selectedLandingId.value,
  )
})
const canApply = computed(() => {
  return Boolean(
    selectedEntry.value
    && selectedLanding.value
    && selectedEntry.value.id !== selectedLanding.value.id,
  )
})
function showMessage(message: string, isError = false) {
  operationMessage.value = message
  operationError.value = isError
}
function clearMessage() {
  operationMessage.value = ''
  operationError.value = false
}
function applyChain() {
  clearMessage()
  if (!selectedEntryId.value || !selectedLandingId.value) {
    showMessage('请先选择入口节点和落地节点。', true)
    return
  }
  try {
    const updatedNode = applyDialerProxy(
      proxyEntries.value,
      selectedLandingId.value,
      selectedEntryId.value,
    )
    configStore.updateEntry(
      'proxies',
      selectedLandingId.value,
      updatedNode,
    )
    showMessage(
      `已设置链路:${selectedEntry.value?.value.name} → 
${selectedLanding.value?.value.name}`,
    )
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : '设置链式代理失败。'
    showMessage(message, true)
  }
}
function clearChain(landingId: string) {
  clearMessage()
  try {
    const updatedNode = removeDialerProxy(
      proxyEntries.value,
      landingId,
    )
    configStore.updateEntry(
      'proxies',
      landingId,
      updatedNode,
    )
    showMessage('已解除该落地节点的链式代理。')
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : '解除链式代理失败。'
    showMessage(message, true)
  }
}
function getValidationLabel(code: string): string {
  const labels: Record<string, string> = {
    DUPLICATE_NODE_NAME: '节点名称重复',
    EMPTY_NODE_NAME: '节点名称为空',
    DANGLING_DIALER_PROXY: '入口节点引用无效',
    CHAIN_CYCLE: '链路循环',
  }
  return labels[code] ?? code
}
</script>
<template>
  <section class="chain-manager">
    <header class="chain-header">
      <div>
        <h2>链式代理</h2>
        <p>
        </p>
      </div>
      <span class="chain-count">
        {{ chainRelationships.length }} 条链路
      </span>
    </header>
    <section class="chain-form">
      <div class="field">
        <label for="chain-entry">入口节点</label>
        <select
          id="chain-entry"
          v-model="selectedEntryId"
        >
          <option value="">
请选择入口节点
          </option>
          <option
            v-for="option in availableEntryOptions"
            :key="option.id"
            :value="option.id"
          >
            {{ option.name }}({{ option.type }})
          </option>
        </select>
        <p class="field-help">
        </p>
      </div>
      <div class="chain-arrow" aria-hidden="true">
        →
      </div>
      <div class="field">
        <label for="chain-landing">落地节点</label>
        <select
          id="chain-landing"
          v-model="selectedLandingId"
        >
          <option value="">
请选择落地节点
          </option>
          <option
            v-for="option in proxyOptions"
            :key="option.id"
            :value="option.id"
          >
            {{ option.name }}({{ option.type }})
            {{ option.dialerProxy ? '· 已有链路' : '' }}
          </option>
        </select>
        <p class="field-help">
          dialer-proxy 会写入落地节点的 YAML 节点对象。
        </p>
      </div>
      <button
        type="button"
        class="primary-button"
        :disabled="!canApply"
        @click="applyChain"
      >
应用链式代理
      </button>
    </section>
    <div
      v-if="operationMessage"
      class="operation-message"
      :class="{ error: operationError }"
      role="status"
    >
      {{ operationMessage }}
    </div>
    <section class="chain-list-section">
      <div class="section-heading">
        <h3>当前链路</h3>
        <span>{{ chainRelationships.length }} 条</span>
      </div>
      <div
        v-if="chainRelationships.length === 0"
        class="empty-state"
      >
      </div>
      <ul
        v-else
        class="chain-list"
      >
        <li
          v-for="relationship in chainRelationships"
          :key="relationship.landingId"
          class="chain-item"
        >
          <div class="chain-item-content">
            <span class="node-name">
              {{ relationship.entryName }}
            </span>
            <span class="chain-item-arrow">
              →
            </span>
            <span class="node-name">
              {{ relationship.landingName }}
            </span>
          </div>
          <button
            type="button"
            class="danger-button"
            @click="clearChain(relationship.landingId)"
          >
解除
          </button>
        </li>
      </ul>
    </section>
    <section class="validation-section">
      <div class="section-heading">
        <h3>链路检查</h3>
        <span
          class="validation-status"
          :class="{ invalid: !chainValidation.valid }"
        >
          {{ chainValidation.valid ? '检查通过' : '发现问题' }}
        </span>
      </div>
      <p
        v-if="chainValidation.valid"
        class="validation-ok"
      >
      </p>
      <ul
        v-else
        class="validation-list"
      >
        <li
          v-for="(issue, index) in chainValidation.issues"
          :key="`${issue.code}-${index}`"
        >
          <strong>{{ getValidationLabel(issue.code) }}</strong>
          <span>{{ issue.message }}</span>
        </li>
      </ul>
    </section>
    <section class="chain-note">
      <h3>配置说明</h3>
      <ul>
        <li>入口节点和落地节点必须是两个不同的现有节点。</li>
        <li>链路关系写在落地节点的 dialer-proxy 字段中。</li>
        <li>已有 dialer-proxy 不会被静默覆盖。</li>
        <li>解除链路只删除 dialer-proxy,不会删除节点。</li>
        <li>原节点的其他协议字段和未知字段都会保留。</li>
      </ul>
    </section>
  </section>
</template>
<style scoped>
.chain-manager {
  display: flex;
  flex-direction: column;
  gap: 22px;
  color: var(--text-primary, #e5e7eb);
}
.chain-header,
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.chain-header h2,
.section-heading h3,
.chain-note h3 {
  margin: 0;
}
.chain-header p {
  margin: 7px 0 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 13px;
  line-height: 1.6;
}
.chain-count,
.section-heading > span {
  color: var(--text-secondary, #9ca3af);
  font-size: 12px;
  white-space: nowrap;
}
.chain-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr);
  align-items: end;
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 10px;
  background: var(--panel-background, #111827);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.field label {
  font-size: 13px;
  font-weight: 600;
}
.field select {
  width: 100%;
  min-height: 38px;
  padding: 7px 10px;
  color: inherit;
  border: 1px solid var(--border-color, #4b5563);
  border-radius: 6px;
  background: var(--input-background, #1f2937);
}
.field-help {
  margin: 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.5;
}
.chain-arrow {
  align-self: center;
  padding-top: 16px;
  color: var(--text-secondary, #9ca3af);
  text-align: center;
  font-size: 22px;
}
.primary-button,
.danger-button {
  min-height: 36px;
  padding: 7px 12px;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}
.primary-button {
  grid-column: 1 / -1;
  color: white;
  background: #2563eb;
}
.primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.danger-button {
  color: #fca5a5;
  border-color: #7f1d1d;
  background: transparent;
}
.operation-message {
  padding: 10px 12px;
  border: 1px solid #166534;
  border-radius: 6px;
  color: #86efac;
  background: rgb(20 83 45 / 18%);
  font-size: 13px;
}
.operation-message.error {
  border-color: #991b1b;
  color: #fca5a5;
  background: rgb(127 29 29 / 18%);
}
.chain-list-section,
.validation-section,
.chain-note {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.section-heading h3,
.chain-note h3 {
  font-size: 14px;
}
.empty-state {
  padding: 18px;
  color: var(--text-secondary, #9ca3af);
  border: 1px dashed var(--border-color, #4b5563);
  border-radius: 8px;
  text-align: center;
  font-size: 13px;
}
.chain-list,
.validation-list,
.chain-note ul {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.chain-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 12px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 8px;
}
.chain-item-content {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}
.node-name {
  overflow-wrap: anywhere;
  font-size: 13px;
  font-weight: 600;
}
.chain-item-arrow {
  color: var(--text-secondary, #9ca3af);
}
.validation-status {
  color: #86efac;
  font-size: 12px;
}
.validation-status.invalid {
  color: #fca5a5;
}
.validation-ok {
  margin: 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 12px;
  line-height: 1.6;
}
.validation-list li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-left: 3px solid #dc2626;
  border-radius: 4px;
  background: rgb(127 29 29 / 12%);
  font-size: 12px;
  line-height: 1.5;
}
.validation-list strong {
  color: #fca5a5;
}
.chain-note {
  padding: 14px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 8px;
}
.chain-note ul {
  padding-left: 18px;
  list-style: disc;
  color: var(--text-secondary, #9ca3af);
  font-size: 12px;
  line-height: 1.7;
}
@media (max-width: 700px) {
  .chain-form {
    grid-template-columns: 1fr;
  }
  .chain-arrow {
    padding: 0;
    transform: rotate(90deg);
  }
  .primary-button {
    grid-column: auto;
  }
  .chain-item {
    align-items: flex-start;
  }
}
</style>
