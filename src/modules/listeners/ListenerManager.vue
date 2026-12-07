<script setup lang="ts">
import { computed } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import {
  applyListenerSettings,
  getListenerArrayText,
  getListenerPortText,
  parseAuthenticationText,
  parseCidrText,
  parseListenerPortText,
  validateListenerSettings,
} from './listener-service'
import type {
  ListenerArrayKey,
  ListenerPortKey,
  ListenerSettingsPatch,
} from './listener-types'
const configStore = useConfigStore()
const general = computed<Record<string, unknown>>(
  () => configStore.state?.general ?? {},
)
const validation = computed(() =>
  validateListenerSettings(general.value),
)
function updateGeneral(patch: ListenerSettingsPatch): void {
  if (!configStore.state) {
    return
  }
  const next = applyListenerSettings(
    general.value,
    patch,
  )
  configStore.updateGeneral(next)
}
function readPort(key: ListenerPortKey): string {
  return getListenerPortText(general.value, key)
}
function updatePort(
  key: ListenerPortKey,
  value: string,
): void {
  try {
    const parsed = parseListenerPortText(value)
    updateGeneral({
      [key]: parsed,
    })
  } catch {
}
}
function readArray(key: ListenerArrayKey): string {
  return getListenerArrayText(general.value, key)
}
function updateArray(
  key: ListenerArrayKey,
  value: string,
): void {
  try {
    if (key === 'authentication') {
      updateGeneral({
        authentication: parseAuthenticationText(value),
      })
      return
    }
    updateGeneral({
      [key]: parseCidrText(value),
    })
  } catch {
}
}
const allowLan = computed({
  get: () => general.value['allow-lan'] === true,
  set: (value: boolean) => {
    updateGeneral({
      'allow-lan': value,
    })
  },
})
const bindAddress = computed({
  get: () => {
    const value = general.value['bind-address']
    return typeof value === 'string' ? value : '*'
  },
  set: (value: string) => {
    updateGeneral({
      'bind-address': value,
    })
  },
})
const mode = computed({
  get: () => {
    const value = general.value.mode
    return typeof value === 'string' ? value : 'rule'
  },
  set: (value: string) => {
    updateGeneral({ mode: value })
  },
})
const unifiedDelay = computed({
  get: () => general.value['unified-delay'] === true,
  set: (value: boolean) => {
    updateGeneral({
      'unified-delay': value,
    })
  },
})
const tcpConcurrent = computed({
  get: () => general.value['tcp-concurrent'] === true,
  set: (value: boolean) => {
    updateGeneral({
      'tcp-concurrent': value,
    })
  },
})
const portFields: Array<{
  key: ListenerPortKey
  label: string
  description: string
}> = [
  {
    key: 'mixed-port',
    label: 'Mixed Port',
    description: 'HTTP(S) 与 SOCKS 混合代理端口',
  },
  {
    key: 'port',
    label: 'HTTP Port',
    description: 'HTTP(S) 代理端口',
  },
  {
    key: 'socks-port',
    label: 'SOCKS Port',
    description: 'SOCKS5 代理端口',
  },
  {
    key: 'redir-port',
    label: 'Redir Port',
    description: '透明代理端口',
  },
  {
    key: 'tproxy-port',
    label: 'TProxy Port',
    description: 'Linux TProxy 透明代理端口',
  },
]
const arrayFields: Array<{
  key: ListenerArrayKey
  label: string
  description: string
  placeholder: string
}> = [
  {
    key: 'authentication',
    label: '认证账号',
    description: '每行一个账号,格式为用户名:密码',
    placeholder: 'user1:password1\nuser2:password2',
  },
  {
    key: 'lan-allowed-ips',
    label: '局域网允许 IP',
    description: '允许连接的 IP 或 CIDR 网段',
    placeholder: '192.168.1.0/24\n127.0.0.1/8',
  },
  {
    key: 'lan-disallowed-ips',
    label: '局域网禁止 IP',
    description: '禁止连接的 IP 或 CIDR 网段;黑名单优先',
    placeholder: '192.168.1.100/32',
  },
  {
    key: 'skip-auth-prefixes',
    label: '免认证 IP 网段',
    description: '来自这些网段的连接可跳过代理认证',
    placeholder: '127.0.0.1/8\n::1/128',
  },
]
function inputValue(event: Event): string {
  return (event.target as HTMLInputElement).value
}
function textareaValue(event: Event): string {
  return (event.target as HTMLTextAreaElement).value
}
</script>
<template>
  <main class="listener-manager">
    <header class="module-header">
      <div>
        <h2>本地监听</h2>
        <p>
        </p>
      </div>
    </header>
    <section class="listener-section">
      <div class="section-heading">
        <h3>代理监听端口</h3>
        <p>端口范围为 1–65535。留空表示不在配置中设置该端口。</p>
      </div>
      <div class="port-grid">
        <label
          v-for="field in portFields"
          :key="field.key"
          class="field-card"
        >
          <span class="field-label">{{ field.label }}</span>
          <input
            :value="readPort(field.key)"
            type="number"
            min="1"
            max="65535"
            step="1"
            inputmode="numeric"
            :aria-label="field.label"
            placeholder="留空表示不设置"
            @change="updatePort(field.key, inputValue($event))"
          />
          <small>{{ field.description }}</small>
        </label>
      </div>
    </section>
    <section class="listener-section">
      <div class="section-heading">
        <h3>局域网访问</h3>
        <p>控制其他设备能否连接当前设备的代理监听端口。</p>
      </div>
      <label class="toggle-row">
        <span>
          <strong>允许局域网连接</strong>
          <small>对应 allow-lan</small>
        </span>
        <input
          v-model="allowLan"
          type="checkbox"
        />
      </label>
      <label class="field-card bind-field">
        <span class="field-label">绑定地址</span>
        <select v-model="bindAddress">
          <option value="*">* — 所有地址</option>
          <option value="127.0.0.1">127.0.0.1 — IPv4 回环</option>
          <option value="::1">::1 — IPv6 回环</option>
        </select>
        <small>
        </small>
      </label>
      <div class="field-grid">
        <label
          v-for="field in arrayFields.filter(            (item) =>              item.key === 'lan-allowed-ips' ||              item.key === 'lan-disallowed-ips',          )"
          :key="field.key"
          class="field-card"
        >
          <span class="field-label">{{ field.label }}</span>
          <textarea
            :value="readArray(field.key)"
            rows="4"
            spellcheck="false"
            :placeholder="field.placeholder"
            @change="              updateArray(field.key, textareaValue($event))            "
          />
          <small>{{ field.description }}</small>
        </label>
      </div>
    </section>
    <section class="listener-section">
      <div class="section-heading">
        <h3>代理认证</h3>
        <p>
        </p>
      </div>
      <label class="field-card">
        <span class="field-label">认证账号</span>
        <textarea
          :value="readArray('authentication')"
          rows="4"
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          placeholder="user1:password1"
          @change="            updateArray(              'authentication',              textareaValue($event),            )          "
        />
        <small>每行一个账号,格式为用户名:密码。</small>
      </label>
      <label class="field-card">
        <span class="field-label">免认证 IP 网段</span>
        <textarea
          :value="readArray('skip-auth-prefixes')"
          rows="3"
          spellcheck="false"
          placeholder="127.0.0.1/8&#10;::1/128"
          @change="            updateArray(              'skip-auth-prefixes',              textareaValue($event),            )          "
        />
        <small>
        </small>
      </label>
    </section>
    <section class="listener-section">
      <div class="section-heading">
        <h3>运行行为</h3>
        <p>这些字段同样保存在根配置 general 中。</p>
      </div>
      <label class="field-card">
        <span class="field-label">运行模式</span>
        <select v-model="mode">
          <option value="rule">rule — 规则模式</option>
          <option value="global">global — 全局代理模式</option>
          <option value="direct">direct — 全局直连模式</option>
        </select>
      </label>
      <label class="toggle-row">
        <span>
          <strong>统一延迟</strong>
          <small>unified-delay</small>
        </span>
        <input
          v-model="unifiedDelay"
          type="checkbox"
        />
      </label>
      <label class="toggle-row">
        <span>
          <strong>TCP 并发连接</strong>
          <small>tcp-concurrent</small>
        </span>
        <input
          v-model="tcpConcurrent"
          type="checkbox"
        />
      </label>
    </section>
    <section
      v-if="validation.errors.length || validation.warnings.length"
      class="validation-section"
    >
      <h3>配置检查</h3>
      <div
        v-for="issue in validation.errors"
        :key="`${issue.code}-${issue.field ?? issue.message}`"
        class="validation-item error"
      >
        <strong>错误</strong>
        <span>{{ issue.message }}</span>
      </div>
      <div
        v-for="issue in validation.warnings"
        :key="`${issue.code}-${issue.field ?? issue.message}`"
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
      <span>当前监听字段未发现格式或端口冲突问题。</span>
    </section>
    <p class="security-note">
      skip-auth-prefixes 会使指定网段跳过认证,请谨慎设置。
    </p>
  </main>
