import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import yaml from 'js-yaml'
import { useConfigStore } from '../src/stores/config.store'
import {
  applyDialerProxy,
  ChainProxyError,
  validateChainConfiguration,
} from '../src/modules/chain/chain-service'
import { parseShareLink } from '../src/modules/proxies/proxy-parser'

// Write-back verification: every section edit must land at the correct
// root position in the generated YAML. Drives the real store + services
// against the sanitized template shipped in public/templates.
const TEMPLATE = readFileSync(
  join(process.cwd(), 'public/templates/yuyuelink.yaml'),
  'utf-8',
)

type ParsedConfig = Record<string, any>

function parseGenerated(store: ReturnType<typeof useConfigStore>): ParsedConfig {
  expect(store.generatedError).toBe('')
  const text = store.generatedYaml
  expect(text.length).toBeGreaterThan(0)
  return yaml.load(text) as ParsedConfig
}

function freshStore() {
  setActivePinia(createPinia())
  localStorage.clear()
  const store = useConfigStore()
  store.initializeFromSource(TEMPLATE, 'yuyuelink.yaml')
  return store
}

describe('write-back: edits land at the correct root position', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('dns: nameserver edit lands under root dns', () => {
    const store = freshStore()
    const current = store.state!.dns.value
    store.updateDns({
      ...current,
      nameserver: [
        ...(current.nameserver ?? []),
        'https://9.9.9.9/dns-query',
      ],
    })
    const parsed = parseGenerated(store)
    expect(parsed.dns).toBeDefined()
    expect(parsed.dns.nameserver).toContain('https://9.9.9.9/dns-query')
    // original upstreams survive the rewrite
    expect(parsed.dns.nameserver).toContain('https://1.1.1.1/dns-query')
    expect(parsed.dns['enhanced-mode']).toBe('fake-ip')
  })

  it('sniffer: updateGeneral writes a root sniffer block', () => {
    const store = freshStore()
    expect('sniffer' in store.state!.general).toBe(false)
    store.updateGeneral({
      ...store.state!.general,
      sniffer: {
        enable: true,
        sniffing: ['tls', 'http'],
        'force-domain': ['writeback.example'],
        'skip-domain': ['skip.example'],
      },
    })
    const parsed = parseGenerated(store)
    expect(parsed.sniffer).toBeDefined()
    expect(parsed.sniffer.enable).toBe(true)
    expect(parsed.sniffer.sniffing).toEqual(['tls', 'http'])
    expect(parsed.sniffer['force-domain']).toEqual(['writeback.example'])
    // root scalar fields are untouched by the general write-back
    expect(parsed['mixed-port']).toBe(7890)
  })

  it('general: root scalar edit (mixed-port) lands at root', () => {
    const store = freshStore()
    store.updateGeneral({
      ...store.state!.general,
      'mixed-port': 18090,
    })
    const parsed = parseGenerated(store)
    expect(parsed['mixed-port']).toBe(18090)
    // no duplicate mapping key: raw text must contain it exactly once
    const hits = store.generatedYaml.match(/^mixed-port:/gm) ?? []
    expect(hits).toHaveLength(1)
  })

  it('listeners: port edit lands on the right listener entry', () => {
    const store = freshStore()
    const first = store.state!.entries.listeners[0]
    const firstName = String(
      (first.value as Record<string, unknown>).name,
    )
    store.updateEntry('listeners', first.id, {
      ...first.value,
      port: 18080,
    })
    const parsed = parseGenerated(store)
    const entry = (parsed.listeners as any[]).find(
      (item) => item.name === firstName,
    )
    expect(entry).toBeDefined()
    expect(entry.port).toBe(18080)
    expect(parsed.listeners.length).toBe(
      store.state!.entries.listeners.length,
    )
  })

  it('rules: added and edited rules land under root rules', () => {
    const store = freshStore()
    const first = store.state!.entries.rules[0]
    const originalRule = first.value as string
    store.addEntry('rules', 'DOMAIN-SUFFIX,writeback-test.example,DIRECT')
    store.updateEntry('rules', first.id, 'DOMAIN-SUFFIX,writeback-edited.example,REJECT')
    const parsed = parseGenerated(store)
    expect(parsed.rules).toContain(
      'DOMAIN-SUFFIX,writeback-test.example,DIRECT',
    )
    expect(parsed.rules).toContain(
      'DOMAIN-SUFFIX,writeback-edited.example,REJECT',
    )
    expect(parsed.rules).not.toContain(originalRule)
  })

  it('rule-providers: new provider lands under root rule-providers', () => {
    const store = freshStore()
    const current = store.state!['rule-providers']
    store.updateProvider('rule-providers', {
      ...current,
      'writeback-provider': {
        type: 'http',
        behavior: 'domain',
        url: 'https://example.com/rules.yaml',
        path: './rule-providers/writeback.yaml',
        interval: 86400,
      },
    })
    const parsed = parseGenerated(store)
    expect(parsed['rule-providers']['writeback-provider'].url).toBe(
      'https://example.com/rules.yaml',
    )
    // existing provider survives
    expect(parsed['rule-providers']['private-domain']).toBeDefined()
  })

  it('proxy-groups: rename lands under root proxy-groups', () => {
    const store = freshStore()
    const first = store.state!.entries['proxy-groups'][0]
    const oldName = String(
      (first.value as Record<string, unknown>).name,
    )
    store.updateEntry('proxy-groups', first.id, {
      ...first.value,
      name: 'WRITEBACK-GROUP',
    })
    const parsed = parseGenerated(store)
    const names = (parsed['proxy-groups'] as any[]).map(
      (group) => group.name,
    )
    expect(names).toContain('WRITEBACK-GROUP')
    expect(names).not.toContain(oldName)
  })

  it('proxy-providers: new provider lands under root proxy-providers', () => {
    const store = freshStore()
    const current = store.state!['proxy-providers']
    store.updateProvider('proxy-providers', {
      ...current,
      'writeback-pp': {
        type: 'http',
        url: 'https://example.com/sub',
        interval: 3600,
        path: './proxy_provider/writeback.yaml',
      },
    })
    const parsed = parseGenerated(store)
    expect(parsed['proxy-providers']['writeback-pp'].url).toBe(
      'https://example.com/sub',
    )
    expect(parsed['proxy-providers']['beibei-sub']).toBeDefined()
  })
})

