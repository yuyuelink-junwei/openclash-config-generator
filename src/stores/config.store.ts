import { computed, ref, toRaw, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  createNewEntry,
  extractSequenceEntries,
  getSectionValue,
  parseConfigDocument,
} from '../core/config-document'
import { generateConfig } from '../core/config-generator'
import {
  findProxyReferences,
  validateConfigState,
} from '../core/config-validator'
import type {
  ConfigImportExport,
  ConfigSection,
  ConfigState,
  DnsConfig,
  EditableEntry,
  ListenerConfig,
  ProxyGroup,
  RawProxyNode,
  ValidationResult,
} from '../core/schema'
const STORAGE_KEY = 'openclash-config-generator-v2'
const TEMPLATE_URL = `${import.meta.env.BASE_URL}templates/yuyuelink.yaml`
const DEFAULT_MODULES: ConfigState['modules'] = {
  proxies: { enabled: true },
  subscriptions: { enabled: false },
  chain: { enabled: false },
  dns: { enabled: false },
  webrtc: { enabled: false },
  listeners: { enabled: false },
  rules: { enabled: false },
  groups: { enabled: false },
}
function deepToRaw<T>(value: T): T {
  const raw = toRaw(value)
  if (Array.isArray(raw)) {
    return raw.map((item) => deepToRaw(item)) as T
  }
  if (raw !== null && typeof raw === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(
      raw as Record<string, unknown>,
    )) {
      out[key] = deepToRaw(item)
    }
    return out as T
  }
  return raw
}
function clone<T>(value: T): T {
  return structuredClone(deepToRaw(value))
}
function asRecord(value: unknown): Record<string, unknown> {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>
  }
  return {}
}
function createStateFromTemplate(
  source: string,
  templateName: string,
): ConfigState {
  const document = parseConfigDocument(source)
  const parsed = document.parsed
  const knownSections = new Set([
    'proxies',
    'proxy-groups',
    'rules',
    'dns',
    'listeners',
    'proxy-providers',
    'rule-providers',
  ])
  const general: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (!knownSections.has(key)) {
      general[key] = clone(value)
    }
  }
  const proxies = extractSequenceEntries<RawProxyNode>(
    'proxies',
    document.sections.proxies,
    parsed.proxies,
  )
  const groups = extractSequenceEntries<ProxyGroup>(
    'proxy-groups',
    document.sections['proxy-groups'],
    parsed['proxy-groups'],
  )
  const rules = extractSequenceEntries<string>(
    'rules',
    document.sections.rules,
    parsed.rules,
  )
  const listeners = extractSequenceEntries<ListenerConfig>(
    'listeners',
    document.sections.listeners,
    parsed.listeners,
  )
  const dnsValue = getSectionValue<DnsConfig>(
    parsed,
    'dns',
    {},
  )
  return {
    version: 2,
    templateName,
    templateSource: source,
    templateParsed: clone(parsed),
    modules: clone(DEFAULT_MODULES),
    entries: {
      proxies,
      'proxy-groups': groups,
      rules,
      listeners,
    },
    dns: {
      id: 'dns:root',
      value: dnsValue,
      originalValue: clone(dnsValue),
      raw: document.sections.dns?.raw ?? '',
      originalIndex: 0,
      isNew: false,
    },
    'proxy-providers': clone(
      asRecord(parsed['proxy-providers']),
    ) as Record<string, Record<string, unknown>>,
    'rule-providers': clone(
      asRecord(parsed['rule-providers']),
    ) as Record<string, Record<string, unknown>>,
    general,
  }
}
function createImportedState(
  imported: ConfigImportExport,
): ConfigState {
  if (
    imported.format !== 'openclash-config-generator' ||
    imported.version !== 2
  ) {
    throw new Error('不支持的 JSON 配置格式或版本')
  }
  const state = clone(imported.state)
  if (!state.templateSource) {
    throw new Error('导入配置缺少 templateSource')
  }
  parseConfigDocument(state.templateSource)
  return state
}
export const useConfigStore = defineStore('config', () => {
  const state = ref<ConfigState | null>(null)
  const dirtySections = ref<string[]>([])
  const isInitialized = ref(false)
  const initializationError = ref('')
  const dirtySet = computed(
    () => new Set(dirtySections.value),
  )
  const generatedYaml = computed(() => {
    if (!state.value) {
      return ''
    }
    try {
      return generateConfig(
        state.value,
        dirtySet.value,
      ).yaml
    } catch {
      return ''
    }
  })
  const generatedError = computed(() => {
    if (!state.value) {
      return '配置尚未初始化'
    }
    try {
      generateConfig(state.value, dirtySet.value)
      return ''
    } catch (error) {
      return error instanceof Error
        ? error.message
        : '生成 YAML 失败'
    }
  })
  const validation = computed<ValidationResult>(() => {
    if (!state.value) {
      return {
        valid: false,
        errors: [{
          level: 'error',
          code: 'NOT_INITIALIZED',
          message: '配置尚未初始化',
        }],
        warnings: [],
      }
    }
    return validateConfigState(
      state.value,
      generatedYaml.value || undefined,
    )
  })
  const proxyCount = computed(
    () => state.value?.entries.proxies.length ?? 0,
  )
  const groupCount = computed(
    () => state.value?.entries['proxy-groups'].length ?? 0,
  )
  function markDirty(section: string): void {
    if (!dirtySections.value.includes(section)) {
      dirtySections.value.push(section)
    }
  }
  function markAllDirty(): void {
    dirtySections.value = [
      'proxies',
      'proxy-groups',
      'rules',
      'listeners',
      'dns',
      'proxy-providers',
      'rule-providers',
      'general',
    ]
  }
  function saveLocal(): void {
    if (!state.value || typeof localStorage === 'undefined') {
      return
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        format: 'openclash-config-generator',
        version: 2,
        savedAt: new Date().toISOString(),
        state: state.value,
        dirtySections: dirtySections.value,
      }),
    )
  }
  function restoreLocal(): boolean {
    if (typeof localStorage === 'undefined') {
      return false
    }
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return false
    }
    try {
      const parsed = JSON.parse(raw) as {
        state?: ConfigState
        dirtySections?: string[]
      }
      if (!parsed.state || parsed.state.version !== 2) {
        return false
      }
      parseConfigDocument(parsed.state.templateSource)
      state.value = parsed.state
      dirtySections.value = parsed.dirtySections ?? []
      return true
    } catch {
      return false
    }
  }
  async function initialize(): Promise<void> {
    initializationError.value = ''
    if (restoreLocal()) {
      isInitialized.value = true
      return
    }
    try {
      const response = await fetch(TEMPLATE_URL)
      if (!response.ok) {
        throw new Error(
          `模板加载失败:HTTP ${response.status}`,
        )
      }
      const source = await response.text()
      state.value = createStateFromTemplate(
        source,
        'yuyuelink.yaml',
      )
      dirtySections.value = []
      isInitialized.value = true
      saveLocal()
    } catch (error) {
      initializationError.value = error instanceof Error
        ? error.message
        : '初始化失败'
      isInitialized.value = false
    }
  }
  function initializeFromSource(
    source: string,
    templateName = 'imported-template.yaml',
  ): void {
    state.value = createStateFromTemplate(
      source,
      templateName,
    )
    dirtySections.value = []
    isInitialized.value = true
    saveLocal()
  }
  function getEntries(
    section: ConfigSection,
  ): EditableEntry[] {
    if (!state.value) {
      return []
    }
    return state.value.entries[section] as EditableEntry[]
  }
  function addEntry(
    section: ConfigSection,
    value: unknown,
  ): EditableEntry {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    const entry = createNewEntry(section, value)
    ;(state.value.entries[section] as EditableEntry[])
      .push(entry)
    markDirty(section)
    saveLocal()
    return entry
  }
  function addProxy(
    value: RawProxyNode,
  ): EditableEntry<RawProxyNode> {
    return addEntry(
      'proxies',
      value,
    ) as EditableEntry<RawProxyNode>
  }
  function updateEntry(
    section: ConfigSection,
    id: string,
    value: unknown,
  ): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    const entries = state.value.entries[section] as EditableEntry[]
    const index = entries.findIndex((entry) => entry.id === id)
    if (index === -1) {
      throw new Error(`找不到条目:${id}`)
    }
    entries[index].value = clone(value)
    markDirty(section)
    saveLocal()
  }
  function deleteEntry(
    section: ConfigSection,
    id: string,
    allowReferenced = false,
  ): {
    deleted: boolean
    references: ReturnType<typeof findProxyReferences>
  } {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    const entries = state.value.entries[section] as EditableEntry[]
    const index = entries.findIndex((entry) => entry.id === id)
    if (index === -1) {
      throw new Error(`找不到条目:${id}`)
    }
    const entry = entries[index]
    let references: ReturnType<typeof findProxyReferences> = []
    if (section === 'proxies') {
      const name = String(
        (entry.value as Record<string, unknown>).name ?? '',
      )
      references = findProxyReferences(state.value, name)
      if (references.length > 0 && !allowReferenced) {
        return {
          deleted: false,
          references,
        }
      }
    }
    entries.splice(index, 1)
    markDirty(section)
    saveLocal()
    return {
      deleted: true,
      references,
    }
  }
  function removeProxy(id: string): boolean {
    return deleteEntry('proxies', id).deleted
  }
  function moveEntry(
    section: ConfigSection,
    id: string,
    newIndex: number,
  ): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    const entries = state.value.entries[section] as EditableEntry[]
    const oldIndex = entries.findIndex((entry) => entry.id === id)
    if (oldIndex === -1) {
      throw new Error(`找不到条目:${id}`)
    }
    const boundedIndex = Math.max(
      0,
      Math.min(newIndex, entries.length - 1),
    )
    const [entry] = entries.splice(oldIndex, 1)
    entries.splice(boundedIndex, 0, entry)
    markDirty(section)
    saveLocal()
  }
  function updateDns(value: DnsConfig): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    state.value.dns.value = clone(value)
    markDirty('dns')
    saveLocal()
  }
  function updateProvider(
    section: 'proxy-providers' | 'rule-providers',
    value: Record<string, Record<string, unknown>>,
  ): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    state.value[section] = clone(value)
    markDirty(section)
    saveLocal()
  }
  function updateGeneral(
    value: Record<string, unknown>,
  ): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    state.value.general = clone(value)
    markDirty('general')
    saveLocal()
  }
  function setModuleEnabled(
    module: keyof ConfigState['modules'],
    enabled: boolean,
  ): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    state.value.modules[module].enabled = enabled
    saveLocal()
  }
  function getProxyReferences(
    proxyName: string,
  ): ReturnType<typeof findProxyReferences> {
    if (!state.value) {
      return []
    }
    return findProxyReferences(state.value, proxyName)
  }
  function checkProxyRename(
    id: string,
    newName: string,
  ): {
    oldName: string
    newName: string
    references: ReturnType<typeof findProxyReferences>
  } {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    const entry = state.value.entries.proxies.find(
      (item) => item.id === id,
    )
    if (!entry) {
      throw new Error(`找不到节点:${id}`)
    }
    const oldName = String(
      (entry.value as Record<string, unknown>).name ?? '',
    )
    return {
      oldName,
      newName,
      references: findProxyReferences(state.value, oldName),
    }
  }
  function exportJson(): string {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    const payload: ConfigImportExport = {
      format: 'openclash-config-generator',
      version: 2,
      exportedAt: new Date().toISOString(),
      state: clone(state.value),
    }
    return JSON.stringify(payload, null, 2)
  }
  function importJson(source: string): void {
    let parsed: ConfigImportExport
    try {
      parsed = JSON.parse(source) as ConfigImportExport
    } catch {
      throw new Error('JSON 文件格式错误')
    }
    state.value = createImportedState(parsed)
    markAllDirty()
    isInitialized.value = true
    saveLocal()
  }
  function exportYaml(): string {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    if (generatedError.value) {
      throw new Error(generatedError.value)
    }
    if (!validation.value.valid) {
      throw new Error(
        validation.value.errors
          .map((item) => item.message)
          .join('\n'),
      )
    }
    return generatedYaml.value
  }
  function resetToTemplate(): void {
    if (!state.value) {
      throw new Error('配置尚未初始化')
    }
    state.value = createStateFromTemplate(
      state.value.templateSource,
      state.value.templateName,
    )
    dirtySections.value = []
    saveLocal()
  }
  watch(
    state,
    () => {
      if (isInitialized.value) {
        saveLocal()
      }
    },
    { deep: true },
  )
  return {
    state,
    dirtySections,
    isInitialized,
    initializationError,
    generatedYaml,
    generatedError,
    validation,
    proxyCount,
    groupCount,
    initialize,
    initializeFromSource,
    getEntries,
    addEntry,
    addProxy,
    updateEntry,
    deleteEntry,
    removeProxy,
    moveEntry,
    updateDns,
    updateProvider,
    updateGeneral,
    setModuleEnabled,
    getProxyReferences,
    checkProxyRename,
    exportJson,
    importJson,
    exportYaml,
    resetToTemplate,
    saveLocal,
    restoreLocal,
  }
})
