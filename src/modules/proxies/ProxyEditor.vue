<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useConfigStore } from '../../stores/config.store'
import { parseShareLink } from './proxy-parser'
import type { AnyProxyNode, ProxyType } from '../../core/schema'

const store = useConfigStore()
const proxyEntries = computed(
  () => store.state?.entries.proxies ?? [],
)

const selectedType = ref<ProxyType>('vless')
const shareLink = ref('')
const error = ref('')

const form = reactive({
  name: '',
  server: '',
  port: 443,
  uuid: '',
  password: '',
  cipher: 'aes-128-gcm',
  alterId: 0,
  network: 'tcp',
  tls: true,
  servername: '',
  flow: 'xtls-rprx-vision',
  fingerprint: 'chrome',
  reality: false,
  publicKey: '',
  shortId: '',
  wsPath: '/',
  wsHost: '',
  grpcServiceName: '',
  obfs: '',
  obfsPassword: '',
  ip: '10.0.0.2',
  privateKey: '',
  publicKeyWg: '',
  allowedIps: '0.0.0.0/0',
  mtu: 1380
})

function applyTransport(node: Record<string, unknown>): void {
  if (form.network === 'ws') {
    node.network = 'ws'
    node['ws-opts'] = {
      path: form.wsPath || '/',
 ...(form.wsHost ? { headers: { Host: form.wsHost } } : {})
    }
  } else if (form.network === 'grpc') {
    node.network = 'grpc'
    node['grpc-opts'] = { 'grpc-service-name': form.grpcServiceName }
  } else if (form.network === 'httpupgrade') {
    node.network = 'httpupgrade'
  }
}

function buildNode(): AnyProxyNode {
  const common: Record<string, unknown> = {
    name: form.name.trim(),
    server: form.server.trim(),
    port: form.port,
    udp: true
  }
  if (selectedType.value === 'ss') {
    return { ...common, type: 'ss', cipher: form.cipher, password: form.password } as unknown as AnyProxyNode
  }
  if (selectedType.value === 'vmess') {
    const node: Record<string, unknown> = {
      ...common, type: 'vmess', uuid: form.uuid, alterId: form.alterId, cipher: 'auto'
    }
    applyTransport(node)
    if (form.tls) {
      node.tls = true
      node.servername = form.servername.trim() || form.server.trim()
    }
    return node as unknown as AnyProxyNode
  }
  if (selectedType.value === 'vless') {
    const node: Record<string, unknown> = { ...common, type: 'vless', uuid: form.uuid }
    applyTransport(node)
    const useTls = form.tls || form.reality
    if (useTls) {
      node.tls = true
      node.servername = form.servername.trim() || form.server.trim()
      node['client-fingerprint'] = form.fingerprint
    }
    if (form.flow) { node.flow = form.flow }
    if (form.reality) {
      node['reality-opts'] = { 'public-key': form.publicKey, 'short-id': form.shortId }
    }
    return node as unknown as AnyProxyNode
  }
  if (selectedType.value === 'trojan') {
    const node: Record<string, unknown> = {
      ...common, type: 'trojan', password: form.password,
      sni: form.servername.trim() || form.server.trim()
    }
    applyTransport(node)
    return node as unknown as AnyProxyNode
  }
  if (selectedType.value === 'hysteria2') {
    const node: Record<string, unknown> = {
      ...common, type: 'hysteria2', password: form.password,
      sni: form.servername.trim() || form.server.trim()
    }
    if (form.obfs) { node.obfs = form.obfs }
    if (form.obfsPassword) { node['obfs-password'] = form.obfsPassword }
    return node as unknown as AnyProxyNode
  }
  return {
    ...common, type: 'wireguard', ip: form.ip, 'private-key': form.privateKey,
    'public-key': form.publicKeyWg,
    'allowed-ips': form.allowedIps.split(',').map(value => value.trim()).filter(Boolean),
    mtu: form.mtu
  } as unknown as AnyProxyNode
}

