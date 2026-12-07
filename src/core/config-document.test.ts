import { describe, expect, it } from 'vitest'
import {
  extractSequenceEntries,
  parseConfigDocument,
} from './config-document'
describe('parseConfigDocument', () => {
  it('识别根级区块,不把嵌套 key 当成根级区块', () => {
    const source = [
      'dns:',
      '  nameserver-policy:',
      '    example.com:',
      '      - https://1.1.1.1/dns-query',
      '  nameserver:',
      '    - https://8.8.8.8/dns-query',
      'proxies:',
      '  - name: node-a',
      '    type: ss',
    ].join('\n')
    const document = parseConfigDocument(source)
    expect(Object.keys(document.sections)).toEqual([
      'dns',
      'proxies',
    ])
    expect(document.sections.dns.raw).toContain('nameserver-policy')
    expect(document.sections.dns.raw).not.toContain('\nproxies:')
  })
  it('解析 YAML 锚点和合并键', () => {
    const source = [
      'proxies:',
      '  - &base',
      '    name: base-node',
      '    type: vless',
      '    server: example.com',
      '    port: 443',
      '  - <<: *base',
      '    name: chained-node',
      '    dialer-proxy: relay',
    ].join('\n')
    const document = parseConfigDocument(source)
    const proxies = document.parsed.proxies as Array<Record<string, unknown>>
    expect(proxies).toHaveLength(2)
    expect(proxies[1].name).toBe('chained-node')
    expect(proxies[1].server).toBe('example.com')
  })
  it('能提取 2 空格缩进的 proxies 条目原文', () => {
    const source = [
      'proxies:',
      '  - name: node-a',
      '    type: ss',
      '    server: a.example.com',
      '    port: 443',
      '  - name: node-b',
      '    type: ss',
      '    server: b.example.com',
      '    port: 443',
      'proxy-groups:',
      '  - name: GLOBAL',
      '    type: select',
      '    proxies: [node-a, node-b]',
    ].join('\n')
    const document = parseConfigDocument(source)
    const entries = extractSequenceEntries<Record<string, unknown>>(
      'proxies',
      document.sections.proxies,
      document.parsed.proxies,
    )
    expect(entries).toHaveLength(2)
    expect(entries[0].raw).toContain('name: node-a')
    expect(entries[0].raw).toContain('server: a.example.com')
    expect(entries[1].raw).toContain('name: node-b')
  })
  it('能提取 3 空格缩进的 listeners 条目', () => {
    const source = [
      'listeners:',
      '   - name: socks-a',
      '     type: socks',
      '     port: 3100',
      '   - name: socks-b',
      '     type: socks',
      '     port: 3200',
      'dns:',
      '  enable: true',
    ].join('\n')
    const document = parseConfigDocument(source)
    const entries = extractSequenceEntries<Record<string, unknown>>(
      'listeners',
      document.sections.listeners,
      document.parsed.listeners,
    )
    expect(entries).toHaveLength(2)
    expect(entries[0].raw).toContain('name: socks-a')
    expect(entries[1].raw).toContain('name: socks-b')
  })
  it('拒绝 YAML 根节点为数组的配置', () => {
    expect(() => parseConfigDocument('- a\n- b')).toThrow(
      '配置文件根节点必须是 YAML mapping',
    )
  })
})
