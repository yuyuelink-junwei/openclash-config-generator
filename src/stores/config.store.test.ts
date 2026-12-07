import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useConfigStore } from './config.store'
const TEMPLATE = [
  'mixed-port: 7890',
  'allow-lan: false',
  'proxies:',
  '  - name: node-a',
  '    type: ss',
  '    server: a.example.com',
  '    port: 443',
  '    cipher: aes-128-gcm',
  '    password: secret',
  'proxy-groups:',
  '  # main group',
  '  - name: GLOBAL',
  '    type: select',
  '    proxies: [node-a, DIRECT]',
  'rules:',
  '  # route rules',
  '  - DOMAIN-SUFFIX,example.com,GLOBAL',
  'dns:',
  '  enable: true',
  '  nameserver:',
  '    - https://1.1.1.1/dns-query',
  'listeners:',
  '   - name: socks-in',
  '     type: socks',
  '     port: 1080',
  '     proxy: GLOBAL',
].join('\n')
describe('config store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })
  it('从模板初始化所有主要配置区块', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE, 'test.yaml')
    expect(store.state?.entries.proxies).toHaveLength(1)
    expect(store.state?.entries['proxy-groups']).toHaveLength(1)
    expect(store.state?.entries.rules).toHaveLength(1)
    expect(store.state?.entries.listeners).toHaveLength(1)
    expect(store.state?.dns.value.enable).toBe(true)
  })
  it('新增节点后 YAML 预览同步更新', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    store.addEntry('proxies', {
      name: 'node-b',
      type: 'ss',
      server: 'b.example.com',
      port: 443,
      cipher: 'aes-128-gcm',
      password: 'secret-b',
    })
    expect(store.generatedYaml).toContain('name: node-b')
    expect(store.generatedYaml).toContain('name: node-a')
  })
  it('编辑已有节点后 YAML 预览同步更新', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    const node = store.state!.entries.proxies[0]
    store.updateEntry('proxies', node.id, {
      ...node.value,
      server: 'changed.example.com',
    })
    expect(store.generatedYaml).toContain(
      'server: changed.example.com',
    )
    expect(store.generatedYaml).not.toContain(
      'server: a.example.com',
    )
  })
  it('删除被引用节点时先返回引用,不直接删除', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    const node = store.state!.entries.proxies[0]
    const result = store.deleteEntry('proxies', node.id)
    expect(result.deleted).toBe(false)
    expect(result.references.length).toBeGreaterThan(0)
    expect(store.state!.entries.proxies).toHaveLength(1)
  })
  it('确认后允许强制删除被引用节点', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    const node = store.state!.entries.proxies[0]
    const result = store.deleteEntry('proxies', node.id, true)
    expect(result.deleted).toBe(true)
    expect(store.state!.entries.proxies).toHaveLength(0)
  })
  it('修改规则后 YAML 预览同步更新', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    const rule = store.state!.entries.rules[0]
    store.updateEntry(
      'rules',
      rule.id,
      'DOMAIN-SUFFIX,example.org,DIRECT',
    )
    expect(store.generatedYaml).toContain(
      'DOMAIN-SUFFIX,example.org,DIRECT',
    )
  })
  it('修改 DNS 字段后保留其他 DNS 字段', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    store.updateDns({
      ...store.state!.dns.value,
      enable: false,
    })
    expect(store.generatedYaml).toContain('enable: false')
    expect(store.generatedYaml).toContain('https://1.1.1.1/dns-query')
  })
  it('JSON 导出和导入可以恢复编辑状态', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    store.addEntry('rules', 'DOMAIN,example.org,DIRECT')
    const exported = store.exportJson()
    const secondStore = useConfigStore()
    secondStore.importJson(exported)
    expect(secondStore.state?.entries.rules).toHaveLength(2)
    expect(secondStore.generatedYaml).toContain(
      'DOMAIN,example.org,DIRECT',
    )
  })
  it('localStorage 保存后可以恢复状态', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    store.addEntry('rules', 'DOMAIN,example.org,DIRECT')
    store.saveLocal()
    const secondStore = useConfigStore()
    const restored = secondStore.restoreLocal()
    expect(restored).toBe(true)
    expect(secondStore.state?.entries.rules).toHaveLength(2)
  })
  it('排序会反映到 YAML 规则顺序', () => {
    const store = useConfigStore()
    store.initializeFromSource(TEMPLATE)
    store.addEntry('rules', 'DOMAIN,second.example,DIRECT')
    store.addEntry('rules', 'DOMAIN,third.example,DIRECT')
    const rules = store.state!.entries.rules
    store.moveEntry('rules', rules[2].id, 0)
    const yamlText = store.generatedYaml
    const thirdIndex = yamlText.indexOf('DOMAIN,third.example,DIRECT')
    const firstIndex = yamlText.indexOf('DOMAIN-SUFFIX,example.com,GLOBAL')
    expect(thirdIndex).toBeLessThan(firstIndex)
  })
})
