<script setup lang="ts">
import { computed, ref } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  formatEntryValue,
  getEntryLabel,
  makeBlankValue,
  parseEntryValue,
} from './crud-utils'
import type {
  ConfigSection,
  EditableEntry,
} from '../../core/schema'
const store = useConfigStore()
const sections: Array<{
  key: ConfigSection
  label: string
}> = [
  { key: 'proxies', label: '节点' },
  { key: 'proxy-groups', label: '代理组' },
  { key: 'rules', label: '分流规则' },
  { key: 'listeners', label: '本地监听' },
]
const activeSection = ref<ConfigSection>('proxies')
const selectedId = ref('')
const editorText = ref('')
const errorMessage = ref('')
const successMessage = ref('')
const pendingDeleteId = ref('')
const referenceMessages = ref<string[]>([])
const entries = computed(
  () => store.getEntries(activeSection.value),
)
const selectedEntry = computed(() =>
  entries.value.find((entry) => entry.id === selectedId.value),
)
function selectEntry(entry: EditableEntry): void {
  selectedId.value = entry.id
  editorText.value = formatEntryValue(entry.value)
  errorMessage.value = ''
  successMessage.value = ''
  referenceMessages.value = []
}
function changeSection(section: ConfigSection): void {
  activeSection.value = section
  selectedId.value = ''
  editorText.value = ''
  errorMessage.value = ''
  successMessage.value = ''
  referenceMessages.value = []
}
function addNewEntry(): void {
  try {
    const value = makeBlankValue(activeSection.value)
    const entry = store.addEntry(activeSection.value, value)
    selectEntry(entry)
    successMessage.value = '已新增条目'
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '新增失败'
  }
}
function saveEntry(): void {
  if (!selectedEntry.value) {
    errorMessage.value = '请先选择条目'
    return
  }
  try {
    const parsed = parseEntryValue<unknown>(editorText.value)
    if (
      activeSection.value === 'rules' &&
      typeof parsed !== 'string'
    ) {
      throw new Error('规则条目必须是字符串')
    }
    if (
      activeSection.value !== 'rules' &&
      (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      throw new Error('该配置条目必须是 JSON 对象')
    }
    if (activeSection.value === 'proxies') {
      const oldValue = selectedEntry.value.value as Record<string, unknown>
      const newValue = parsed as Record<string, unknown>
      if (
        oldValue.name !== newValue.name &&
        typeof oldValue.name === 'string'
      ) {
        const check = store.checkProxyRename(
          selectedEntry.value.id,
          String(newValue.name ?? ''),
        )
        if (check.references.length > 0) {
          referenceMessages.value = check.references.map(
            (item) => item.description,
          )
        }
      }
    }
    store.updateEntry(
      activeSection.value,
      selectedEntry.value.id,
      parsed,
    )
    successMessage.value = '修改已保存并同步到 YAML 预览'
    errorMessage.value = ''
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '保存失败'
  }
}
function requestDelete(entry: EditableEntry): void {
  pendingDeleteId.value = entry.id
  referenceMessages.value = []
  errorMessage.value = ''
}
function confirmDelete(): void {
  if (!pendingDeleteId.value) {
    return
  }
  const result = store.deleteEntry(
    activeSection.value,
    pendingDeleteId.value,
    false,
  )
  if (!result.deleted && result.references.length > 0) {
    referenceMessages.value = result.references.map(
      (item) => item.description,
    )
    errorMessage.value =
      '该节点仍被其他配置引用。请先修改引用,或确认后强制删除。'
    return
  }
  if (selectedId.value === pendingDeleteId.value) {
    selectedId.value = ''
    editorText.value = ''
  }
  pendingDeleteId.value = ''
  successMessage.value = '条目已删除'
}
function forceDelete(): void {
  if (!pendingDeleteId.value) {
    return
  }
  const result = store.deleteEntry(
    activeSection.value,
    pendingDeleteId.value,
    true,
  )
  if (result.deleted) {
    if (selectedId.value === pendingDeleteId.value) {
      selectedId.value = ''
      editorText.value = ''
    }
    pendingDeleteId.value = ''
    errorMessage.value = ''
    successMessage.value = '条目已强制删除。请处理校验提示中的失效引用。'
  }
}
</script>
<template>
  <section class="crud-panel">
    <header class="crud-header">
      <div>
        <h2>现有配置管理</h2>
        <p>编辑模板中已有的配置条目,改动会同步到 YAML 预览。</p>
      </div>
      <button
        type="button"
        class="primary-button"
        @click="addNewEntry"
      >
新增条目
      </button>
    </header>
    <nav class="crud-tabs">
      <button
        v-for="section in sections"
        :key="section.key"
        type="button"
        :class="{ active: activeSection === section.key }"
        @click="changeSection(section.key)"
      >
        {{ section.label }}
        <span>{{ store.getEntries(section.key).length }}</span>
      </button>
    </nav>
    <div class="crud-layout">
      <aside class="crud-list">
        <button
          v-for="entry in entries"
          :key="entry.id"
          type="button"
          class="crud-list-item"
          :class="{ selected: selectedId === entry.id }"
          @click="selectEntry(entry)"
        >
          <span>{{ getEntryLabel(entry) }}</span>
          <small>{{ entry.isNew ? '新增' : `原始序号 ${entry.originalIndex + 1}` 
}}</small>
        </button>
        <p v-if="entries.length === 0" class="empty-state">
当前区块没有条目
        </p>
      </aside>
      <div class="crud-editor">
        <template v-if="selectedEntry">
          <div class="editor-toolbar">
            <strong>{{ getEntryLabel(selectedEntry) }}</strong>
            <button
              type="button"
              class="danger-button"
              @click="requestDelete(selectedEntry)"
            >
删除
            </button>
          </div>
          <textarea
            v-model="editorText"
            spellcheck="false"
            aria-label="配置条目 JSON 编辑器"
          />
          <div class="editor-actions">
            <button
              type="button"
              class="primary-button"
              @click="saveEntry"
            >
保存修改
            </button>
          </div>
        </template>
        <p v-else class="empty-state">
从左侧选择一个条目,或点击“新增条目”
        </p>
      </div>
    </div>
    <div v-if="pendingDeleteId" class="delete-confirm">
      <p>确定删除当前条目吗?</p>
      <div class="editor-actions">
        <button
          type="button"
          class="danger-button"
          @click="confirmDelete"
        >
确认删除
        </button>
        <button
          type="button"
          class="secondary-button"
          @click="pendingDeleteId = ''"
        >
取消
        </button>
      </div>
    </div>
    <div v-if="referenceMessages.length" class="reference-list">
      <strong>发现以下引用:</strong>
      <ul>
        <li v-for="message in referenceMessages" :key="message">
          {{ message }}
        </li>
      </ul>
      <button
        v-if="pendingDeleteId"
        type="button"
        class="danger-button"
        @click="forceDelete"
      >
我已知晓,仍然删除
      </button>
    </div>
    <p v-if="errorMessage" class="message error">
      {{ errorMessage }}
    </p>
    <p v-if="successMessage" class="message success">
      {{ successMessage }}
    </p>
  </section>
</template>
<style scoped>
.crud-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.crud-header,
.editor-toolbar,
.editor-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.crud-header h2 {
  margin: 0 0 6px;
  font-size: 18px;
}
.crud-header p {
  margin: 0;
  color: #9ca3af;
  font-size: 13px;
}
.crud-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.crud-tabs button,
.primary-button,
.secondary-button,
.danger-button {
  border: 1px solid #3b4252;
  border-radius: 7px;
  padding: 8px 12px;
  color: #e5e7eb;
  background: #252b38;
  cursor: pointer;
}
.crud-tabs button.active,
.primary-button {
  border-color: #4778c7;
  background: #244b80;
}
.crud-tabs span {
  margin-left: 6px;
  color: #aab5c5;
}
.crud-layout {
  display: grid;
  grid-template-columns: minmax(180px, 0.8fr) minmax(0, 2fr);
  gap: 12px;
  min-height: 360px;
}
.crud-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 560px;
  overflow: auto;
  padding: 8px;
  border: 1px solid #343b49;
  border-radius: 8px;
  background: #171c26;
}
.crud-list-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  color: #e5e7eb;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.crud-list-item.selected {
  border-color: #4778c7;
  background: #202f45;
}
.crud-list-item small {
  color: #9ca3af;
}
.crud-editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 12px;
  border: 1px solid #343b49;
  border-radius: 8px;
  background: #171c26;
}
.crud-editor textarea {
  width: 100%;
  min-height: 300px;
  resize: vertical;
  padding: 12px;
  border: 1px solid #3b4252;
  border-radius: 7px;
  color: #dbeafe;
  background: #0f141d;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.danger-button {
  border-color: #8d3c46;
  background: #54242c;
}
.secondary-button {
  background: #303846;
}
.delete-confirm,
.reference-list {
  padding: 12px;
  border: 1px solid #6b4b38;
  border-radius: 8px;
  background: #2b211b;
}
.reference-list ul {
  margin: 8px 0;
  padding-left: 22px;
}
.empty-state {
  margin: auto;
  color: #9ca3af;
  text-align: center;
}
.message {
  margin: 0;
  font-size: 13px;
}
.message.error {
  color: #fca5a5;
}
.message.success {
  color: #86efac;
}
@media (max-width: 720px) {
  .crud-layout {
    grid-template-columns: 1fr;
  }
  .crud-list {
    max-height: 220px;
  }
}
</style>