describe('write-back: chains', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  function addChainNodes(store: ReturnType<typeof useConfigStore>) {
    const landing = store.addProxy({
      name: 'WB-LANDING',
      type: 'ss',
      server: 'landing.example.com',
      port: 443,
      cipher: 'aes-128-gcm',
      password: 'secret',
    } as any)
    const entry = store.addProxy({
      name: 'WB-ENTRY',
      type: 'ss',
      server: 'entry.example.com',
      port: 443,
      cipher: 'aes-128-gcm',
      password: 'secret',
    } as any)
    return { landing, entry }
  }

  it('dialer-proxy is written on the LANDING node, entry node exists', () => {
    const store = freshStore()
    const { landing, entry } = addChainNodes(store)
    const updated = applyDialerProxy(
      store.state!.entries.proxies as any,
      landing.id,
      entry.id,
    )
    store.updateEntry('proxies', landing.id, updated)
    const parsed = parseGenerated(store)
    const landingNode = (parsed.proxies as any[]).find(
      (node) => node.name === 'WB-LANDING',
    )
    const entryNode = (parsed.proxies as any[]).find(
      (node) => node.name === 'WB-ENTRY',
    )
    expect(landingNode).toBeDefined()
    expect(landingNode['dialer-proxy']).toBe('WB-ENTRY')
    expect(entryNode).toBeDefined()
    expect(entryNode['dialer-proxy']).toBeUndefined()
  })

  it('self-reference is rejected with SAME_NODE', () => {
    const store = freshStore()
    const { landing } = addChainNodes(store)
    expect(() =>
      applyDialerProxy(
        store.state!.entries.proxies as any,
        landing.id,
        landing.id,
      ),
    ).toThrowError(ChainProxyError)
    try {
      applyDialerProxy(
        store.state!.entries.proxies as any,
        landing.id,
        landing.id,
      )
      expect.unreachable('expected SAME_NODE')
    } catch (error) {
      expect((error as ChainProxyError).code).toBe('SAME_NODE')
    }
  })

  it('two-node cycle is rejected with CHAIN_CYCLE', () => {
    const store = freshStore()
    const { landing, entry } = addChainNodes(store)
    // B -> A first
    const bChained = applyDialerProxy(
      store.state!.entries.proxies as any,
      entry.id,
      landing.id,
    )
    store.updateEntry('proxies', entry.id, bChained)
    // A -> B would close the cycle
    expect(() =>
      applyDialerProxy(
        store.state!.entries.proxies as any,
        landing.id,
        entry.id,
      ),
    ).toThrowError(ChainProxyError)
    try {
      applyDialerProxy(
        store.state!.entries.proxies as any,
        landing.id,
        entry.id,
      )
      expect.unreachable('expected CHAIN_CYCLE')
    } catch (error) {
      expect((error as ChainProxyError).code).toBe('CHAIN_CYCLE')
    }
  })

  it('dangling dialer-proxy is flagged by validateChainConfiguration', () => {
    const store = freshStore()
    const { landing } = addChainNodes(store)
    store.updateEntry('proxies', landing.id, {
      ...landing.value,
      'dialer-proxy': 'MISSING-NODE',
    })
    const result = validateChainConfiguration(
      store.state!.entries.proxies as any,
    )
    expect(
      result.issues.some((issue) => issue.code === 'DANGLING_DIALER_PROXY'),
    ).toBe(true)
  })
})

