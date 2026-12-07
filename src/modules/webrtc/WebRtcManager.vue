<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  buildSnifferConfig,
  buildWebRtcRules,
  createWebRtcEditorState,
  parseDomainSuffixLines,
  parsePortLines,
  WebRtcConfigError,
} from './webrtc-service'
import type { WebRtcEditorState } from './webrtc-types'
const configStore = useConfigStore()
const editor = reactive<WebRtcEditorState>(
  createWebRtcEditorState(),
)
const message = ref('')
const messageIsError = ref(false)
const currentRules = computed(() => {
  return (
    configStore.state?.entries.rules.map(
      (entry) => entry.value,
    ) ?? []
  )
})
const currentSniffer = computed<Record<string, unknown>>(() => {
  const value = configStore.state?.general.sniffer
  if (
    typeof value === 'object'
    && value !== null
    && !Array.isArray(value)
  ) {
    return value as Record<string, unknown>
  }
  return {}
})
const currentRuleCount = computed(() => {
  return currentRules.value.length
})
const generatedRuleResult = computed(() => {
  try {
    const ports = parsePortLines(editor.portsText)
    const domains = parseDomainSuffixLines(
      editor.domainSuffixesText,
    )
    return buildWebRtcRules({
      domainRegex: editor.domainRegex,
      ports,
      domainSuffixes: domains,
    })
  } catch (error) {
    return {
      rules: [],
      errors: [
        error instanceof Error
          ? error.message
          : '规则配置格式错误。',
      ],
    }
  }
})
const duplicateRuleCount = computed(() => {
  return generatedRuleResult.value.rules.filter(
    (rule) => currentRules.value.includes(rule),
  ).length
})
const pendingRuleCount = computed(() => {
  return generatedRuleResult.value.rules.filter(
    (rule) => !currentRules.value.includes(rule),
  ).length
})
watch(
  currentSniffer,
  (sniffer) => {
    const next = createWebRtcEditorState(sniffer)
    Object.assign(editor, next)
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
function applyWebRtcConfig() {
  const state = configStore.state
  if (!state) {
    showMessage('配置尚未初始化。', true)
    return
  }
  try {
    const ruleResult = buildWebRtcRules({
      domainRegex: editor.domainRegex,
      ports: parsePortLines(editor.portsText),
      domainSuffixes: parseDomainSuffixLines(
        editor.domainSuffixesText,
      ),
    })
    if (ruleResult.errors.length > 0) {
      showMessage(ruleResult.errors.join('\n'), true)
      return
    }
    let addedCount = 0
    if (editor.rulesEnabled) {
      const existingSet = new Set(currentRules.value)
      const rulesToAdd = ruleResult.rules.filter(
        (rule) => !existingSet.has(rule),
      )
      addedCount = rulesToAdd.length
      for (const rule of rulesToAdd) {
        configStore.addEntry('rules', rule)
      }
    }
    const sniffer = buildSnifferConfig(
      editor,
      currentSniffer.value,
    )
    configStore.updateGeneral({
      ...state.general,
      sniffer,
    })
    showMessage(
      `WebRTC 配置已写入。新增 ${addedCount} 条规则;原有规则未删除或重排。`,
    )
  } catch (error) {
    const errorMessage = error instanceof WebRtcConfigError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'WebRTC 配置应用失败。'
    showMessage(errorMessage, true)
  }
}
function reloadFromConfig() {
  const next = createWebRtcEditorState(
    currentSniffer.value,
  )
  Object.assign(editor, next)
  showMessage('Sniffer 编辑项已从当前配置重新载入。')
}
</script>
<template>
  <section class="webrtc-manager">
    <header class="webrtc-header">
      <div>
        <h2>WebRTC 防泄漏缓解</h2>
        <p>
        </p>
      </div>
      <span class="rule-count">
当前规则 {{ currentRuleCount }} 条
      </span>
    </header>
    <section class="warning-panel" role="note">
      <strong>重要限制</strong>
      <p>
        Clash / mihomo 无法彻底阻止 WebRTC 泄漏。
        Sniffer 只能识别部分 HTTP、TLS、QUIC 流量中的域名,
      </p>
      <p>
        IPv6 和未经过 mihomo 的流量,都不由这些规则完全控制。
      </p>
    </section>
    <section class="webrtc-panel">
      <div class="panel-heading">
        <div>
          <h3>STUN / TURN 规则</h3>
          <p>
          </p>
        </div>
        <label class="switch-label">
          <input
            v-model="editor.rulesEnabled"
            type="checkbox"
          >
          <span>应用规则</span>
        </label>
      </div>
      <div class="field">
        <label for="webrtc-domain-regex">
          STUN / TURN 域名正则
        </label>
        <input
          id="webrtc-domain-regex"
          v-model="editor.domainRegex"
          type="text"
          spellcheck="false"
        >
        <p class="field-help">
        </p>
      </div>
      <div class="field">
        <label for="webrtc-ports">
          STUN / TURN 目标端口
        </label>
        <textarea
          id="webrtc-ports"
          v-model="editor.portsText"
          rows="4"
          spellcheck="false"
        />
        <p class="field-help">
        </p>
      </div>
      <div class="field">
        <label for="webrtc-domain-suffixes">
额外屏蔽域名后缀
        </label>
        <textarea
          id="webrtc-domain-suffixes"
          v-model="editor.domainSuffixesText"
          rows="4"
          spellcheck="false"
          placeholder="+.stun.example.comturn.example.net"
        />
        <p class="field-help">
        </p>
      </div>
      <div class="rule-preview">
        <div class="preview-heading">
          <strong>规则预览</strong>
          <span>
            {{ generatedRuleResult.rules.length }} 条生成规则
          </span>
        </div>
        <p v-if="generatedRuleResult.errors.length">
          {{ generatedRuleResult.errors.join(';') }}
        </p>
        <pre v-else>{{ generatedRuleResult.rules.join('\n') }}</pre>
        <div class="preview-meta">
          <span>已存在:{{ duplicateRuleCount }}</span>
          <span>待新增:{{ pendingRuleCount }}</span>
        </div>
      </div>
    </section>
    <section class="webrtc-panel">
      <div class="panel-heading">
        <div>
          <h3>Sniffer 嗅探</h3>
          <p>
          </p>
        </div>
        <label class="switch-label">
          <input
            v-model="editor.snifferEnabled"
            type="checkbox"
          >
          <span>启用 Sniffer</span>
        </label>
      </div>
      <div class="toggle-grid">
        <label class="toggle-item">
          <input
            v-model="editor.parsePureIp"
            type="checkbox"
          >
          <span>
            <strong>parse-pure-ip</strong>
            <small>尝试嗅探以 IP 地址作为目标的连接。</small>
          </span>
        </label>
        <label class="toggle-item">
          <input
            v-model="editor.forceDnsMapping"
            type="checkbox"
          >
          <span>
            <strong>force-dns-mapping</strong>
            <small>使用 DNS 映射辅助域名识别。</small>
          </span>
        </label>
        <label class="toggle-item">
          <input
            v-model="editor.overrideDestination"
            type="checkbox"
          >
          <span>
            <strong>override-destination</strong>
            <small>允许全局使用嗅探结果覆盖连接目标。</small>
          </span>
        </label>
      </div>
      <div class="protocol-grid">
        <article class="protocol-card">
          <label class="protocol-title">
            <input
              v-model="editor.httpSniffEnabled"
              type="checkbox"
            >
            <strong>HTTP</strong>
          </label>
          <label class="field">
            <span>嗅探端口</span>
            <textarea
              v-model="editor.httpPortsText"
              rows="3"
              spellcheck="false"
            />
          </label>
          <label class="toggle-item compact">
            <input
              v-model="editor.httpOverrideDestination"
              type="checkbox"
            >
            <span>
              <strong>override-destination</strong>
              <small>HTTP 协议级目标覆盖。</small>
            </span>
          </label>
        </article>
        <article class="protocol-card">
          <label class="protocol-title">
            <input
              v-model="editor.tlsSniffEnabled"
              type="checkbox"
            >
            <strong>TLS</strong>
          </label>
          <label class="field">
            <span>嗅探端口</span>
            <textarea
              v-model="editor.tlsPortsText"
              rows="3"
              spellcheck="false"
            />
          </label>
        </article>
        <article class="protocol-card">
          <label class="protocol-title">
            <input
              v-model="editor.quicSniffEnabled"
              type="checkbox"
            >
            <strong>QUIC</strong>
          </label>
          <label class="field">
            <span>嗅探端口</span>
            <textarea
              v-model="editor.quicPortsText"
              rows="3"
              spellcheck="false"
            />
          </label>
        </article>
      </div>
    </section>
    <div
      v-if="message"
      class="operation-message"
      :class="{ error: messageIsError }"
      role="status"
    >
      {{ message }}
    </div>
    <div class="action-row">
      <button
        type="button"
        class="secondary-button"
        @click="reloadFromConfig"
      >
重新载入
      </button>
      <button
        type="button"
        class="primary-button"
        @click="applyWebRtcConfig"
      >
应用 WebRTC 配置
      </button>
    </div>
    <section class="webrtc-panel limitations">
      <h3>防泄漏能力边界</h3>
      <ul>
        <li>
          STUN/TURN 域名规则依赖连接元数据中能够取得域名。
        </li>
        <li>
          DST-PORT 规则按目标端口匹配,不等于识别了 WebRTC 协议。
        </li>
        <li>
          Sniffer 不是 UDP 全流量检测器,也不会解密 TLS 内容。
        </li>
        <li>
          QUIC 嗅探配置不代表所有 WebRTC UDP 流量都能被识别。
        </li>
        <li>
        </li>
      </ul>
    </section>
  </section>
</template>
<style scoped>
.webrtc-manager {
  display: flex;
  flex-direction: column;
  gap: 18px;
  color: var(--text-primary, #e5e7eb);
}
.webrtc-header,
.panel-heading,
.preview-heading,
.preview-meta,
.action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.webrtc-header h2,
.panel-heading h3,
.limitations h3 {
  margin: 0;
}
.webrtc-header p,
.panel-heading p {
  margin: 6px 0 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 12px;
  line-height: 1.6;
}
.rule-count,
.preview-heading span,
.preview-meta {
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
}
.warning-panel {
  padding: 14px 16px;
  border: 1px solid #92400e;
  border-radius: 8px;
  color: #fcd34d;
  background: rgb(120 53 15 / 18%);
}
.warning-panel strong {
  font-size: 13px;
}
.warning-panel p {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.7;
}
.webrtc-panel {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 16px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 9px;
  background: var(--panel-background, #111827);
}
.panel-heading h3,
.limitations h3 {
  font-size: 14px;
}
.switch-label,
.protocol-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  white-space: nowrap;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}
.field > label,
.field > span {
  font-size: 12px;
  font-weight: 650;
}
.field input,
.field textarea {
  box-sizing: border-box;
  width: 100%;
  padding: 9px 10px;
  color: var(--text-primary, #e5e7eb);
  border: 1px solid var(--border-color, #4b5563);
  border-radius: 6px;
  outline: none;
  background: var(--input-background, #1f2937);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.field-help {
  margin: 0;
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.6;
}
.rule-preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 7px;
  background: rgb(0 0 0 / 12%);
}
.preview-heading strong {
  font-size: 12px;
}
.rule-preview pre {
  overflow-x: auto;
  margin: 0;
  color: #bfdbfe;
  font-size: 11px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.rule-preview > p {
  margin: 0;
  color: #fca5a5;
  font-size: 11px;
}
.preview-meta {
  justify-content: flex-start;
  gap: 18px;
}
.toggle-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.toggle-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 7px;
}
.toggle-item > span {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.toggle-item strong {
  font-size: 11px;
  overflow-wrap: anywhere;
}
.toggle-item small {
  color: var(--text-secondary, #9ca3af);
  font-size: 10px;
  line-height: 1.5;
}
.protocol-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.protocol-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--border-color, #374151);
  border-radius: 7px;
}
.protocol-title {
  justify-content: flex-start;
}
.compact {
  padding: 0;
  border: 0;
}
.operation-message {
  padding: 10px 12px;
  border: 1px solid #166534;
  border-radius: 6px;
  color: #86efac;
  background: rgb(20 83 45 / 18%);
  font-size: 12px;
  white-space: pre-line;
}
.operation-message.error {
  border-color: #991b1b;
  color: #fca5a5;
  background: rgb(127 29 29 / 18%);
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
.limitations ul {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding-left: 18px;
  color: var(--text-secondary, #9ca3af);
  font-size: 11px;
  line-height: 1.7;
}
@media (max-width: 760px) {
  .toggle-grid,
  .protocol-grid {
    grid-template-columns: 1fr;
  }
  .webrtc-header {
    align-items: flex-start;
    flex-direction: column;
  }
  .action-row {
    flex-direction: column-reverse;
  }
  .action-row button {
    width: 100%;
  }
}
</style>
