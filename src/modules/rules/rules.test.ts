import { describe, expect, it } from 'vitest'
import {
  createRuleDraft,
  createRuleProviderConfig,
  createRuleProviderDraft,
  getRuleProviderReferences,
  parseRule,
  serializeRule,
  validateRuleProvider,
  validateRuleProviderMap,
  validateRuleString,
  validateRules,
} from './rule-service'
import {
  DEFAULT_RULE_DRAFT,
  DEFAULT_RULE_PROVIDER_DRAFT,
} from './rule-types'
describe('rule-service', () => {
  describe('parseRule', () => {
    it('解析 DOMAIN 规则', () => {
      expect(
        parseRule('DOMAIN,example.com,DIRECT'),
      ).toEqual({
        raw: 'DOMAIN,example.com,DIRECT',
        supported: true,
        type: 'DOMAIN',
        value: 'example.com',
        target: 'DIRECT',
        noResolve: false,
      })
    })
    it('解析 DOMAIN-SUFFIX 规则', () => {
      const result = parseRule(
        'DOMAIN-SUFFIX,google.com,Google',
      )
      expect(result.supported).toBe(true)
      expect(result.type).toBe('DOMAIN-SUFFIX')
      expect(result.value).toBe('google.com')
      expect(result.target).toBe('Google')
    })
    it('解析 GEOIP 规则', () => {
      const result = parseRule(
        'GEOIP,CN,DIRECT',
      )
      expect(result.type).toBe('GEOIP')
      expect(result.value).toBe('CN')
      expect(result.target).toBe('DIRECT')
    })
    it('解析 GEOSITE 规则', () => {
      const result = parseRule(
        'GEOSITE,category-ads-all,REJECT',
      )
      expect(result.type).toBe('GEOSITE')
      expect(result.value).toBe('category-ads-all')
      expect(result.target).toBe('REJECT')
    })
    it('解析 IP-CIDR 规则和 no-resolve', () => {
      const result = parseRule(
        'IP-CIDR,192.168.1.0/24,DIRECT,no-resolve',
      )
      expect(result.type).toBe('IP-CIDR')
      expect(result.value).toBe('192.168.1.0/24')
      expect(result.target).toBe('DIRECT')
      expect(result.noResolve).toBe(true)
    })
    it('解析 PROCESS-NAME 规则', () => {
      const result = parseRule(
        'PROCESS-NAME,steam.exe,DIRECT',
      )
      expect(result.type).toBe('PROCESS-NAME')
      expect(result.value).toBe('steam.exe')
      expect(result.target).toBe('DIRECT')
    })
    it('解析 RULE-SET 规则', () => {
      const result = parseRule(
        'RULE-SET,geolocation-!cn,PROXY',
      )
      expect(result.type).toBe('RULE-SET')
      expect(result.value).toBe('geolocation-!cn')
      expect(result.target).toBe('PROXY')
    })
    it('保留不支持的原始规则类型', () => {
      const raw = 'MATCH,漏网之鱼'
      const result = parseRule(raw)
      expect(result).toEqual({
        raw,
        supported: false,
      })
    })
    it('空规则返回错误', () => {
      const result = parseRule('')
      expect(result.supported).toBe(false)
      expect(result.error).toBe('规则内容为空')
    })
    it('缺少规则参数时返回错误', () => {
      const result = parseRule('DOMAIN,example.com')
      expect(result.supported).toBe(true)
      expect(result.error).toContain(
        '至少需要规则值和策略名',
      )
    })
    it('匹配值为空时返回错误', () => {
      const result = parseRule('DOMAIN,,DIRECT')
      expect(result.error).toContain('匹配值不能为空')
    })
    it('策略名为空时返回错误', () => {
      const result = parseRule('DOMAIN,example.com,')
      expect(result.error).toContain('策略名不能为空')
    })
    it('不接受未知规则参数', () => {
      const result = parseRule(
        'DOMAIN,example.com,DIRECT,unknown-option',
      )
      expect(result.error).toContain('不支持的规则参数')
    })
    it('DOMAIN 不接受 no-resolve', () => {
      const result = parseRule(
        'DOMAIN,example.com,DIRECT,no-resolve',
      )
      expect(result.error).toContain(
        'DOMAIN 不支持 no-resolve',
      )
    })
  })
  describe('serializeRule', () => {
    it('序列化 DOMAIN 规则', () => {
      expect(
        serializeRule({
          type: 'DOMAIN',
          value: 'example.com',
          target: 'DIRECT',
          noResolve: false,
        }),
      ).toBe('DOMAIN,example.com,DIRECT')
    })
    it('序列化 DOMAIN-SUFFIX 规则', () => {
      expect(
        serializeRule({
          type: 'DOMAIN-SUFFIX',
          value: 'google.com',
          target: 'Google',
          noResolve: false,
        }),
      ).toBe('DOMAIN-SUFFIX,google.com,Google')
    })
    it('序列化 GEOIP 规则', () => {
      expect(
        serializeRule({
          type: 'GEOIP',
          value: 'CN',
          target: 'DIRECT',
          noResolve: false,
        }),
      ).toBe('GEOIP,CN,DIRECT')
    })
    it('序列化 GEOSITE 规则', () => {
      expect(
        serializeRule({
          type: 'GEOSITE',
          value: 'category-ads-all',
          target: 'REJECT',
          noResolve: false,
        }),
      ).toBe('GEOSITE,category-ads-all,REJECT')
    })
    it('序列化带 no-resolve 的 IP-CIDR 规则', () => {
      expect(
        serializeRule({
          type: 'IP-CIDR',
          value: '192.168.1.0/24',
          target: 'DIRECT',
          noResolve: true,
        }),
      ).toBe(
        'IP-CIDR,192.168.1.0/24,DIRECT,no-resolve',
      )
    })
    it('序列化 PROCESS-NAME 规则', () => {
      expect(
        serializeRule({
          type: 'PROCESS-NAME',
          value: 'steam.exe',
          target: 'DIRECT',
          noResolve: false,
        }),
      ).toBe('PROCESS-NAME,steam.exe,DIRECT')
    })
    it('序列化 RULE-SET 规则', () => {
      expect(
        serializeRule({
          type: 'RULE-SET',
          value: 'geolocation-!cn',
          target: 'PROXY',
          noResolve: true,
        }),
      ).toBe(
        'RULE-SET,geolocation-!cn,PROXY,no-resolve',
      )
    })
    it('拒绝空匹配值', () => {
      expect(() =>
        serializeRule({
          ...DEFAULT_RULE_DRAFT,
          value: ' ',
        }),
      ).toThrow('规则匹配值不能为空')
    })
    it('拒绝空策略名', () => {
      expect(() =>
        serializeRule({
          ...DEFAULT_RULE_DRAFT,
          target: '',
        }),
      ).toThrow('规则策略名不能为空')
    })
    it('拒绝匹配值中的英文逗号', () => {
      expect(() =>
        serializeRule({
          ...DEFAULT_RULE_DRAFT,
          value: 'example.com,other.com',
        }),
      ).toThrow('规则匹配值不能包含英文逗号')
    })
    it('拒绝策略名中的英文逗号', () => {
      expect(() =>
        serializeRule({
          ...DEFAULT_RULE_DRAFT,
          target: 'DIRECT,REJECT',
        }),
      ).toThrow('规则策略名不能包含英文逗号')
    })
    it('拒绝不支持 no-resolve 的规则类型', () => {
      expect(() =>
        serializeRule({
          type: 'DOMAIN',
          value: 'example.com',
          target: 'DIRECT',
          noResolve: true,
        }),
      ).toThrow('DOMAIN 规则不支持 no-resolve')
    })
  })
  describe('createRuleDraft', () => {
    it('从已解析规则生成编辑表单数据', () => {
      const parsed = parseRule(
        'IP-CIDR,192.168.1.0/24,DIRECT,no-resolve',
      )
      expect(createRuleDraft(parsed)).toEqual({
        type: 'IP-CIDR',
        value: '192.168.1.0/24',
        target: 'DIRECT',
        noResolve: true,
      })
    })
    it('拒绝不支持的规则', () => {
      expect(() =>
        createRuleDraft(parseRule('MATCH,DIRECT')),
      ).toThrow('无法将该规则转换为编辑表单')
    })
    it('拒绝格式错误的规则', () => {
      expect(() =>
        createRuleDraft(
          parseRule('DOMAIN,example.com'),
        ),
      ).toThrow('至少需要规则值和策略名')
    })
  })
  describe('validateRuleString', () => {
    it('有效规则不产生错误', () => {
      expect(
        validateRuleString(
          'DOMAIN-SUFFIX,example.com,DIRECT',
        ),
      ).toEqual([])
    })
    it('不支持的原始规则类型不产生编辑器错误', () => {
      expect(
        validateRuleString('MATCH,漏网之鱼'),
      ).toEqual([])
    })
    it('格式错误的支持类型产生错误', () => {
      const result = validateRuleString(
        'DOMAIN,example.com',
      )
      expect(result).toHaveLength(1)
      expect(result[0].code).toBe('INVALID_RULE')
    })
  })
  describe('validateRules', () => {
    it('验证有效规则列表', () => {
      const result = validateRules(
        [
          'DOMAIN,example.com,DIRECT',
          'DOMAIN-SUFFIX,google.com,Google',
          'GEOIP,CN,DIRECT',
          'GEOSITE,category-ads-all,REJECT',
          'IP-CIDR,192.168.1.0/24,DIRECT,no-resolve',
          'PROCESS-NAME,steam.exe,DIRECT',
          'RULE-SET,geolocation-!cn,PROXY',
        ],
        {
          'geolocation-!cn': {
            type: 'http',
            behavior: 'domain',
          },
        },
      )
      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })
    it('不因未知规则类型而删除或报错', () => {
      const result = validateRules(
        [
          'MATCH,漏网之鱼',
          'DOMAIN,example.com,DIRECT',
        ],
        {},
      )
      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })
    it('检测空规则', () => {
      const result = validateRules(
        [
          'DOMAIN,example.com,DIRECT',
          '',
        ],
        {},
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (item) => item.code === 'EMPTY_RULE',
        ),
      ).toBe(true)
    })
    it('检测格式错误的支持类型规则', () => {
      const result = validateRules(
        ['DOMAIN,example.com'],
        {},
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (item) => item.code === 'INVALID_RULE',
        ),
      ).toBe(true)
    })
    it('检测 RULE-SET 引用了不存在的规则集', () => {
      const result = validateRules(
        ['RULE-SET,missing-provider,PROXY'],
        {},
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (item) =>
            item.code === 'MISSING_RULE_PROVIDER',
        ),
      ).toBe(true)
    })
    it('规则集存在时不报引用错误', () => {
      const result = validateRules(
        ['RULE-SET,known-provider,PROXY'],
        {
          'known-provider': {
            type: 'http',
            behavior: 'classical',
          },
        },
      )
      expect(
        result.errors.some(
          (item) =>
            item.code === 'MISSING_RULE_PROVIDER',
        ),
      ).toBe(false)
    })
    it('重复规则产生警告但不判定为无效', () => {
      const result = validateRules(
        [
          'DOMAIN,example.com,DIRECT',
          'DOMAIN,example.com,DIRECT',
        ],
        {},
      )
      expect(result.valid).toBe(true)
      expect(
        result.warnings.some(
          (item) => item.code === 'DUPLICATE_RULE',
        ),
      ).toBe(true)
    })
  })
  describe('rule-provider validation', () => {
    it('接受有效 HTTP 规则集', () => {
      const result = validateRuleProvider(
        'example',
        {
          type: 'http',
          behavior: 'classical',
          format: 'yaml',
          url: 'https://example.com/rules.yaml',
          path: './rule-providers/example.yaml',
          interval: 86400,
        },
      )
      expect(result).toEqual([])
    })
    it('接受有效 File 规则集', () => {
      const result = validateRuleProvider(
        'local',
        {
          type: 'file',
          behavior: 'domain',
          format: 'yaml',
          path: './rule-providers/local.yaml',
        },
      )
      expect(result).toEqual([])
    })
    it('接受有效 Inline 规则集基础定义', () => {
      const result = validateRuleProvider(
        'inline',
        {
          type: 'inline',
          behavior: 'classical',
        },
      )
      expect(result).toEqual([])
    })
    it('拒绝空规则集名称', () => {
      const result = validateRuleProvider('', {
        type: 'http',
        behavior: 'classical',
      })
      expect(result[0].code).toBe('EMPTY_PROVIDER_NAME')
    })
    it('拒绝非对象规则集配置', () => {
      const result = validateRuleProvider(
        'broken',
        'invalid',
      )
      expect(result[0].code).toBe(
        'INVALID_PROVIDER_CONFIG',
      )
    })
    it('拒绝未知 provider type', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'remote',
          behavior: 'classical',
        },
      )
      expect(
        result.some(
          (item) => item.code === 'INVALID_PROVIDER_TYPE',
        ),
      ).toBe(true)
    })
    it('拒绝未知 behavior', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'http',
          behavior: 'unknown',
          url: 'https://example.com/rules.yaml',
          path: './rules.yaml',
        },
      )
      expect(
        result.some(
          (item) =>
            item.code === 'INVALID_PROVIDER_BEHAVIOR',
        ),
      ).toBe(true)
    })
    it('拒绝缺少 HTTP URL', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'http',
          behavior: 'classical',
          path: './rules.yaml',
        },
      )
      expect(
        result.some(
          (item) => item.code === 'MISSING_PROVIDER_URL',
        ),
      ).toBe(true)
    })
    it('拒绝缺少 HTTP path', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'http',
          behavior: 'classical',
          url: 'https://example.com/rules.yaml',
        },
      )
      expect(
        result.some(
          (item) => item.code === 'MISSING_PROVIDER_PATH',
        ),
      ).toBe(true)
    })
    it('拒绝非正整数 interval', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'http',
          behavior: 'classical',
          url: 'https://example.com/rules.yaml',
          path: './rules.yaml',
          interval: 0,
        },
      )
      expect(
        result.some(
          (item) =>
            item.code === 'INVALID_PROVIDER_INTERVAL',
        ),
      ).toBe(true)
    })
    it('拒绝缺少 File path', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'file',
          behavior: 'domain',
        },
      )
      expect(
        result.some(
          (item) => item.code === 'MISSING_PROVIDER_PATH',
        ),
      ).toBe(true)
    })
    it('拒绝未知 format', () => {
      const result = validateRuleProvider(
        'broken',
        {
          type: 'file',
          behavior: 'domain',
          format: 'json',
          path: './rules.json',
        },
      )
      expect(
        result.some(
          (item) => item.code === 'INVALID_PROVIDER_FORMAT',
        ),
      ).toBe(true)
    })
  })
  describe('validateRuleProviderMap', () => {
    it('验证有效规则集映射', () => {
      const result = validateRuleProviderMap({
        example: {
          type: 'http',
          behavior: 'classical',
          url: 'https://example.com/rules.yaml',
          path: './rules.yaml',
          interval: 86400,
        },
        local: {
          type: 'file',
          behavior: 'domain',
          path: './local.yaml',
        },
      })
      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })
    it('检测映射中的无效规则集', () => {
      const result = validateRuleProviderMap({
        broken: {
          type: 'http',
          behavior: 'unknown',
        },
      })
      expect(result.valid).toBe(false)
      expect(result.errors.length).toBeGreaterThan(0)
    })
  })
  describe('createRuleProviderConfig', () => {
    it('创建 HTTP 规则集配置', () => {
      const result = createRuleProviderConfig({
        ...DEFAULT_RULE_PROVIDER_DRAFT,
        name: 'geolocation-!cn',
        type: 'http',
        behavior: 'domain',
        format: 'yaml',
        url: 'https://example.com/rules.yaml',
        path: './rule-providers/geolocation.yaml',
        interval: '86400',
        proxy: 'PROXY',
      })
      expect(result).toEqual({
        type: 'http',
        behavior: 'domain',
        url: 'https://example.com/rules.yaml',
        path: './rule-providers/geolocation.yaml',
        interval: 86400,
        format: 'yaml',
        proxy: 'PROXY',
      })
    })
    it('创建 File 规则集配置', () => {
      const result = createRuleProviderConfig({
        ...DEFAULT_RULE_PROVIDER_DRAFT,
        name: 'local-rules',
        type: 'file',
        behavior: 'classical',
        path: './rule-providers/local.yaml',
      })
      expect(result).toEqual({
        type: 'file',
        behavior: 'classical',
        path: './rule-providers/local.yaml',
        format: 'yaml',
      })
    })
    it('创建 Inline 规则集配置', () => {
      const result = createRuleProviderConfig({
        ...DEFAULT_RULE_PROVIDER_DRAFT,
        name: 'inline-rules',
        type: 'inline',
        behavior: 'classical',
      })
      expect(result).toEqual({
        type: 'inline',
        behavior: 'classical',
        format: 'yaml',
      })
    })
    it('拒绝空名称', () => {
      expect(() =>
        createRuleProviderConfig({
          ...DEFAULT_RULE_PROVIDER_DRAFT,
          name: '',
        }),
      ).toThrow('规则集名称不能为空')
    })
    it('拒绝缺少 HTTP URL', () => {
      expect(() =>
        createRuleProviderConfig({
          ...DEFAULT_RULE_PROVIDER_DRAFT,
          name: 'example',
          url: '',
        }),
      ).toThrow('HTTP 规则集必须填写 URL')
    })
    it('拒绝缺少 HTTP path', () => {
      expect(() =>
        createRuleProviderConfig({
          ...DEFAULT_RULE_PROVIDER_DRAFT,
          name: 'example',
          url: 'https://example.com/rules.yaml',
          path: '',
        }),
      ).toThrow('HTTP 规则集必须填写本地 path')
    })
    it('拒绝无效 HTTP interval', () => {
      expect(() =>
        createRuleProviderConfig({
          ...DEFAULT_RULE_PROVIDER_DRAFT,
          name: 'example',
          url: 'https://example.com/rules.yaml',
          path: './rules.yaml',
          interval: '0',
        }),
      ).toThrow('interval 必须是正整数')
    })
    it('拒绝缺少 File path', () => {
      expect(() =>
        createRuleProviderConfig({
          ...DEFAULT_RULE_PROVIDER_DRAFT,
          name: 'local',
          type: 'file',
          path: '',
        }),
      ).toThrow('File 规则集必须填写 path')
    })
  })
  describe('createRuleProviderDraft', () => {
    it('将 HTTP 规则集配置转换为表单数据', () => {
      expect(
        createRuleProviderDraft('example', {
          type: 'http',
          behavior: 'classical',
          format: 'yaml',
          url: 'https://example.com/rules.yaml',
          path: './rules.yaml',
          interval: 3600,
          proxy: 'PROXY',
        }),
      ).toEqual({
        name: 'example',
        type: 'http',
        behavior: 'classical',
        format: 'yaml',
        url: 'https://example.com/rules.yaml',
        path: './rules.yaml',
        interval: '3600',
        proxy: 'PROXY',
      })
    })
    it('对缺失字段使用默认值', () => {
      expect(
        createRuleProviderDraft('example', {}),
      ).toEqual({
        name: 'example',
        type: 'http',
        behavior: 'classical',
        format: 'yaml',
        url: '',
        path: '',
        interval: '86400',
        proxy: '',
      })
    })
  })
  describe('getRuleProviderReferences', () => {
    const rules = [
      'RULE-SET,ads,REJECT',
      'DOMAIN,example.com,DIRECT',
      'RULE-SET,ads,REJECT',
      'RULE-SET,private,DIRECT',
    ]
    it('返回规则集被引用的规则索引', () => {
      expect(
        getRuleProviderReferences(rules, 'ads'),
      ).toEqual([0, 2])
    })
    it('未被引用时返回空数组', () => {
      expect(
        getRuleProviderReferences(rules, 'missing'),
      ).toEqual([])
    })
  })
})
