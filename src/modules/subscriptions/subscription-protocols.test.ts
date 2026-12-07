import { describe, expect, it } from 'vitest'
import { parseSubscriptionContent } from './subscription-parser'
function encodeBase64Json(value: Record<string, unknown>): string {
  return btoa(JSON.stringify(value))
}
describe('subscription share-link protocol compatibility', () => {
  it('解析 Shadowsocks SIP002 链接', () => {
    const userInfo = btoa('aes-128-gcm:password')
    const link =
      `ss://${userInfo}@ss.example.com:443#ss-test`
    const result = parseSubscriptionContent(
      link,
      'share-links',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.type).toBe('ss')
    expect(result.nodes[0].node.name).toBe('ss-test')
    expect(result.nodes[0].node.server).toBe('ss.example.com')
  })
  it('解析 VMess Base64 JSON 链接', () => {
    const vmess = {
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
    const link = `vmess://${encodeBase64Json(vmess)}`
    const result = parseSubscriptionContent(
      link,
      'share-links',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.type).toBe('vmess')
    expect(result.nodes[0].node.name).toBe('vmess-test')
  })
  it('解析 VLESS 链接', () => {
    const link =
      'vless://11111111-1111-4111-8111-111111111111@vless.example.com:443?type=tcp&security=none#vless-test'
    const result = parseSubscriptionContent(
      link,
      'share-links',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.type).toBe('vless')
    expect(result.nodes[0].node.name).toBe('vless-test')
  })
  it('解析 Trojan 链接', () => {
    const link =
      'trojan://password@trojan.example.com:443?sni=trojan.example.com#trojan-test'
    const result = parseSubscriptionContent(
      link,
      'share-links',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.type).toBe('trojan')
    expect(result.nodes[0].node.name).toBe('trojan-test')
  })
  it('解析 Hysteria2 链接', () => {
    const link =
      'hysteria2://password@hy2.example.com:443?sni=hy2.example.com#hy2-test'
    const result = parseSubscriptionContent(
      link,
      'share-links',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.type).toBe('hysteria2')
    expect(result.nodes[0].node.name).toBe('hy2-test')
  })
  it('解析 hy2 别名链接', () => {
    const link =
      'hy2://password@hy2.example.com:443?sni=hy2.example.com#hy2-alias-test'
    const result = parseSubscriptionContent(
      link,
      'share-links',
    )
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].node.type).toBe('hysteria2')
  })
})
