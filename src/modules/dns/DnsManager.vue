<script setup lang="ts">
import {
  computed,
  reactive,
  ref,
  watch,
} from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  applyDnsEditorValues,
  applyDnsPreset,
  createDnsEditorValues,
  DNS_PRESETS,
  DnsConfigError,
} from './dns-service'
import type {
  DnsArrayField,
  DnsEditorValues,
  DnsPresetId,
} from './dns-types'
const configStore = useConfigStore()
const dnsConfig = computed(() => {
  return configStore.state?.dns.value ?? null
})
const editor = reactive<DnsEditorValues>({
  enhancedMode: 'fake-ip',
  arrays: {
    'default-nameserver': '',
    'proxy-server-nameserver': '',
    nameserver: '',
    fallback: '',
    'direct-nameserver': '',
    'fake-ip-filter': '',
  },
  nameserverPolicyText: '',
})
const selectedPreset = ref<DnsPresetId>('template')
const message = ref('')
const messageIsError = ref(false)
const arrayEditors: Array<{
  field: DnsArrayField
  title: string
  description: string
}> = [
  {
    field: 'default-nameserver',
    title: 'default-nameserver',
    description: '用于解析 DNS 上游服务器域名的引导 DNS。',
  },
  {
    field: 'proxy-server-nameserver',
    title: 'proxy-server-nameserver',
    description: '用于解析代理节点服务器域名的 DNS。',
  },
  {
    field: 'nameserver',
    title: 'nameserver',
    description: '默认 DNS 上游。',
  },
  {
    field: 'fallback',
    title: 'fallback',
    description: '备用 DNS 上游。留空表示不配置该数组内容。',
  },
  {
    field: 'direct-nameserver',
    title: 'direct-nameserver',
    description: '直连 DNS 上游。',
  },
  {
    field: 'fake-ip-filter',
    title: 'fake-ip-filter',
    description: '不使用 Fake-IP 的域名匹配列表。',
  },
]
function copyEditorValues(values: DnsEditorValues) {
  editor.enhancedMode = values.enhancedMode
  for (const item of arrayEditors) {
    editor.arrays[item.field] = values.arrays[item.field]
  }
  editor.nameserverPolicyText = values.nameserverPolicyText
}
watch(
  dnsConfig,
  (dns) => {
    if (!dns) {
      return
    }
    copyEditorValues(createDnsEditorValues(dns))
  },
  {
    immediate: true,
    deep: true,
  },
)
function showMessage(
  text: string,
  isError = false,
) {
  message.value = text
  messageIsError.value = isError
}
function applyCurrentDns() {
  if (!dnsConfig.value) {
    showMessage('DNS 配置尚未初始化。', true)
    return
  }
  try {
    const updated = applyDnsEditorValues(
      dnsConfig.value,
      editor,
    )
    configStore.updateDns(updated)
    showMessage('DNS 配置已更新。')
  } catch (error) {
    const errorMessage = error instanceof DnsConfigError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'DNS 配置更新失败。'
    showMessage(errorMessage, true)
  }
}
function applySelectedPreset() {
  if (!dnsConfig.value) {
    showMessage('DNS 配置尚未初始化。', true)
    return
  }
  try {
    const updated = applyDnsPreset(
      dnsConfig.value,
      selectedPreset.value,
    )
    configStore.updateDns(updated)
    showMessage(
      `已应用「${DNS_PRESETS.find(
        (item) => item.id === selectedPreset.value,
      )?.name ?? selectedPreset.value}」预设。`,
    )
  } catch (error) {
    const errorMessage = error instanceof Error
      ? error.message
      : 'DNS 预设应用失败。'
    showMessage(errorMessage, true)
  }
}
function resetEditorFromStore() {
  if (!dnsConfig.value) {
    return
  }
  copyEditorValues(
    createDnsEditorValues(dnsConfig.value),
  )
  showMessage('编辑内容已重新载入当前 DNS 配置。')
}
</script>
<template>
  <section class="dns-manager">
    <header class="dns-header">
      <div>
        <h2>DNS 配置</h2>
        <p>
        </p>
      </div>
      <span class="dns-status">
        {{ dnsConfig ? '已加载 DNS 配置' : '等待配置初始化' }}
      </span>
    </header>
    <section class="dns-panel">
      <div class="panel-heading">
        <div>
          <h3>增强模式</h3>
          <p>选择 DNS 地址处理模式。</p>
        </div>
      </div>
      <div class="mode-options">
        <label
          class="mode-option"
          :class="{ selected: editor.enhancedMode === 'fake-ip' }"
        >
          <input
            v-model="editor.enhancedMode"
            type="radio"
            value="fake-ip"
          >
          <span class="mode-option-content">
            <strong>Fake-IP</strong>
            <small>
            </small>
          </span>
        </label>
        <label
          class="mode-option"
          :class="{ selected: editor.enhancedMode === 'redir-host' }"
        >
          <input
            v-model="editor.enhancedMode"
            type="radio"
            value="redir-host"
          >
          <span class="mode-option-content">
            <strong>Redir-Host</strong>
            <small>
              DNS 响应返回解析得到的真实 IP。
            </small>
          </span>
        </label>
      </div>
    </section>
    <section class="dns-panel">
      <div class="panel-heading">
        <div>
          <h3>推荐预设</h3>
          <p>
          </p>
        </div>
      </div>
      <div class="preset-controls">
        <select
          v-model="selectedPreset"
          aria-label="选择 DNS 预设"
        >
          <option
            v-for="preset in DNS_PRESETS"
            :key="preset.id"
            :value="preset.id"
          >
            {{ preset.name }}
          </option>
        </select>
        <button
          type="button"
          class="secondary-button"
          @click="applySelectedPreset"
        >
