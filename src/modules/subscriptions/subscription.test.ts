import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useConfigStore } from '../../stores/config.store'
import { useSubscriptionStore } from './subscription.store'
import {
  decodeBase64Text,
  decodeSubscriptionContent,
  looksLikeBase64Subscription,
} from './subscription-decoder'
import {
  parseSubscriptionContent,
} from './subscription-parser'
import {
  makeUniqueProxyName,
  makeUniqueProxyNodes,
  transformSubscriptionNodes,
} from './subscription-transform'
import {
  fetchSubscriptionViaWorker,
  SubscriptionWorkerError,
} from './subscription-worker-client'
import type {
  ParsedSubscriptionNode,
  SubscriptionFilter,
} from './subscription-types'
const YAML_SUBSCRIPTION = [
  'proxies:',
  '  - name: 香港节点 01',
  '    type: ss',
  '    server: hk.example.com',
  '    port: 443',
  '    cipher: aes-128-gcm',
  '    password: secret',
  '  - name: 特殊协议节点',
  '    type: custom-protocol',
  '    server: custom.example.com',
  '    port: 8443',
  '    custom-option:',
  '      enabled: true',
  '      values:',
  '        - alpha',
  '        - beta',
].join('\n')
const DEFAULT_FILTER: SubscriptionFilter = {
  includeNameRegex: '',
  excludeNameRegex: '',
  renamePattern: '',
  renameReplacement: '',
  renameFlags: 'g',
}
function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}
function makeParsedNode(
  name: string,
  extra: Record<string, unknown> = {},
): ParsedSubscriptionNode {
  return {
    node: {
      name,
      type: 'ss',
      server: 'example.com',
      port: 443,
      cipher: 'aes-128-gcm',
      password: 'secret',
      ...extra,
    },
    sourceFormat: 'clash-yaml',
    sourceLine: 1,
    originalName: name,
    protocol: 'ss',
    isUnknownProtocol: false,
  }
}
function makeConfigTemplate(): string {
  return [
    'mixed-port: 7890',
    'allow-lan: false',
    'proxies: []',
    'proxy-groups:',
    '  - name: GLOBAL',
    '    type: select',
    '    proxies: [DIRECT]',
    'rules:',
    '  - MATCH,GLOBAL',
    'dns:',
    '  enable: true',
  ].join('\n')
}
describe('subscription-decoder', () => {
  it('解码标准 Base64 UTF-8 文本', () => {
    const original = '香港节点 ss://example'
    const encoded = encodeBase64Utf8(original)
    expect(decodeBase64Text(encoded)).toBe(original)
  })
  it('识别 Base64 格式的分享链接订阅', () => {
    const original = [
      'ss://YWVzLTEyOC1nY206cGFzc3dvcmQ@ss.example.com:443#node-a',
      'vless://uuid@example.com:443?security=none#node-b',
    ].join('\n')
    const encoded = encodeBase64Utf8(original)
    expect(looksLikeBase64Subscription(encoded)).toBe(true)
    const result = decodeSubscriptionContent(encoded)
    expect(result.wasBase64).toBe(true)
    expect(result.content).toBe(original)
  })
  it('识别 Base64 格式的 Clash YAML', () => {
    const encoded = encodeBase64Utf8(YAML_SUBSCRIPTION)
    expect(looksLikeBase64Subscription(encoded)).toBe(true)
    const result = decodeSubscriptionContent(encoded)
    expect(result.wasBase64).toBe(true)
    expect(result.content).toContain('proxies:')
  })
  it('普通 YAML 不会被误判为 Base64', () => {
    const result = decodeSubscriptionContent(YAML_SUBSCRIPTION)
    expect(result.wasBase64).toBe(false)
    expect(result.content).toBe(YAML_SUBSCRIPTION)
  })
  it('空内容返回空字符串', () => {
    const result = decodeSubscriptionContent('  \n  ')
    expect(result.content).toBe('')
    expect(result.wasBase64).toBe(false)
  })
})
describe('subscription-parser', () => {
  it('解析 Clash YAML 节点', () => {
    const result = parseSubscriptionContent(
      YAML_SUBSCRIPTION,
      'clash-yaml',
    )
    expect(result.format).toBe('clash-yaml')
    expect(result.nodes).toHaveLength(2)
    expect(result.nodes[0].node.name).toBe('香港节点 01')
    expect(result.nodes[0].node.server).toBe('hk.example.com')
  })
  it('未知协议节点保留原始 YAML 对象字段', () => {
    const result = parseSubscriptionContent(
      YAML_SUBSCRIPTION,
      'clash-yaml',
    )
    const unknown = result.nodes.find(
      (item) => item.node.name === '特殊协议节点',
    )
    expect(unknown).toBeDefined()
    expect(unknown?.isUnknownProtocol).toBe(true)
    expect(unknown?.node.type).toBe('custom-protocol')
    expect(unknown?.node.server).toBe('custom.example.com')
    expect(unknown?.node['custom-option']).toEqual({
      enabled: true,
      values: ['alpha', 'beta'],
    })
  })
  it('解析 Base64 包装的 Clash YAML', () => {
    const encoded = encodeBase64Utf8(YAML_SUBSCRIPTION)
    const result = parseSubscriptionContent(encoded, 'auto')
    expect(result.format).toBe('base64')
    expect(result.nodes).toHaveLength(2)
    expect(result.decodedContent).toContain('proxies:')
  })
  it('没有 proxies 数组时返回警告', () => {
    const result = parseSubscriptionContent(
      'port: 7890\nmode: rule',
      'clash-yaml',
    )
    expect(result.nodes).toHaveLength(0)
    expect(result.warnings.some(
      (warning) => warning.code === 'YAML_PROXIES_MISSING',
    )).toBe(true)
  })
  it('YAML proxies 中的无效条目会跳过并警告', () => {
    const result = parseSubscriptionContent(
      [
        'proxies:',
        '  - invalid',
        '  - name: missing-type',
        '    server: example.com',
        '    port: 443',
        '  - name: valid',
        '    type: ss',
        '    server: example.com',
        '    port: 443',
        '    cipher: aes-128-gcm',
        '    password: secret',
      ].join('\n'),
      'clash-yaml',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.name).toBe('valid')
    expect(result.warnings.length).toBe(2)
  })
  it('解析 VMess 分享链接', () => {
    const vmessConfig = {
      v: '2',
      ps: 'vmess-test',
      add: 'vmess.example.com',
      port: '443',
      id: '11111111-1111-4111-8111-111111111111',
      aid: '0',
      net: 'tcp',
      type: 'none',
      tls: 'tls',
      sni: 'vmess.example.com',
    }
    const link = `vmess://${btoa(JSON.stringify(vmessConfig))}`
    const result = parseSubscriptionContent(link, 'share-links')
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.name).toBe('vmess-test')
    expect(result.nodes[0].node.type).toBe('vmess')
  })
  it('解析 VLESS 分享链接', () => {
    const link = [
      'vless://11111111-1111-4111-8111-111111111111',
      '@vless.example.com:443',
      '?type=tcp&security=none',
      '#vless-test',
    ].join('')
    const result = parseSubscriptionContent(link, 'share-links')
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.name).toBe('vless-test')
    expect(result.nodes[0].node.type).toBe('vless')
  })
  it('不支持的分享链接协议给出警告,不伪造节点', () => {
    const result = parseSubscriptionContent(
      'ssr://example\nunknown://example',
      'share-links',
    )
    expect(result.nodes).toHaveLength(0)
    expect(result.warnings.length).toBe(2)
    expect(result.warnings.every(
      (warning) => warning.code === 'UNSUPPORTED_SHARE_LINK',
    )).toBe(true)
  })
  it('空订阅内容给出警告', () => {
    const result = parseSubscriptionContent('')
    expect(result.nodes).toHaveLength(0)
    expect(result.warnings[0].code).toBe('EMPTY_CONTENT')
  })
})
describe('subscription-transform', () => {
  it('按名称包含正则过滤节点', () => {
    const nodes = [
      makeParsedNode('香港 01'),
      makeParsedNode('日本 01'),
      makeParsedNode('新加坡 01'),
    ]
    const result = transformSubscriptionNodes(nodes, {
      ...DEFAULT_FILTER,
      includeNameRegex: '香港|日本',
    })
    expect(result.nodes).toHaveLength(2)
    expect(result.filteredCount).toBe(1)
  })
  it('按名称排除正则过滤节点', () => {
    const nodes = [
      makeParsedNode('香港 01'),
      makeParsedNode('香港过期'),
      makeParsedNode('日本 01'),
    ]
    const result = transformSubscriptionNodes(nodes, {
      ...DEFAULT_FILTER,
      excludeNameRegex: '过期',
    })
    expect(result.nodes.map((item) => item.node.name)).toEqual([
      '香港 01',
      '日本 01',
    ])
    expect(result.filteredCount).toBe(1)
  })
  it('使用捕获组重命名节点', () => {
    const nodes = [
      makeParsedNode('香港 01'),
      makeParsedNode('日本 02'),
    ]
    const result = transformSubscriptionNodes(nodes, {
      ...DEFAULT_FILTER,
      renamePattern: '^(.*)$',
      renameReplacement: '[机场A] $1',
    })
    expect(result.nodes.map((item) => item.node.name)).toEqual([
      '[机场A] 香港 01',
      '[机场A] 日本 02',
    ])
    expect(result.renamedCount).toBe(2)
  })
  it('无效过滤正则不会让整个解析过程崩溃', () => {
    const result = transformSubscriptionNodes(
      [makeParsedNode('香港 01')],
      {
        ...DEFAULT_FILTER,
        includeNameRegex: '[',
      },
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.warnings.length).toBe(1)
  })
  it('空重命名结果会保留原名称', () => {
    const result = transformSubscriptionNodes(
      [makeParsedNode('香港 01')],
      {
        ...DEFAULT_FILTER,
        renamePattern: '^.*$',
        renameReplacement: '',
      },
    )
    expect(result.nodes[0].node.name).toBe('香港 01')
    expect(result.warnings.length).toBe(1)
  })
  it('重名节点自动添加数字后缀', () => {
    const names = new Set(['香港 01'])
    expect(makeUniqueProxyName('香港 01', names))
      .toBe('香港 01 (2)')
    expect(makeUniqueProxyName('香港 01', names))
      .toBe('香港 01 (3)')
  })
  it('导入批次内部重名也会自动处理', () => {
    const result = makeUniqueProxyNodes(
      [
        makeParsedNode('node-a'),
        makeParsedNode('node-a'),
        makeParsedNode('node-b'),
      ],
      ['node-a'],
    )
    expect(result.nodes.map((node) => node.name)).toEqual([
      'node-a (2)',
      'node-a (3)',
      'node-b',
    ])
    expect(result.renamedCount).toBe(2)
  })
})
describe('subscription-worker-client', () => {
  it('拒绝空 Worker endpoint', async () => {
    await expect(
      fetchSubscriptionViaWorker(
        { url: 'https://subscription.example.com/sub' },
        { endpoint: '' },
      ),
    ).rejects.toThrow('尚未配置 Cloudflare Worker endpoint')
  })
  it('拒绝 HTTP Worker endpoint', async () => {
    await expect(
      fetchSubscriptionViaWorker(
        { url: 'https://subscription.example.com/sub' },
        { endpoint: 'http://worker.example.com' },
      ),
    ).rejects.toThrow('必须使用 HTTPS')
  })
  it('拒绝 HTTP 订阅 URL', async () => {
    await expect(
      fetchSubscriptionViaWorker(
        { url: 'http://subscription.example.com/sub' },
        { endpoint: 'https://worker.example.com' },
      ),
    ).rejects.toThrow('订阅 URL 必须使用 HTTPS')
  })
  it('通过 Worker POST JSON 并读取 content', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        content: 'proxies: []',
        contentType: 'text/yaml',
      }),
    })
    const result = await fetchSubscriptionViaWorker(
      { url: 'https://subscription.example.com/sub' },
      {
        endpoint: 'https://worker.example.com/api/fetch-subscription',
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const call = fetchMock.mock.calls[0]
    expect(call[0]).toBe(
      'https://worker.example.com/api/fetch-subscription',
    )
    const options = call[1] as RequestInit
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'application/json',
    })
    expect(JSON.parse(String(options.body))).toEqual({
      url: 'https://subscription.example.com/sub',
    })
    expect(result.content).toBe('proxies: []')
    expect(result.contentType).toBe('text/yaml')
  })
  it('Worker 返回非成功状态时抛出错误', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
    })
    await expect(
      fetchSubscriptionViaWorker(
        { url: 'https://subscription.example.com/sub' },
        {
          endpoint: 'https://worker.example.com',
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toThrow('Worker 请求失败:HTTP 502')
  })
  it('Worker 响应缺少 content 时抛出错误', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: 'not-content',
      }),
    })
    await expect(
      fetchSubscriptionViaWorker(
        { url: 'https://subscription.example.com/sub' },
        {
          endpoint: 'https://worker.example.com',
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toThrow('Worker 响应缺少 content 字符串')
  })
  it('保留 SubscriptionWorkerError 类型', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
    })
    try {
      await fetchSubscriptionViaWorker(
        { url: 'https://subscription.example.com/sub' },
        {
          endpoint: 'https://worker.example.com',
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      )
    } catch (error) {
      expect(error).toBeInstanceOf(SubscriptionWorkerError)
    }
  })
})
describe('subscription store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })
  it('可以添加多个不同订阅源', () => {
    const store = useSubscriptionStore()
    const first = store.addSubscription({
      name: '手动订阅 A',
      type: 'manual',
      content: 'proxies: []',
    })
    const second = store.addSubscription({
      name: 'URL 订阅 B',
      type: 'url',
      url: 'https://example.com/sub',
    })
    expect(store.subscriptions).toHaveLength(2)
    expect(first.type).toBe('manual')
    expect(second.type).toBe('url')
    expect(store.manualSubscriptions).toHaveLength(1)
    expect(store.urlSubscriptions).toHaveLength(1)
  })
  it('可以修改订阅名称和过滤规则', () => {
    const store = useSubscriptionStore()
    const subscription = store.addSubscription({
      name: '订阅 A',
      type: 'manual',
      content: 'proxies: []',
    })
    store.updateSubscription(subscription.id, {
      name: '更新后的订阅',
      filter: {
        includeNameRegex: '香港',
      },
    })
    const updated = store.getSubscription(subscription.id)
    expect(updated?.name).toBe('更新后的订阅')
    expect(updated?.filter.includeNameRegex).toBe('香港')
  })
  it('删除订阅源不会删除配置中的代理节点', () => {
    const configStore = useConfigStore()
    configStore.initializeFromSource(makeConfigTemplate())
    const subscriptionStore = useSubscriptionStore()
    const subscription = subscriptionStore.addSubscription({
      name: '订阅 A',
      type: 'manual',
      content: YAML_SUBSCRIPTION,
    })
    subscriptionStore.importContent(subscription.id)
    expect(configStore.proxyCount).toBe(2)
    subscriptionStore.deleteSubscription(subscription.id)
    expect(subscriptionStore.subscriptions).toHaveLength(0)
    expect(configStore.proxyCount).toBe(2)
  })
  it('预览不会修改配置节点列表', () => {
    const configStore = useConfigStore()
    configStore.initializeFromSource(makeConfigTemplate())
    const subscriptionStore = useSubscriptionStore()
    const subscription = subscriptionStore.addSubscription({
      name: '订阅 A',
      type: 'manual',
      content: YAML_SUBSCRIPTION,
    })
    const preview = subscriptionStore.previewContent(
      subscription.id,
    )
    expect(preview.parsed.nodes).toHaveLength(2)
    expect(preview.transformed.nodes).toHaveLength(2)
    expect(configStore.proxyCount).toBe(0)
  })
  it('导入后通过基础 Store 写入节点', () => {
    const configStore = useConfigStore()
    configStore.initializeFromSource(makeConfigTemplate())
    const subscriptionStore = useSubscriptionStore()
    const subscription = subscriptionStore.addSubscription({
      name: '订阅 A',
      type: 'manual',
      content: YAML_SUBSCRIPTION,
    })
    const result = subscriptionStore.importContent(
      subscription.id,
    )
    expect(result.importedCount).toBe(2)
    expect(configStore.proxyCount).toBe(2)
    const imported = configStore.state!.entries.proxies.map(
      (entry) => entry.value,
    )
    expect(imported.some(
      (node) => node.name === '特殊协议节点',
    )).toBe(true)
  })
  it('导入时对现有节点名称冲突自动添加后缀', () => {
    const configStore = useConfigStore()
    configStore.initializeFromSource(makeConfigTemplate())
    configStore.addProxy({
      name: '香港节点 01',
      type: 'ss',
      server: 'existing.example.com',
      port: 443,
    })
    const subscriptionStore = useSubscriptionStore()
    const subscription = subscriptionStore.addSubscription({
      name: '订阅 A',
      type: 'manual',
      content: YAML_SUBSCRIPTION,
    })
    const preview = subscriptionStore.previewContent(subscription.id)
    expect(preview.duplicateNames).toContain('香港节点 01')
    const result = subscriptionStore.importContent(subscription.id)
    expect(result.importedCount).toBe(2)
    expect(result.renamedCount).toBe(1)
    const names = configStore.state!.entries.proxies.map(
      (entry) => entry.value.name,
    )
    expect(names).toContain('香港节点 01')
    expect(names).toContain('香港节点 01 (2)')
  })
  it('按订阅过滤规则处理后再导入', () => {
    const configStore = useConfigStore()
    configStore.initializeFromSource(makeConfigTemplate())
    const subscriptionStore = useSubscriptionStore()
    const subscription = subscriptionStore.addSubscription({
      name: '只导入香港',
      type: 'manual',
      content: YAML_SUBSCRIPTION,
      filter: {
        includeNameRegex: '香港',
        renamePattern: '^(.*)$',
        renameReplacement: '[测试] $1',
      },
    })
    const result = subscriptionStore.importContent(subscription.id)
    expect(result.parsedCount).toBe(2)
    expect(result.filteredCount).toBe(1)
    expect(result.importedCount).toBe(1)
    expect(configStore.state!.entries.proxies[0].value.name)
      .toBe('[测试] 香港节点 01')
  })
  it('localStorage 可以恢复多个订阅源', () => {
    const store = useSubscriptionStore()
    store.addSubscription({
      name: '订阅 A',
      type: 'manual',
      content: 'proxies: []',
    })
    store.addSubscription({
      name: '订阅 B',
      type: 'url',
      url: 'https://example.com/sub',
    })
    const secondStore = useSubscriptionStore()
    const restored = secondStore.restoreLocal()
    expect(restored).toBe(true)
    expect(secondStore.subscriptions).toHaveLength(2)
    expect(secondStore.subscriptions.map((item) => item.name))
      .toEqual(['订阅 A', '订阅 B'])
  })
  it('URL 订阅未配置 Worker endpoint 时拒绝导入', async () => {
    const store = useSubscriptionStore()
    const subscription = store.addSubscription({
      name: 'URL 订阅',
      type: 'url',
      url: 'https://example.com/sub',
    })
    await expect(
      store.importUrl(subscription.id, ''),
    ).rejects.toThrow('尚未配置 Cloudflare Worker endpoint')
  })
})
