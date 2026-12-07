import { describe, it, expect } from 'vitest'
import yaml from 'js-yaml'
import { parseShareLink } from './proxy-parser'
import { serializeProxy } from './proxy-serializer'
import type { TrojanProxy, VlessProxy } from '../../core/schema'

describe('Proxy share link parser', () => {
  it('parses VLESS Reality', () => {
    const node = parseShareLink('vless://00000000-0000-0000-0000-000000000000@example.com:443?type=tcp&security=reality&sni=www.apple.com&pbk=PUBLIC_KEY&sid=SHORT_ID&fp=chrome#US') as VlessProxy
    expect(node.type).toBe('vless')
    expect(node.name).toBe('US')
    expect(node.server).toBe('example.com')
    expect(node.port).toBe(443)
    if (node.type === 'vless') {
      expect(node['reality-opts']?.['public-key']).toBe('PUBLIC_KEY')
      expect(node['reality-opts']?.['short-id']).toBe('SHORT_ID')
    }
  })
  it('parses Trojan', () => {
    const node = parseShareLink('trojan://password@example.com:443?sni=example.com#Trojan') as TrojanProxy
    expect(node.type).toBe('trojan')
    expect(node.name).toBe('Trojan')
    expect(node.server).toBe('example.com')
  })
  it('parses Hysteria2', () => {
    const node = parseShareLink('hysteria2://password@example.com:443?sni=example.com&obfs=salamander&obfs-password=test#HY2')
    expect(node.type).toBe('hysteria2')
    expect(node.name).toBe('HY2')
  })
  it('parses VMess JSON Base64', () => {
    const payload = btoa(JSON.stringify({
      ps: 'VMess', add: 'example.com', port: '443',
      id: '00000000-0000-0000-0000-000000000000', aid: '0',
      net: 'ws', path: '/ws', host: 'example.com', tls: 'tls'
    }))
    const node = parseShareLink(`vmess://${payload}`)
    expect(node.type).toBe('vmess')
    expect(node.name).toBe('VMess')
  })
  it('rejects unsupported protocol', () => {
    expect(() => parseShareLink('unknown://example.com')).toThrow('暂不支持')
  })
  it('serializes node to mihomo YAML', () => {
    const node = parseShareLink('trojan://password@example.com:443#Test')
    const output = serializeProxy(node)
    expect(output).toContain('type: trojan')
    expect(output).toContain('server: example.com')
    expect(output).toContain('port: 443')
  })
  it('serialized share-link node has no internal keys and starts with name', () => {
    const node = parseShareLink('vless://00000000-0000-0000-0000-000000000000@example.com:443?type=tcp&security=reality&sni=www.apple.com&pbk=PUBLIC_KEY&sid=SHORT_ID&fp=chrome#US')
    const output = serializeProxy(node)
    expect(output.split('\n')[0]).toBe('- name: US')
    const parsed = yaml.load(output) as Array<Record<string, unknown>>
    expect(parsed).toHaveLength(1)
    expect(parsed[0]).not.toHaveProperty('id')
    expect(parsed[0]).not.toHaveProperty('source')
    expect(parsed[0]).not.toHaveProperty('enabled')
    // template key order: name, type, server, port, uuid, udp, tls,
    // servername, reality-opts, client-fingerprint
    // (this link carries no flow param, so no flow key is expected)
    expect(Object.keys(parsed[0])).toEqual([
      'name', 'type', 'server', 'port', 'uuid', 'udp', 'tls',
      'servername', 'reality-opts', 'client-fingerprint',
    ])
  })
  it('serialized form node follows template key order regardless of input order', () => {
    // buildNode() in ProxyEditor emits keys in form order (name, server,
    // port, udp, type, uuid, ...); the serializer must reorder them.
    const node = {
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
    } as unknown as VlessProxy
    const output = serializeProxy(node)
    expect(output.split('\n')[0]).toBe('- name: FormNode')
    const parsed = yaml.load(output) as Array<Record<string, unknown>>
    expect(Object.keys(parsed[0])).toEqual([
      'name', 'type', 'server', 'port', 'uuid', 'flow', 'udp', 'tls',
      'servername', 'reality-opts', 'client-fingerprint',
    ])
  })
})
