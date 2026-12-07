import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import yaml from 'js-yaml'
import { useConfigStore } from '../src/stores/config.store'
import { parseShareLink } from '../src/modules/proxies/proxy-parser'

describe('Application smoke tests', () => {
  const templateSource = `
mixed-port: 7890
allow-lan: true
proxies:
  - name: Existing
    type: ss
    server: example.com
    port: 443
proxy-groups:
  - name: GLOBAL
    type: select
    proxies:
      - Existing
rules:
  - MATCH,GLOBAL
`
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  function initStore() {
    const store = useConfigStore()
    store.initializeFromSource(templateSource, 'smoke.yaml')
    return store
  }
  it('initializes from template source', () => {
    const store = initStore()
    expect(store.isInitialized).toBe(true)
    expect(store.proxyCount).toBe(1)
    expect(store.groupCount).toBe(1)
  })
  it('parses a proxy share link', () => {
    const node = parseShareLink('trojan://password@example.com:443#Smoke')
    expect(node.name).toBe('Smoke')
  })
  it('generates valid YAML with an added proxy', () => {
    const store = initStore()
    store.addProxy(parseShareLink('trojan://password@example.com:443#Smoke'))
    const parsed = yaml.load(store.generatedYaml) as {
      proxies: Array<{ name: string }>
    }
    expect(parsed.proxies.some((proxy) => proxy.name === 'Smoke')).toBe(true)
  })
  it('keeps existing template proxy', () => {
    const store = initStore()
    store.addProxy(parseShareLink('trojan://password@example.com:443#Smoke'))
    const parsed = yaml.load(store.generatedYaml) as {
      proxies: Array<{ name: string }>
    }
    expect(parsed.proxies.some((proxy) => proxy.name === 'Existing')).toBe(true)
  })
  it('does not modify template when nothing is edited', () => {
    const store = initStore()
    expect(store.generatedYaml).toBe(templateSource)
  })
})
