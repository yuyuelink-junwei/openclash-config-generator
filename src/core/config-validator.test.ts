import { describe, expect, it } from 'vitest'
import {
  findProxyReferences,
  validateConfigState,
} from './config-validator'
import type { ConfigState } from './schema'
function entry<T>(
  id: string,
  value: T,
): {
  id: string
  value: T
  originalValue: T
  raw: string
  originalIndex: number
  isNew: boolean
} {
  return {
    id,
    value,
    originalValue: structuredClone(value),
    raw: '',
    originalIndex: 0,
    isNew: false,
  }
}
function makeState(): ConfigState {
  return {
    version: 2,
    templateName: 'test.yaml',
    templateSource: 'proxies: []\n',
    templateParsed: {
      proxies: [],
    },
    modules: {
      proxies: { enabled: true },
      subscriptions: { enabled: false },
      chain: { enabled: false },
      dns: { enabled: false },
      webrtc: { enabled: false },
      listeners: { enabled: false },
      rules: { enabled: false },
      groups: { enabled: false },
    },
    entries: {
      proxies: [
        entry('p1', {
          name: 'node-a',
          type: 'ss',
          server: 'a.example.com',
          port: 443,
        }),
      ],
      'proxy-groups': [
        entry('g1', {
          name: 'GLOBAL',
          type: 'select',
          proxies: ['node-a', 'DIRECT'],
        }),
      ],
      rules: [
        entry('r1', 'DOMAIN-SUFFIX,example.com,GLOBAL'),
      ],
      listeners: [
        entry('l1', {
          name: 'socks',
          type: 'socks',
          port: 1080,
          proxy: 'GLOBAL',
        }),
      ],
    },
    dns: entry('dns', {}),
    'proxy-providers': {},
    'rule-providers': {},
    general: {},
  }
}
describe('findProxyReferences', () => {
  it('找到代理组中的节点引用', () => {
    const state = makeState()
    const references = findProxyReferences(state, 'node-a')
    expect(references).toHaveLength(1)
    expect(references[0].section).toBe('proxy-groups')
  })
  it('找到规则目标引用', () => {
    const state = makeState()
    state.entries.rules.push(
      entry('r2', 'DOMAIN,example.org,node-a'),
    )
    const references = findProxyReferences(state, 'node-a')
    expect(references.some(
      (item) => item.section === 'rules',
    )).toBe(true)
  })
  it('找到 listener 和 dialer-proxy 引用', () => {
    const state = makeState()
    state.entries.listeners[0].value.proxy = 'node-a'
    state.entries.proxies.push(
      entry('p2', {
        name: 'chained-node',
        type: 'vless',
        server: 'b.example.com',
        port: 443,
        'dialer-proxy': 'node-a',
      }),
    )
    const references = findProxyReferences(state, 'node-a')
    expect(references.some(
      (item) => item.section === 'listeners',
    )).toBe(true)
    expect(references.some(
      (item) => item.section === 'proxies',
    )).toBe(true)
  })
})
describe('validateConfigState', () => {
  it('有效的节点、代理组和规则引用通过基础校验', () => {
    const result = validateConfigState(makeState())
    expect(result.valid).toBe(true)
    expect(result.errors).toHaveLength(0)
  })
  it('检测重复节点名称', () => {
    const state = makeState()
    state.entries.proxies.push(
      entry('p2', {
        name: 'node-a',
        type: 'ss',
        server: 'b.example.com',
        port: 443,
      }),
    )
    const result = validateConfigState(state)
    expect(result.valid).toBe(false)
    expect(result.errors.some(
      (item) => item.code === 'DUPLICATE_NAME',
    )).toBe(true)
  })
  it('检测代理组引用不存在的节点', () => {
    const state = makeState()
    state.entries['proxy-groups'][0].value.proxies = [
      'missing-node',
    ]
    const result = validateConfigState(state)
    expect(result.errors.some(
      (item) => item.code === 'UNKNOWN_GROUP_MEMBER',
    )).toBe(true)
  })
  it('检测规则目标不存在', () => {
    const state = makeState()
    state.entries.rules[0].value =
      'DOMAIN-SUFFIX,example.com,missing-group'
    const result = validateConfigState(state)
    expect(result.errors.some(
      (item) => item.code === 'UNKNOWN_RULE_TARGET',
    )).toBe(true)
  })
  it('allow-lan 开启时给出安全提示', () => {
    const state = makeState()
    state.general['allow-lan'] = true
    const result = validateConfigState(state)
    expect(result.warnings.some(
      (item) => item.code === 'ALLOW_LAN_ENABLED',
    )).toBe(true)
  })
})