describe('proxies: no internal keys leak into generated YAML', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  const TEMPLATE_PROXY_KEYS = [
    'name', 'type', 'server', 'port', 'uuid', 'flow', 'udp', 'tls',
    'servername', 'reality-opts', 'client-fingerprint',
  ]
  // the share-link URL below carries no flow param, so its node has no
  // flow key; the form node below sets flow explicitly
  const SHARE_LINK_PROXY_KEYS = TEMPLATE_PROXY_KEYS.filter(
    (key) => key !== 'flow',
  )

  it('share-link node: no id/source/enabled under any proxy, template key order', () => {
    const store = freshStore()
    store.addProxy(parseShareLink(
      'vless://00000000-0000-0000-0000-000000000000@example.com:443?type=tcp&security=reality&sni=www.apple.com&pbk=PUBLIC_KEY&sid=SHORT_ID&fp=chrome#LinkNode',
    ) as never)
    const parsed = parseGenerated(store)
    for (const node of parsed.proxies as Array<Record<string, unknown>>) {
      expect(node).not.toHaveProperty('id')
      expect(node).not.toHaveProperty('source')
      expect(node).not.toHaveProperty('enabled')
    }
    expect(store.generatedYaml).not.toMatch(/^\s*- id:/m)
    const node = (parsed.proxies as Array<Record<string, unknown>>).find(
      (item) => item.name === 'LinkNode',
    )
    expect(node).toBeDefined()
    expect(Object.keys(node!)).toEqual(SHARE_LINK_PROXY_KEYS)
  })

  it('form node: keys emitted in template order regardless of form order', () => {
    const store = freshStore()
    store.addProxy({
      name: 'FormNode',
      server: 'example.com',
      port: 443,
      udp: true,
      type: 'vless',
      uuid: '00000000-0000-0000-0000-000000000000',
      tls: true,
      servername: 'www.apple.com',
      'client-fingerprint': 'chrome',
      flow: 'xtls-rprx-vision',
      'reality-opts': { 'public-key': 'PUBLIC_KEY', 'short-id': 'SHORT_ID' },
    } as never)
    const parsed = parseGenerated(store)
    const node = (parsed.proxies as Array<Record<string, unknown>>).find(
      (item) => item.name === 'FormNode',
    )
    expect(node).toBeDefined()
    expect(Object.keys(node!)).toEqual(TEMPLATE_PROXY_KEYS)
    expect(store.generatedYaml).not.toMatch(/^\s*- id:/m)
  })

  it('chain landing node from a share link: no id, dialer-proxy last', () => {
    const store = freshStore()
    const landing = store.addProxy(parseShareLink(
      'vless://00000000-0000-0000-0000-000000000000@landing.example.com:443#ChainLanding',
    ) as never)
    const entry = store.addProxy({
      name: 'ChainEntry',
      type: 'ss',
      server: 'entry.example.com',
      port: 443,
      cipher: 'aes-128-gcm',
      password: 'pw',
    } as never)
    const updated = applyDialerProxy(
      store.state!.entries.proxies as never,
      landing.id,
      entry.id,
    )
    store.updateEntry('proxies', landing.id, updated)
    const parsed = parseGenerated(store)
    const landingNode = (parsed.proxies as Array<Record<string, unknown>>).find(
      (item) => item.name === 'ChainLanding',
    )
    expect(landingNode).toBeDefined()
    expect(landingNode).not.toHaveProperty('id')
    expect(landingNode).not.toHaveProperty('source')
    expect(landingNode).not.toHaveProperty('enabled')
    expect(landingNode!['dialer-proxy']).toBe('ChainEntry')
    const keys = Object.keys(landingNode!)
    expect(keys[keys.length - 1]).toBe('dialer-proxy')
    expect(store.generatedYaml).not.toMatch(/^\s*- id:/m)
  })
})

