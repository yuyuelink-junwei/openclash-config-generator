import { describe, expect, it } from 'vitest'
import type { DnsConfig } from '../../core/schema'
import {
  applyDnsEditorValues,
  applyDnsPreset,
  createDnsEditorValues,
  DNS_PRESETS,
  DnsConfigError,
  getDnsPreset,
  parseDnsArrayText,
  parseNameserverPolicy,
  serializeDnsConfig,
} from './dns-service'
import type { DnsEditorValues } from './dns-types'
function createTemplateDns(): DnsConfig {
  return {
    enable: true,
    ipv6: false,
    'enhanced-mode': 'fake-ip',
    'fake-ip-range': '198.18.0.1/16',
    'default-nameserver': [
      '223.5.5.5',
      '119.29.29.29',
    ],
    'proxy-server-nameserver': [
      'https://223.5.5.5/dns-query',
      'https://doh.pub/dns-query',
    ],
    nameserver: [
      'https://1.1.1.1/dns-query',
      'https://8.8.8.8/dns-query',
      'https://dns.google/dns-query',
    ],
    'nameserver-policy': {
      'rule-set:cn-domain,private-domain': [
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ],
    },
    'direct-nameserver': [
      'https://223.5.5.5/dns-query',
      'https://doh.pub/dns-query',
    ],
    'direct-nameserver-follow-policy': false,
    'fake-ip-filter': [
      '*.lan',
      '*.local',
      '*.localhost',
      '*.test',
      'localhost.ptlogin2.qq.com',
      '+.stun.*.*',
    ],
    'respect-rules': true,
    'use-hosts': true,
  }
}
function createEditorValues(): DnsEditorValues {
  return {
    enhancedMode: 'fake-ip',
    arrays: {
      'default-nameserver': '223.5.5.5\n119.29.29.29',
      'proxy-server-nameserver':
        'https://223.5.5.5/dns-query\nhttps://doh.pub/dns-query',
      nameserver:
        'https://1.1.1.1/dns-query\nhttps://8.8.8.8/dns-query',
      fallback: '',
      'direct-nameserver':
        'https://223.5.5.5/dns-query\nhttps://doh.pub/dns-query',
      'fake-ip-filter': '*.lan\n*.local',
    },
    nameserverPolicyText: [
      "'rule-set:cn-domain,private-domain':",
      '  - https://223.5.5.5/dns-query',
      '  - https://doh.pub/dns-query',
    ].join('\n'),
  }
}
describe('dns-service', () => {
  describe('createDnsEditorValues', () => {
    it('应该读取模板的 fake-ip 模式', () => {
      const editor = createDnsEditorValues(createTemplateDns())
      expect(editor.enhancedMode).toBe('fake-ip')
    })
    it('应该读取 redir-host 模式', () => {
      const dns = createTemplateDns()
      dns['enhanced-mode'] = 'redir-host'
      const editor = createDnsEditorValues(dns)
      expect(editor.enhancedMode).toBe('redir-host')
    })
    it('应该将模板中的四项核心上游数组映射为多行文本', () => {
      const editor = createDnsEditorValues(createTemplateDns())
      expect(editor.arrays['default-nameserver']).toBe(
        '223.5.5.5\n119.29.29.29',
      )
      expect(editor.arrays['proxy-server-nameserver']).toBe(
        'https://223.5.5.5/dns-query\nhttps://doh.pub/dns-query',
      )
      expect(editor.arrays.nameserver).toBe(
        'https://1.1.1.1/dns-query\nhttps://8.8.8.8/dns-query\nhttps://dns.google/dns-query',
      )
      expect(editor.arrays['direct-nameserver']).toBe(
        'https://223.5.5.5/dns-query\nhttps://doh.pub/dns-query',
      )
    })
    it('应该读取 fake-ip-filter 数组', () => {
      const editor = createDnsEditorValues(createTemplateDns())
      expect(editor.arrays['fake-ip-filter']).toBe(
'*.lan\n*.local\n*.localhost\n*.test\nlocalhost.ptlogin2.qq.com\n+.stun.*.*',
      )
    })
    it('应该读取 nameserver-policy 映射', () => {
      const editor = createDnsEditorValues(createTemplateDns())
      expect(editor.nameserverPolicyText).toContain(
        'rule-set:cn-domain,private-domain:',
      )
      expect(editor.nameserverPolicyText).toContain(
        'https://223.5.5.5/dns-query',
      )
    })
    it('没有 fallback 时应该显示空文本', () => {
      const editor = createDnsEditorValues(createTemplateDns())
      expect(editor.arrays.fallback).toBe('')
    })
    it('不应该修改原 DNS 对象', () => {
      const dns = createTemplateDns()
      const before = serializeDnsConfig(dns)
      createDnsEditorValues(dns)
      expect(serializeDnsConfig(dns)).toBe(before)
    })
  })
  describe('parseDnsArrayText', () => {
    it('应该逐行解析数组', () => {
      expect(
        parseDnsArrayText(
          '223.5.5.5\n119.29.29.29',
        ),
      ).toEqual([
        '223.5.5.5',
        '119.29.29.29',
      ])
    })
    it('应该忽略空行', () => {
      expect(
        parseDnsArrayText(
          '223.5.5.5\n\n119.29.29.29\n',
        ),
      ).toEqual([
        '223.5.5.5',
        '119.29.29.29',
      ])
    })
    it('应该去除每行首尾空白', () => {
      expect(
        parseDnsArrayText(
          ' 223.5.5.5 \n 119.29.29.29 ',
        ),
      ).toEqual([
        '223.5.5.5',
        '119.29.29.29',
      ])
    })
    it('空文本应该返回空数组', () => {
      expect(parseDnsArrayText('')).toEqual([])
      expect(parseDnsArrayText(' \n \n')).toEqual([])
    })
    it('应该保留域名匹配表达式', () => {
      expect(
        parseDnsArrayText(
          '*.lan\n+.stun.*.*\nlocalhost.ptlogin2.qq.com',
        ),
      ).toEqual([
        '*.lan',
        '+.stun.*.*',
        'localhost.ptlogin2.qq.com',
      ])
    })
  })
  describe('parseNameserverPolicy', () => {
    it('应该解析字符串数组映射', () => {
      const result = parseNameserverPolicy(`
'geosite:cn':
  - https://223.5.5.5/dns-query
  - https://doh.pub/dns-query
`)
      expect(result).toEqual({
        'geosite:cn': [
          'https://223.5.5.5/dns-query',
          'https://doh.pub/dns-query',
        ],
      })
    })
    it('应该解析字符串值映射', () => {
      const result = parseNameserverPolicy(`
'www.example.com': 1.1.1.1
`)
      expect(result).toEqual({
        'www.example.com': '1.1.1.1',
      })
    })
    it('应该支持多个不同策略键', () => {
      const result = parseNameserverPolicy(`
'geosite:cn':
  - https://223.5.5.5/dns-query
'geosite:private':
  - https://doh.pub/dns-query
'www.example.com': 1.1.1.1
`)
      expect(Object.keys(result)).toEqual([
        'geosite:cn',
        'geosite:private',
        'www.example.com',
      ])
    })
    it('空文本应该返回空对象', () => {
      expect(parseNameserverPolicy('')).toEqual({})
      expect(parseNameserverPolicy('  \n')).toEqual({})
    })
    it('非映射根节点应该报错', () => {
      expect(() => {
        parseNameserverPolicy(`
- https://223.5.5.5/dns-query
- https://doh.pub/dns-query
`)
      }).toThrowError(DnsConfigError)
    })
    it('字符串根节点应该报错', () => {
      expect(() => {
        parseNameserverPolicy('https://223.5.5.5/dns-query')
      }).toThrowError(
        'nameserver-policy 必须是 YAML 映射对象。',
      )
    })
    it('无效 YAML 应该报错', () => {
      expect(() => {
        parseNameserverPolicy(`
'geosite:cn':
  - https://223.5.5.5/dns-query
    invalid-indent:
`)
      }).toThrowError(DnsConfigError)
    })
    it('映射值为数字时应该报错', () => {
      expect(() => {
        parseNameserverPolicy(`
'geosite:cn': 123
`)
      }).toThrowError(
        'nameserver-policy 的「geosite:cn」必须是字符串或字符串数组。',
      )
    })
    it('映射值为对象时应该报错', () => {
      expect(() => {
        parseNameserverPolicy(`
'geosite:cn':
  server: 1.1.1.1
`)
      }).toThrowError(DnsConfigError)
    })
    it('数组中含非字符串时应该报错', () => {
      expect(() => {
        parseNameserverPolicy(`
'geosite:cn':
  - 1.1.1.1
  - 123
`)
      }).toThrowError(DnsConfigError)
    })
  })
  describe('applyDnsEditorValues', () => {
    it('应该将编辑器数组写回 DNS 数组字段', () => {
      const original = createTemplateDns()
      const updated = applyDnsEditorValues(
        original,
        createEditorValues(),
      )
      expect(updated['default-nameserver']).toEqual([
        '223.5.5.5',
        '119.29.29.29',
      ])
      expect(updated['proxy-server-nameserver']).toEqual([
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ])
      expect(updated.nameserver).toEqual([
        'https://1.1.1.1/dns-query',
        'https://8.8.8.8/dns-query',
      ])
      expect(updated.fallback).toEqual([])
      expect(updated['direct-nameserver']).toEqual([
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ])
      expect(updated['fake-ip-filter']).toEqual([
        '*.lan',
        '*.local',
      ])
    })
    it('应该支持切换到 redir-host', () => {
      const original = createTemplateDns()
      const editor = createEditorValues()
      editor.enhancedMode = 'redir-host'
      const updated = applyDnsEditorValues(original, editor)
      expect(updated['enhanced-mode']).toBe('redir-host')
    })
    it('应该支持切换回 fake-ip', () => {
      const original = createTemplateDns()
      original['enhanced-mode'] = 'redir-host'
      const editor = createEditorValues()
      editor.enhancedMode = 'fake-ip'
      const updated = applyDnsEditorValues(original, editor)
      expect(updated['enhanced-mode']).toBe('fake-ip')
    })
    it('应该保留模板中未编辑的 DNS 字段', () => {
      const original = createTemplateDns()
      const updated = applyDnsEditorValues(
        original,
        createEditorValues(),
      )
      expect(updated.enable).toBe(true)
      expect(updated.ipv6).toBe(false)
      expect(updated['fake-ip-range']).toBe('198.18.0.1/16')
      expect(updated['direct-nameserver-follow-policy']).toBe(false)
      expect(updated['respect-rules']).toBe(true)
      expect(updated['use-hosts']).toBe(true)
    })
    it('不应该修改原始 DNS 对象', () => {
      const original = createTemplateDns()
      const before = serializeDnsConfig(original)
      applyDnsEditorValues(original, createEditorValues())
      expect(serializeDnsConfig(original)).toBe(before)
    })
    it('nameserver-policy 无效时应该拒绝生成更新对象', () => {
      const original = createTemplateDns()
      const editor = createEditorValues()
      editor.nameserverPolicyText = '- invalid-root'
      expect(() => {
        applyDnsEditorValues(original, editor)
      }).toThrowError(DnsConfigError)
      expect(original['enhanced-mode']).toBe('fake-ip')
    })
  })
  describe('DNS presets', () => {
    it('应该提供修正版模板预设', () => {
      const preset = getDnsPreset('template')
      expect(preset).toBeDefined()
      expect(preset?.values['default-nameserver']).toEqual([
        '223.5.5.5',
        '119.29.29.29',
      ])
      expect(preset?.values['proxy-server-nameserver']).toEqual([
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ])
      expect(preset?.values.nameserver).toEqual([
        'https://1.1.1.1/dns-query',
        'https://8.8.8.8/dns-query',
        'https://dns.google/dns-query',
      ])
      expect(preset?.values['direct-nameserver']).toEqual([
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ])
    })
    it('应该提供 Cloudflare、Google 和国内 DNS 预设', () => {
      expect(DNS_PRESETS.map((preset) => preset.id)).toEqual([
        'template',
        'cloudflare',
        'google',
        'alidns',
      ])
    })
    it('应用模板预设时应该更新预设字段', () => {
      const original = createTemplateDns()
      original.nameserver = ['9.9.9.9']
      const updated = applyDnsPreset(original, 'template')
      expect(updated.nameserver).toEqual([
        'https://1.1.1.1/dns-query',
        'https://8.8.8.8/dns-query',
        'https://dns.google/dns-query',
      ])
    })
    it('应用预设时应该保留预设未列出的字段', () => {
      const original = createTemplateDns()
      original['fake-ip-range'] = '198.18.0.1/16'
      original['respect-rules'] = true
      original['direct-nameserver-follow-policy'] = false
      const updated = applyDnsPreset(original, 'cloudflare')
      expect(updated['fake-ip-range']).toBe('198.18.0.1/16')
      expect(updated['respect-rules']).toBe(true)
      expect(updated['direct-nameserver-follow-policy']).toBe(false)
      expect(updated['nameserver-policy']).toEqual(
        original['nameserver-policy'],
      )
      expect(updated['fake-ip-filter']).toEqual(
        original['fake-ip-filter'],
      )
    })
    it('应用 Google 预设时应该写入 Google DoH 上游', () => {
      const updated = applyDnsPreset(
        createTemplateDns(),
        'google',
      )
      expect(updated.nameserver).toEqual([
        'https://dns.google/dns-query',
        'https://8.8.8.8/dns-query',
        'https://8.8.4.4/dns-query',
      ])
    })
    it('应用国内 DNS 预设时应该写入阿里和 DNSPod 上游', () => {
      const updated = applyDnsPreset(
        createTemplateDns(),
        'alidns',
      )
      expect(updated.nameserver).toEqual([
        'https://dns.alidns.com/dns-query',
        'https://doh.pub/dns-query',
      ])
    })
    it('应用预设不应该修改原始 DNS 对象', () => {
      const original = createTemplateDns()
      const before = serializeDnsConfig(original)
      applyDnsPreset(original, 'cloudflare')
      expect(serializeDnsConfig(original)).toBe(before)
    })
    it('未知预设应该抛出错误', () => {
      expect(() => {
        applyDnsPreset(
          createTemplateDns(),
          'unknown' as never,
        )
      }).toThrowError(DnsConfigError)
    })
  })
})