应用预设
        </button>
      </div>
      <p class="preset-description">
        {{
          DNS_PRESETS.find(
            (item) => item.id === selectedPreset,
          )?.description
        }}
      </p>
    </section>
    <section class="dns-panel">
      <div class="panel-heading">
        <div>
          <h3>DNS 上游数组</h3>
          <p>
          </p>
        </div>
      </div>
      <div class="array-grid">
        <div
          v-for="item in arrayEditors"
          :key="item.field"
          class="array-editor"
        >
          <label :for="`dns-${item.field}`">
            {{ item.title }}
          </label>
          <p>{{ item.description }}</p>
          <textarea
            :id="`dns-${item.field}`"
            v-model="editor.arrays[item.field]"
            rows="5"
            spellcheck="false"
            :placeholder="`${item.title},每行一个值`"
          />
        </div>
      </div>
    </section>
    <section class="dns-panel">
      <div class="panel-heading">
        <div>
          <h3>nameserver-policy</h3>
          <p>
          </p>
        </div>
      </div>
      <textarea
        v-model="editor.nameserverPolicyText"
        class="policy-editor"
        rows="10"
        spellcheck="false"
        placeholder="例如:'rule-set:cn-domain,private-domain':  - https://223.5.5.5/dns-query  - https://doh.pub/dns-query"
      />
      <p class="field-help">
      </p>
    </section>
    <div
      v-if="message"
      class="dns-message"
      :class="{ error: messageIsError }"
      role="status"
    >
      {{ message }}
    </div>
    <div class="dns-actions">
      <button
        type="button"
        class="secondary-button"
        :disabled="!dnsConfig"
        @click="resetEditorFromStore"
      >
重新载入
      </button>
      <button
        type="button"
        class="primary-button"
        :disabled="!dnsConfig"
        @click="applyCurrentDns"
      >
应用 DNS 修改
      </button>
    </div>
    <section class="dns-note">
      <h3>配置说明</h3>
      <ul>
        <li>
          DNS 修改直接写入基础配置状态的 dns 数据。
        </li>
        <li>
        </li>
        <li>
          nameserver-policy 按 YAML 映射解析,不支持任意 YAML 根类型。
        </li>
        <li>
        </li>
        <li>
        </li>
      </ul>
    </section>
  </section>
</template>
<style scoped>
.dns-manager {
  display: flex;
  flex-direction: column;
  gap: 18px;
  color: var(--text-primary, #e5e7eb);
}
.dns-header,
.panel-heading,
.dns-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.dns-header h2,
.panel-heading h3,
.dns-note h3 {
  margin: 0;
}
.dns-header p,
.panel-heading p {
  margin: 6px 0 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 12px;
  line-height: 1.6;
}
.dns-status {
  color: var(--text-secondary, #9ca3af);
  font-size: 12px;
  white-space: nowrap;
}
.dns-panel,
.dns-note {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 9px;
  background: var(--panel-background, #111827);
}
.panel-heading h3,
.dns-note h3 {
  font-size: 14px;
}
.mode-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.mode-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 13px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 7px;
  cursor: pointer;
}
.mode-option.selected {
  border-color: #2563eb;
  background: rgb(37 99 235 / 10%);
}
.mode-option input {
  margin-top: 3px;
}
.mode-option-content {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.mode-option-content strong {
  font-size: 13px;
}
.mode-option-content small {
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.5;
}
.preset-controls {
  display: flex;
  gap: 10px;
}
.preset-controls select {
  flex: 1;
  min-width: 0;
  min-height: 36px;
  padding: 7px 10px;
  color: inherit;
  border: 1px solid var(--border-color, #4b5563);
  border-radius: 6px;
  background: var(--input-background, #1f2937);
}
.preset-description,
.field-help {
  margin: 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.6;
}
.array-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.array-editor {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}
.array-editor label {
  font-size: 12px;
  font-weight: 650;
}
.array-editor p {
  min-height: 32px;
  margin: 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.5;
}
.array-editor textarea,
.policy-editor {
  width: 100%;
  box-sizing: border-box;
  padding: 10px;
  color: var(--text-primary, #e5e7eb);
  border: 1px solid var(--border-color, #4b5563);
  border-radius: 6px;
  outline: none;
  background: var(--input-background, #1f2937);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.6;
  resize: vertical;
}
.array-editor textarea:focus,
.policy-editor:focus {
  border-color: #3b82f6;
}
.policy-editor {
  min-height: 180px;
}
.primary-button,
.secondary-button {
  min-height: 36px;
  padding: 7px 13px;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}
.primary-button {
  color: white;
  background: #2563eb;
}
.secondary-button {
  color: var(--text-primary, #e5e7eb);
  border-color: var(--border-color, #4b5563);
  background: var(--input-background, #1f2937);
}
.primary-button:disabled,
.secondary-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.dns-message {
  padding: 10px 12px;
  border: 1px solid #166534;
  border-radius: 6px;
  color: #86efac;
  background: rgb(20 83 45 / 18%);
  font-size: 12px;
}
.dns-message.error {
  border-color: #991b1b;
  color: #fca5a5;
  background: rgb(127 29 29 / 18%);
}
.dns-actions {
  justify-content: flex-end;
}
.dns-note ul {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0;
  padding-left: 18px;
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.7;
}
@media (max-width: 700px) {
  .array-grid,
  .mode-options {
    grid-template-columns: 1fr;
  }
  .dns-header {
    align-items: flex-start;
    flex-direction: column;
  }
  .preset-controls {
    flex-direction: column;
  }
  .dns-actions {
    flex-direction: column-reverse;
  }
  .dns-actions button {
    width: 100%;
  }
}
</style>