function validateForm(): string {
  if (!form.name.trim()) { return '节点名称不能为空' }
  if (!form.server.trim()) { return '服务器地址不能为空' }
  if (!Number.isInteger(form.port) || form.port < 1 || form.port > 65535) {
    return '端口必须在 1~65535 之间'
  }
  if ((selectedType.value === 'vless' || selectedType.value === 'vmess') && !form.uuid.trim()) {
    return 'UUID 不能为空'
  }
  if (selectedType.value === 'ss' && !form.password) { return 'SS 密码不能为空' }
  if ((selectedType.value === 'trojan' || selectedType.value === 'hysteria2') && !form.password) {
    return '密码不能为空'
  }
  if (selectedType.value === 'vless' && form.reality && (!form.publicKey.trim() || !form.shortId.trim())) {
    return 'Reality 需要填写 Public Key 和 Short ID'
  }
  if (selectedType.value === 'wireguard' && (!form.privateKey.trim() || !form.publicKeyWg.trim())) {
    return 'WireGuard 需要填写 Private Key 和 Public Key'
  }
  return ''
}

function addNode(): void {
  error.value = validateForm()
  if (error.value) { return }
  store.addProxy(buildNode())
  form.name = ''
  form.server = ''
  form.uuid = ''
  form.password = ''
}

function importLink(): void {
  error.value = ''
  try {
    const node = parseShareLink(shareLink.value)
    store.addProxy(node)
    shareLink.value = ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : '分享链接解析失败'
  }
}

function removeNode(id: string): void {
  store.removeProxy(id)
}

function nodeAddress(node: AnyProxyNode): string {
  if ('server' in node) { return `${node.server}:${node.port}` }
  const raw = node.raw as Record<string, unknown>
  return `${String(raw.server ?? '')}:${String(raw.port ?? '')}`
}
</script>