describe('write-back: proxy references', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('deleting a referenced proxy is refused and lists the references', () => {
    const store = freshStore()
    const target = store.state!.entries.proxies.find(
      (item) => String((item.value as Record<string, unknown>).name) === '美国自营',
    )
    expect(target).toBeDefined()
    const result = store.deleteEntry('proxies', target!.id)
    expect(result.deleted).toBe(false)
    expect(result.references.length).toBeGreaterThan(0)
    expect(
      result.references.some((ref) => ref.section === 'proxy-groups'),
    ).toBe(true)
    // the node is still in the generated YAML
    const parsed = parseGenerated(store)
    expect(
      (parsed.proxies as any[]).some((node) => node.name === '美国自营'),
    ).toBe(true)
  })

  it('renaming a referenced proxy reports the referencing groups/rules', () => {
    const store = freshStore()
    const target = store.state!.entries.proxies.find(
      (item) => String((item.value as Record<string, unknown>).name) === '美国自营',
    )
    expect(target).toBeDefined()
    const check = store.checkProxyRename(target!.id, '美国自营-NEW')
    expect(check.oldName).toBe('美国自营')
    expect(check.references.length).toBeGreaterThan(0)
    expect(
      store.getProxyReferences('美国自营').length,
    ).toBeGreaterThan(0)
  })

  it('forced delete of a referenced proxy flags UNKNOWN_GROUP_MEMBER', () => {
    const store = freshStore()
    const target = store.state!.entries.proxies.find(
      (item) => String((item.value as Record<string, unknown>).name) === '美国自营',
    )
    expect(target).toBeDefined()
    const result = store.deleteEntry('proxies', target!.id, true)
    expect(result.deleted).toBe(true)
    const issues = [
      ...store.validation.errors,
      ...store.validation.warnings,
    ]
    expect(
      issues.some((issue) => issue.code === 'UNKNOWN_GROUP_MEMBER'),
    ).toBe(true)
  })
})