</template>
<style scoped>
.listener-manager {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.module-header,
.section-heading {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.module-header h2,
.section-heading h3 {
  margin: 0;
}
.module-header p,
.section-heading p {
  margin: 0;
  color: var(--text-secondary, #888);
  font-size: 13px;
  line-height: 1.6;
}
.listener-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 10px;
}
.port-grid,
.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.field-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.field-label {
  font-size: 13px;
  font-weight: 600;
}
.field-card input,
.field-card select,
.field-card textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 10px 11px;
  color: var(--text-primary, inherit);
  background: var(--input-background, transparent);
  border: 1px solid var(--border-color, #ccc);
  border-radius: 7px;
  font: inherit;
}
.field-card textarea {
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  line-height: 1.5;
}
.field-card small,
.toggle-row small {
  color: var(--text-secondary, #888);
  font-size: 12px;
  line-height: 1.5;
}
.bind-field {
  max-width: 460px;
}
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border-color, #ddd);
}
.toggle-row:last-child {
  border-bottom: 0;
}
.toggle-row span {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.toggle-row input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent-color, #4778d8);
}
.validation-section {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 9px;
}
.validation-section h3 {
  margin: 0;
  font-size: 14px;
}
.validation-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.5;
}
.validation-item strong {
  flex: 0 0 auto;
}
.validation-item.error strong {
  color: #d64545;
}
.validation-item.warning strong {
  color: #b7791f;
}
.validation-ok {
  color: #27834a;
  font-size: 13px;
}
.security-note {
  margin: 0;
  color: var(--text-secondary, #888);
  font-size: 12px;
  line-height: 1.7;
}
@media (max-width: 680px) {
  .port-grid,
  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .listener-section {
    padding: 14px;
  }
}
</style>
