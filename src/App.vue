<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useConfigStore } from './stores/config.store'
import ModuleSidebar from './components/ModuleSidebar.vue'
import YamlPreview from './components/YamlPreview.vue'
import ConfigCrudPanel from './modules/config-crud/ConfigCrudPanel.vue'
import ProxyEditor from './modules/proxies/ProxyEditor.vue'
import SubscriptionManager from './modules/subscriptions/SubscriptionManager.vue'
import ChainManager from './modules/chain/ChainManager.vue'
import DnsManager from './modules/dns/DnsManager.vue'
import WebRtcManager from './modules/webrtc/WebRtcManager.vue'
import ListenerManager from './modules/listeners/ListenerManager.vue'
import RulesManager from './modules/rules/RulesManager.vue'
import GroupsManager from './modules/groups/GroupsManager.vue'
import UserMenu from './components/UserMenu.vue'
const store = useConfigStore()
const activeModule = ref('proxies')
const jsonInput = ref<HTMLInputElement | null>(null)
const jsonError = ref('')
const moduleTitle = computed(() => {
  const titles: Record<string, string> = {
    proxies: '节点与现有配置',
    subscriptions: '节点订阅',
    chain: '链式代理',
    dns: 'DNS 设置',
    webrtc: 'WebRTC 防泄漏',
    listeners: '本地监听',
    rules: '分流规则',
    groups: '代理组',
  }
  return titles[activeModule.value] ?? '配置管理'
})
onMounted(() => {
  void store.initialize()
})
function downloadFile(
  filename: string,
  content: string,
  type: string,
): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
function exportJson(): void {
  try {
    downloadFile(
      'openclash-config.json',
      store.exportJson(),
      'application/json;charset=utf-8',
    )
    jsonError.value = ''
  } catch (error) {
    jsonError.value = error instanceof Error
      ? error.message
      : 'JSON 导出失败'
  }
}
function exportYaml(): void {
  try {
    downloadFile(
      'config.yaml',
      store.exportYaml(),
      'text/yaml;charset=utf-8',
    )
    jsonError.value = ''
  } catch (error) {
    jsonError.value = error instanceof Error
      ? error.message
      : 'YAML 导出失败'
  }
}
function openJsonImport(): void {
  jsonInput.value?.click()
}
async function importJson(event: Event): Promise<void> {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) {
    return
  }
  try {
    store.importJson(await file.text())
    jsonError.value = ''
  } catch (error) {
    jsonError.value = error instanceof Error
      ? error.message
      : 'JSON 导入失败'
  } finally {
    target.value = ''
  }
}
</script>
<template>
  <div class="app-shell">
    <ModuleSidebar
      :active-module="activeModule"
      @select="activeModule = $event"
    />
    <main class="main-area">
      <header class="topbar">
        <div>
          <h1>{{ moduleTitle }}</h1>
          <p v-if="store.state">
模板:{{ store.state.templateName }}
            · 节点 {{ store.proxyCount }}
            · 代理组 {{ store.groupCount }}
          </p>
        </div>
        <div class="topbar-actions">
          <button type="button" @click="openJsonImport">
导入 JSON
          </button>
          <button type="button" @click="exportJson">
导出 JSON
          </button>
          <button type="button" @click="exportYaml">
导出 YAML
          </button>
          <UserMenu />
          <input
            ref="jsonInput"
            type="file"
            accept=".json,application/json"
            hidden
            @change="importJson"
          />
        </div>
      </header>
      <div v-if="!store.isInitialized" class="initialization-state">
        <p v-if="store.initializationError">
模板加载失败:{{ store.initializationError }}
        </p>
        <p v-else>
正在加载模板......
        </p>
      </div>
      <div v-else class="workspace">
        <section class="editor-area">
          <div
            v-if="activeModule === 'proxies'"
            class="module-content"
          >
            <ConfigCrudPanel />
            <details class="manual-proxy-editor">
              <summary>手动添加节点表单</summary>
              <ProxyEditor />
            </details>
          </div>
          <SubscriptionManager
            v-else-if="activeModule === 'subscriptions'"
          />
          <ChainManager v-else-if="activeModule === 'chain'" />
          <DnsManager v-else-if="activeModule === 'dns'" />
          <WebRtcManager v-else-if="activeModule === 'webrtc'" />
          <ListenerManager v-else-if="activeModule === 'listeners'" />
          <RulesManager v-else-if="activeModule === 'rules'" />
          <GroupsManager v-else-if="activeModule === 'groups'" />
          <div
            v-else
            class="module-placeholder"
          >
            <h2>{{ moduleTitle }}</h2>
            <p>该模块将在后续模块批次中接入统一配置状态。</p>
          </div>
          <section class="validation-panel">
            <h3>配置校验</h3>
            <p
              v-if="store.generatedError"
              class="validation-error"
            >
              {{ store.generatedError }}
            </p>
            <template v-else>
              <p
                v-for="item in store.validation.errors"
                :key="`${item.code}:${item.message}`"
                class="validation-error"
              >
                {{ item.message }}
              </p>
              <p
                v-for="item in store.validation.warnings"
                :key="`${item.code}:${item.message}`"
                class="validation-warning"
              >
                {{ item.message }}
              </p>
              <p
                v-if="                  store.validation.valid &&                  store.validation.warnings.length === 0                "
                class="validation-success"
              >
              </p>
            </template>
          </section>
          <p
            v-if="jsonError"
            class="validation-error"
          >
            {{ jsonError }}
          </p>
        </section>
        <aside class="preview-area">
          <YamlPreview />
        </aside>
      </div>
    </main>
  </div>
</template>
<style scoped>
.app-shell {
  display: flex;
  min-width: 1100px;
  min-height: 100vh;
  color: #e5e7eb;
  background: #10141d;
}
.main-area {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px;
  border-bottom: 1px solid #303846;
}
.topbar h1 {
  margin: 0;
  font-size: 20px;
}
.topbar p {
  margin: 6px 0 0;
  color: #9ca3af;
  font-size: 12px;
}
.topbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.topbar-actions button {
  padding: 8px 11px;
  border: 1px solid #3b4252;
  border-radius: 6px;
  color: #e5e7eb;
  background: #252b38;
  cursor: pointer;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(320px, 0.8fr);
  flex: 1;
  min-height: 0;
}
.editor-area {
  min-width: 0;
  padding: 20px;
  overflow: auto;
}
.preview-area {
  min-width: 0;
  border-left: 1px solid #303846;
  overflow: auto;
}
.validation-panel {
  margin-top: 20px;
  padding: 14px;
  border: 1px solid #303846;
  border-radius: 8px;
  background: #171c26;
}
.validation-panel h3 {
  margin: 0 0 10px;
  font-size: 14px;
}
.validation-error {
  color: #fca5a5;
}
.validation-warning {
  color: #fcd34d;
}
.validation-success {
  color: #86efac;
}
.validation-error,
.validation-warning,
.validation-success {
  font-size: 13px;
}
.module-placeholder,
.initialization-state {
  padding: 30px;
  color: #9ca3af;
}
.manual-proxy-editor {
  margin-top: 18px;
  padding: 12px;
  border: 1px solid #303846;
  border-radius: 8px;
}
.manual-proxy-editor summary {
  cursor: pointer;
}
@media (max-width: 1000px) {
  .workspace {
    grid-template-columns: 1fr;
  }
  .preview-area {
    min-height: 420px;
    border-top: 1px solid #303846;
    border-left: 0;
  }
}
@media (max-width: 680px) {
  .topbar {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