<template>
  <div class="proxy-editor">
    <div class="panel">
      <div class="panel-title"><h3>手动添加节点</h3><span class="status-tag">模块 01</span></div>

      <div class="section-title">分享链接导入</div>
      <textarea
        v-model="shareLink"
        class="share-input"
        rows="3"
        placeholder="粘贴 ss://、vmess://、vless://、trojan:// 或 hysteria2:// 链接"
      />
      <div class="button-row">
        <button class="secondary-button" @click="importLink">解析并添加节点</button>
      </div>

      <div class="section-title">节点参数</div>
      <div class="form-grid">
        <label class="form-field">协议
          <select v-model="selectedType">
            <option value="ss">Shadowsocks</option>
            <option value="vmess">VMess</option>
            <option value="vless">VLESS</option>
            <option value="trojan">Trojan</option>
            <option value="hysteria2">Hysteria2</option>
            <option value="wireguard">WireGuard</option>
          </select>
        </label>
        <label class="form-field">节点名称
          <input v-model="form.name" type="text" placeholder="例如:美国自营" />
        </label>
        <label class="form-field">服务器地址
          <input v-model="form.server" type="text" placeholder="example.com" />
        </label>
        <label class="form-field">端口
          <input v-model.number="form.port" type="number" min="1" max="65535" />
        </label>

        <template v-if="selectedType === 'ss'">
          <label class="form-field">加密方式
            <select v-model="form.cipher">
              <option value="aes-128-gcm">aes-128-gcm</option>
              <option value="aes-256-gcm">aes-256-gcm</option>
              <option value="chacha20-ietf-poly1305">chacha20-ietf-poly1305</option>
              <option value="2022-blake3-aes-128-gcm">2022-blake3-aes-128-gcm</option>
              <option value="2022-blake3-aes-256-gcm">2022-blake3-aes-256-gcm</option>
            </select>
          </label>
          <label class="form-field">密码
            <input v-model="form.password" type="password" />
          </label>
        </template>

        <template v-if="selectedType === 'vmess' || selectedType === 'vless'">
          <label class="form-field">UUID
            <input v-model="form.uuid" type="text" />
          </label>
          <label v-if="selectedType === 'vmess'" class="form-field">Alter ID
            <input v-model.number="form.alterId" type="number" min="0" />
          </label>
          <label class="form-field">传输方式
            <select v-model="form.network">
              <option value="tcp">TCP</option>
              <option value="ws">WebSocket</option>
              <option value="grpc">gRPC</option>
              <option value="httpupgrade">HTTP Upgrade</option>
            </select>
          </label>
          <label class="form-field">Server Name / SNI
            <input v-model="form.servername" type="text" placeholder="www.apple.com" />
          </label>
          <label class="checkbox-row"><input v-model="form.tls" type="checkbox" /> 启用 TLS</label>
          <label v-if="selectedType === 'vmess'" class="form-field">加密方式
            <input type="text" value="auto" disabled />
          </label>
          <template v-if="selectedType === 'vless'">
            <label class="form-field">Flow
              <select v-model="form.flow">
                <option value="">无</option>
                <option value="xtls-rprx-vision">xtls-rprx-vision</option>
              </select>
            </label>
            <label class="form-field">Fingerprint
              <input v-model="form.fingerprint" type="text" />
            </label>
            <label class="checkbox-row"><input v-model="form.reality" type="checkbox" /> 启用 Reality</label>
            <template v-if="form.reality">
              <label class="form-field">Reality Public Key
                <input v-model="form.publicKey" type="text" />
              </label>
              <label class="form-field">Reality Short ID
                <input v-model="form.shortId" type="text" />
              </label>
            </template>
          </template>
          <template v-if="form.network === 'ws'">
            <label class="form-field">WS Path
              <input v-model="form.wsPath" type="text" />
            </label>
            <label class="form-field">WS Host
              <input v-model="form.wsHost" type="text" />
            </label>
          </template>
          <label v-if="form.network === 'grpc'" class="form-field">gRPC Service Name
            <input v-model="form.grpcServiceName" type="text" />
          </label>
        </template>

        <template v-if="selectedType === 'trojan' || selectedType === 'hysteria2'">
          <label class="form-field">密码
            <input v-model="form.password" type="password" />
          </label>
          <label class="form-field">SNI
            <input v-model="form.servername" type="text" placeholder="默认使用服务器地址" />
          </label>
          <template v-if="selectedType === 'trojan'">
            <label class="form-field">传输方式
              <select v-model="form.network">
                <option value="tcp">TCP</option>
                <option value="ws">WebSocket</option>
                <option value="grpc">gRPC</option>
              </select>
            </label>
            <template v-if="form.network === 'ws'">
              <label class="form-field">WS Path
                <input v-model="form.wsPath" type="text" />
              </label>
              <label class="form-field">WS Host
                <input v-model="form.wsHost" type="text" />
              </label>
            </template>
            <label v-if="form.network === 'grpc'" class="form-field">gRPC Service Name
              <input v-model="form.grpcServiceName" type="text" />
            </label>
          </template>
          <template v-if="selectedType === 'hysteria2'">
            <label class="form-field">Obfs
              <input v-model="form.obfs" type="text" placeholder="例如:salamander" />
            </label>
            <label class="form-field">Obfs Password
              <input v-model="form.obfsPassword" type="password" />
            </label>
          </template>
        </template>

        <template v-if="selectedType === 'wireguard'">
          <label class="form-field">IP
            <input v-model="form.ip" type="text" />
          </label>
          <label class="form-field">Private Key
            <input v-model="form.privateKey" type="text" />
          </label>
          <label class="form-field">Public Key
            <input v-model="form.publicKeyWg" type="text" />
          </label>
          <label class="form-field">Allowed IPs
            <input v-model="form.allowedIps" type="text" placeholder="0.0.0.0/0" />
          </label>
          <label class="form-field">MTU
            <input v-model.number="form.mtu" type="number" min="0" />
          </label>
        </template>
      </div>

      <p v-if="error" class="error-text">{{ error }}</p>
      <div class="button-row">
        <button class="primary-button" @click="addNode">添加节点</button>
      </div>
    </div>

    <div class="panel">
      <div class="panel-title"><h3>已添加节点</h3><span class="status-tag">{{ proxyEntries.length }} 个</span></div>
      <p v-if="proxyEntries.length === 0" class="empty-state">暂无手动添加的节点</p>
      <ul v-else class="node-list">
        <li v-for="entry in proxyEntries" :key="entry.id" class="proxy-item">
          <div class="proxy-meta">
            <strong>{{ entry.value.name }}</strong>
            <small>{{ entry.value.type }} · {{ nodeAddress(entry.value) }}</small>
          </div>
          <button class="danger-button" @click="removeNode(entry.id)">删除</button>
        </li>
      </ul>
    </div>
  </div>
</template>
