import { describe, expect, it } from 'vitest'
import {
  buildSnifferConfig,
  buildWebRtcRules,
  createWebRtcEditorState,
  DEFAULT_HTTP_SNIFF_PORTS,
  DEFAULT_QUIC_SNIFF_PORTS,
  DEFAULT_TLS_SNIFF_PORTS,
  DEFAULT_WEBRTC_EDITOR,
  hasWebRtcRule,
  mergeWebRtcRules,
  parseDomainSuffixLines,
  parsePortLines,
  TEMPLATE_WEBRTC_DOMAIN_REGEX,
  TEMPLATE_WEBRTC_PORTS,
  WebRtcConfigError,
} from './webrtc-service'
import type {
  MihomoSnifferConfig,
  WebRtcEditorState,
} from './webrtc-types'
function createEditor(
  overrides: Partial<WebRtcEditorState> = {},
): WebRtcEditorState {
  return {
    ...structuredClone(DEFAULT_WEBRTC_EDITOR),
    ...overrides,
  }
}
describe('webrtc-service', () => {
  describe('template defaults', () => {
    it('应该使用修正版模板中的 STUN/TURN 正则', () => {
      expect(TEMPLATE_WEBRTC_DOMAIN_REGEX).toBe(
        '(^|\\.)(stun|turn)[0-9]*\\.',
      )
    })
    it('应该使用修正版模板中的三个端口', () => {
      expect(TEMPLATE_WEBRTC_PORTS).toEqual([
        '3478',
        '3479',
        '5349',
      ])
    })
    it('HTTP、TLS、QUIC 应该使用默认嗅探端口', () => {
      expect(DEFAULT_HTTP_SNIFF_PORTS).toEqual([
        '80',
        '8080-8880',
      ])
      expect(DEFAULT_TLS_SNIFF_PORTS).toEqual([
        '443',
        '8443',
      ])
      expect(DEFAULT_QUIC_SNIFF_PORTS).toEqual([
        '443',
        '8443',
      ])
    })
  })
  describe('parsePortLines', () => {
    it('应该解析单个端口', () => {
      expect(parsePortLines('3478\n3479')).toEqual([
        '3478',
        '3479',
      ])
    })
    it('应该解析端口范围', () => {
      expect(parsePortLines('80\n8080-8880')).toEqual([
        '80',
        '8080-8880',
      ])
    })
    it('应该去除空行和首尾空格', () => {
      expect(
        parsePortLines(' 3478 \n\n 3479 \n'),
      ).toEqual([
        '3478',
        '3479',
      ])
    })
    it('应该删除重复端口', () => {
      expect(
        parsePortLines('3478\n3478\n3479'),
      ).toEqual([
        '3478',
        '3479',
      ])
    })
    it('端口不能小于 1', () => {
      expect(() => {
        parsePortLines('0')
      }).toThrowError(WebRtcConfigError)
    })
    it('端口不能大于 65535', () => {
      expect(() => {
        parsePortLines('65536')
      }).toThrowError(WebRtcConfigError)
    })
    it('端口范围起点不能大于终点', () => {
      expect(() => {
        parsePortLines('9000-8000')
      }).toThrowError(WebRtcConfigError)
    })
    it('端口范围不能超出 65535', () => {
      expect(() => {
        parsePortLines('65000-65536')
      }).toThrowError(WebRtcConfigError)
    })
    it('不接受非数字端口', () => {
      expect(() => {
        parsePortLines('abc')
      }).toThrowError(WebRtcConfigError)
    })
    it('不接受多个端口写在同一行', () => {
      expect(() => {
        parsePortLines('3478,3479')
      }).toThrowError(WebRtcConfigError)
    })
  })
  describe('parseDomainSuffixLines', () => {
    it('应该解析普通域名', () => {
      expect(
        parseDomainSuffixLines(
          'stun.example.com\nturn.example.net',
        ),
      ).toEqual([
        'stun.example.com',
        'turn.example.net',
      ])
    })
    it('应该解析通配符域名', () => {
      expect(
        parseDomainSuffixLines(
          '*.stun.example.com\n+.turn.example.net',
        ),
      ).toEqual([
        '*.stun.example.com',
        '+.turn.example.net',
      ])
    })
    it('应该忽略空行', () => {
      expect(
        parseDomainSuffixLines(
          'stun.example.com\n\nturn.example.net\n',
        ),
      ).toEqual([
        'stun.example.com',
        'turn.example.net',
      ])
    })
    it('应该删除重复域名', () => {
      expect(
        parseDomainSuffixLines(
          'stun.example.com\nstun.example.com',
        ),
      ).toEqual([
        'stun.example.com',
      ])
    })
    it('不接受含逗号的域名', () => {
      expect(() => {
        parseDomainSuffixLines('stun.example.com,REJECT')
      }).toThrowError(WebRtcConfigError)
    })
    it('不接受带空格的域名', () => {
      expect(() => {
        parseDomainSuffixLines('stun example.com')
      }).toThrowError(WebRtcConfigError)
    })
  })
  describe('buildWebRtcRules', () => {
    it('应该生成模板中的域名正则规则', () => {
      const result = buildWebRtcRules({
        domainRegex: TEMPLATE_WEBRTC_DOMAIN_REGEX,
        ports: [],
        domainSuffixes: [],
      })
      expect(result.errors).toEqual([])
      expect(result.rules).toEqual([
        'DOMAIN-REGEX,(^|\\.)(stun|turn)[0-9]*\\.,REJECT',
      ])
    })
    it('应该生成模板中的三个端口规则', () => {
      const result = buildWebRtcRules({
        domainRegex: TEMPLATE_WEBRTC_DOMAIN_REGEX,
        ports: TEMPLATE_WEBRTC_PORTS,
        domainSuffixes: [],
      })
      expect(result.rules).toEqual([
        'DOMAIN-REGEX,(^|\\.)(stun|turn)[0-9]*\\.,REJECT',
        'DST-PORT,3478,REJECT',
        'DST-PORT,3479,REJECT',
        'DST-PORT,5349,REJECT',
      ])
    })
    it('应该生成额外域名后缀规则', () => {
      const result = buildWebRtcRules({
        domainRegex: TEMPLATE_WEBRTC_DOMAIN_REGEX,
        ports: [],
        domainSuffixes: [
          '+.stun.example.com',
          'turn.example.net',
        ],
      })
      expect(result.rules).toContain(
        'DOMAIN-SUFFIX,+.stun.example.com,REJECT',
      )
      expect(result.rules).toContain(
        'DOMAIN-SUFFIX,turn.example.net,REJECT',
      )
    })
    it('应该合并规则并去重', () => {
      const result = buildWebRtcRules({
        domainRegex: TEMPLATE_WEBRTC_DOMAIN_REGEX,
        ports: ['3478', '3478'],
        domainSuffixes: [
          'stun.example.com',
          'stun.example.com',
        ],
      })
      expect(result.rules).toEqual([
        'DOMAIN-REGEX,(^|\\.)(stun|turn)[0-9]*\\.,REJECT',
        'DST-PORT,3478,REJECT',
        'DOMAIN-SUFFIX,stun.example.com,REJECT',
      ])
    })
    it('域名正则为空时应该返回错误', () => {
      const result = buildWebRtcRules({
        domainRegex: '',
        ports: [],
        domainSuffixes: [],
      })
      expect(result.errors.length).toBeGreaterThan(0)
      expect(result.rules).toEqual([])
    })
    it('域名正则语法错误时应该返回错误', () => {
      const result = buildWebRtcRules({
        domainRegex: '(stun',
        ports: [],
        domainSuffixes: [],
      })
      expect(result.errors.length).toBeGreaterThan(0)
    })
    it('域名正则包含逗号时应该返回错误', () => {
      const result = buildWebRtcRules({
        domainRegex: 'stun,turn',
        ports: [],
        domainSuffixes: [],
      })
      expect(result.errors).toContain(
        '域名正则不能包含逗号,因为逗号是 mihomo 规则的字段分隔符。',
      )
    })
    it('端口无效时应该返回错误', () => {
      const result = buildWebRtcRules({
        domainRegex: TEMPLATE_WEBRTC_DOMAIN_REGEX,
        ports: ['0'],
        domainSuffixes: [],
      })
      expect(result.errors).toContain(
        '端口格式无效:0',
      )
    })
  })
  describe('mergeWebRtcRules', () => {
    it('应该追加尚不存在的规则', () => {
      const current = [
        'MATCH,贝贝云',
      ]
      const result = mergeWebRtcRules(
        current,
        [
          'DST-PORT,3478,REJECT',
        ],
      )
      expect(result).toEqual([
        'MATCH,贝贝云',
        'DST-PORT,3478,REJECT',
      ])
    })
    it('不应该重复追加模板已有规则', () => {
      const current = [
        'DOMAIN-REGEX,(^|\\.)(stun|turn)[0-9]*\\.,REJECT',
        'DST-PORT,3478,REJECT',
        'DST-PORT,3479,REJECT',
        'DST-PORT,5349,REJECT',
      ]
      const result = mergeWebRtcRules(
        current,
        [
          'DOMAIN-REGEX,(^|\\.)(stun|turn)[0-9]*\\.,REJECT',
          'DST-PORT,3478,REJECT',
          'DST-PORT,3479,REJECT',
          'DST-PORT,5349,REJECT',
        ],
      )
      expect(result).toEqual(current)
    })
    it('应该保持原规则顺序', () => {
      const current = [
        'RULE-SET,private-domain,DIRECT',
        'MATCH,贝贝云',
      ]
      const result = mergeWebRtcRules(
        current,
        [
          'DST-PORT,3478,REJECT',
          'DST-PORT,3479,REJECT',
        ],
      )
      expect(result.slice(0, 2)).toEqual(current)
    })
    it('应该处理生成规则自身重复', () => {
      const result = mergeWebRtcRules(
        [],
        [
          'DST-PORT,3478,REJECT',
          'DST-PORT,3478,REJECT',
        ],
      )
      expect(result).toEqual([
        'DST-PORT,3478,REJECT',
      ])
    })
  })
  describe('hasWebRtcRule', () => {
    it('规则存在时返回 true', () => {
      expect(
        hasWebRtcRule(
          ['DST-PORT,3478,REJECT'],
          'DST-PORT,3478,REJECT',
        ),
      ).toBe(true)
    })
    it('规则不存在时返回 false', () => {
      expect(
        hasWebRtcRule(
          ['DST-PORT,3478,REJECT'],
          'DST-PORT,3479,REJECT',
        ),
      ).toBe(false)
    })
  })
  describe('buildSnifferConfig', () => {
    it('应该生成 mihomo sniffer 基础结构', () => {
      const result = buildSnifferConfig(
        createEditor(),
      )
      expect(result.enable).toBe(true)
      expect(result['parse-pure-ip']).toBe(true)
      expect(result['force-dns-mapping']).toBe(false)
      expect(result['override-destination']).toBe(false)
      expect(result.sniff.HTTP?.ports).toEqual([
        '80',
        '8080-8880',
      ])
      expect(result.sniff.TLS?.ports).toEqual([
        '443',
        '8443',
      ])
      expect(result.sniff.QUIC?.ports).toEqual([
        '443',
        '8443',
      ])
    })
    it('HTTP 应该支持协议级 override-destination', () => {
      const result = buildSnifferConfig(
        createEditor({
          httpOverrideDestination: true,
          overrideDestination: false,
        }),
      )
      expect(
        result.sniff.HTTP?.['override-destination'],
      ).toBe(true)
      expect(result['override-destination']).toBe(false)
    })
    it('应该支持关闭 HTTP 嗅探', () => {
      const result = buildSnifferConfig(
        createEditor({
          httpSniffEnabled: false,
        }),
      )
      expect(result.sniff.HTTP).toBeUndefined()
      expect(result.sniff.TLS).toBeDefined()
      expect(result.sniff.QUIC).toBeDefined()
    })
    it('应该支持关闭 TLS 嗅探', () => {
      const result = buildSnifferConfig(
        createEditor({
          tlsSniffEnabled: false,
        }),
      )
      expect(result.sniff.TLS).toBeUndefined()
    })
    it('应该支持关闭 QUIC 嗅探', () => {
      const result = buildSnifferConfig(
        createEditor({
          quicSniffEnabled: false,
        }),
      )
      expect(result.sniff.QUIC).toBeUndefined()
    })
    it('应该支持关闭 Sniffer 总开关', () => {
      const result = buildSnifferConfig(
        createEditor({
          snifferEnabled: false,
        }),
      )
      expect(result.enable).toBe(false)
    })
    it('应该保留已有 sniffer 的未知字段', () => {
      const existing = {
        timeout: 100,
        'force-domain': [
          '+.example.com',
        ],
        'skip-domain': [
          '+.push.apple.com',
        ],
        customField: 'keep',
        sniff: {
          HTTP: {
            ports: [80],
            customHttpField: true,
          },
          TLS: {
            ports: [443],
            customTlsField: true,
          },
          customProtocol: {
            ports: [1234],
          },
        },
      }
      const result = buildSnifferConfig(
        createEditor(),
        existing,
      )
      expect(result.timeout).toBe(100)
      expect(result['force-domain']).toEqual([
        '+.example.com',
      ])
      expect(result['skip-domain']).toEqual([
        '+.push.apple.com',
      ])
      expect(result.customField).toBe('keep')
      expect(result.sniff.customProtocol).toEqual({
        ports: [1234],
      })
      expect(result.sniff.HTTP?.customHttpField).toBe(true)
      expect(result.sniff.TLS?.customTlsField).toBe(true)
    })
    it('无效嗅探端口应该抛出错误', () => {
      expect(() => {
        buildSnifferConfig(
          createEditor({
            tlsPortsText: '70000',
          }),
        )
      }).toThrowError(WebRtcConfigError)
    })
  })
  describe('createWebRtcEditorState', () => {
    it('没有已有配置时应该返回模块默认值', () => {
      const result = createWebRtcEditorState()
      expect(result).toEqual(DEFAULT_WEBRTC_EDITOR)
    })
    it('应该从现有 sniffer 读取总开关和选项', () => {
      const existing: MihomoSnifferConfig = {
        enable: true,
        'parse-pure-ip': false,
        'force-dns-mapping': true,
        'override-destination': true,
        sniff: {
          HTTP: {
            ports: [80, '8080-8880'],
            'override-destination': false,
          },
          TLS: {
            ports: [443],
          },
        },
      }
      const result = createWebRtcEditorState(
        existing as unknown as Record<string, unknown>,
      )
      expect(result.snifferEnabled).toBe(true)
      expect(result.parsePureIp).toBe(false)
      expect(result.forceDnsMapping).toBe(true)
      expect(result.overrideDestination).toBe(true)
      expect(result.httpSniffEnabled).toBe(true)
      expect(result.tlsSniffEnabled).toBe(true)
      expect(result.quicSniffEnabled).toBe(false)
      expect(result.httpPortsText).toBe('80\n8080-8880')
      expect(result.tlsPortsText).toBe('443')
      expect(result.httpOverrideDestination).toBe(false)
    })
    it('应该支持从已有配置读取 QUIC', () => {
      const result = createWebRtcEditorState({
        enable: true,
        sniff: {
          QUIC: {
            ports: [443, 8443],
          },
        },
      })
      expect(result.quicSniffEnabled).toBe(true)
      expect(result.quicPortsText).toBe('443\n8443')
    })
  })
})
