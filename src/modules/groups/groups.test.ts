import { describe, expect, it } from 'vitest'
import {
  createProxyGroupConfig,
  createProxyGroupDraft,
  createProxyGroupReferences,
  getProxyGroupTypeLabel,
  mergeProxyGroupConfig,
  validateProxyGroups,
} from './group-service'
import {
  DEFAULT_PROXY_GROUP_DRAFT,
} from './group-types'
describe('group-service', () => {
  describe('createProxyGroupDraft', () => {
    it('将 select 代理组转换为编辑表单', () => {
      expect(
        createProxyGroupDraft({
          name: '节点选择',
          type: 'select',
          proxies: ['DIRECT', '香港节点'],
          use: ['airport'],
          filter: '香港|HK',
          'exclude-filter': '过期|剩余',
          lazy: true,
          hidden: false,
        }),
      ).toEqual({
        name: '节点选择',
        type: 'select',
        proxies: ['DIRECT', '香港节点'],
        use: ['airport'],
        filter: '香港|HK',
        excludeFilter: '过期|剩余',
        url: '',
        interval: '300',
        timeout: '5000',
        tolerance: '50',
        lazy: true,
        maxFailedTimes: '5',
        strategy: 'consistent-hashing',
        disableUdp: false,
        expectedStatus: '',
        defaultSelected: '',
        emptyFallback: '',
        hidden: false,
      })
    })
    it('将 url-test 参数转换为表单', () => {
      const result = createProxyGroupDraft({
        name: '自动测速',
        type: 'url-test',
        proxies: ['节点 A', '节点 B'],
        url: 'https://www.gstatic.com/generate_204',
        interval: 300,
        timeout: 5000,
        tolerance: 80,
        lazy: false,
        'max-failed-times': 3,
      })
      expect(result.type).toBe('url-test')
      expect(result.interval).toBe('300')
      expect(result.timeout).toBe('5000')
      expect(result.tolerance).toBe('80')
      expect(result.lazy).toBe(false)
      expect(result.maxFailedTimes).toBe('3')
    })
    it('将 load-balance 参数转换为表单', () => {
      const result = createProxyGroupDraft({
        name: '负载均衡',
        type: 'load-balance',
        strategy: 'round-robin',
        url: 'https://www.gstatic.com/generate_204',
        interval: 600,
      })
      expect(result.type).toBe('load-balance')
      expect(result.strategy).toBe('round-robin')
      expect(result.interval).toBe('600')
    })
    it('缺少可选字段时使用默认值', () => {
      expect(
        createProxyGroupDraft({
          name: '手动',
          type: 'select',
        }),
      ).toEqual({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '手动',
        url: '',
      })
    })
    it('非对象输入时抛出错误', () => {
      expect(() =>
        createProxyGroupDraft(null),
      ).toThrow('代理组配置必须是对象')
    })
    it('未知类型回退为 select 表单类型', () => {
      const result = createProxyGroupDraft({
        name: '未知',
        type: 'unknown',
      })
      expect(result.type).toBe('select')
    })
  })
  describe('createProxyGroupConfig', () => {
    it('创建 select 代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '节点选择',
        type: 'select',
        proxies: ['DIRECT', '香港节点'],
      })
      expect(result).toEqual({
        name: '节点选择',
        type: 'select',
        proxies: ['DIRECT', '香港节点'],
      })
    })
    it('创建嵌套代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '业务代理',
        type: 'select',
        proxies: ['自动测速', '故障转移'],
      })
      expect(result.proxies).toEqual([
        '自动测速',
        '故障转移',
      ])
    })
    it('创建包含 provider 和正则筛选的代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '香港节点',
        type: 'select',
        use: ['airport-a', 'airport-b'],
        filter: '(?i)香港|HK',
        excludeFilter: '套餐|过期',
      })
      expect(result).toEqual({
        name: '香港节点',
        type: 'select',
        use: ['airport-a', 'airport-b'],
        filter: '(?i)香港|HK',
        'exclude-filter': '套餐|过期',
      })
    })
    it('去除重复的 proxies 和 use', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '节点选择',
        proxies: ['节点 A', '节点 A', '节点 B'],
        use: ['机场 A', '机场 A'],
      })
      expect(result.proxies).toEqual([
        '节点 A',
        '节点 B',
      ])
      expect(result.use).toEqual(['机场 A'])
    })
    it('创建 url-test 代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '自动测速',
        type: 'url-test',
        proxies: ['节点 A', '节点 B'],
        url: 'https://www.gstatic.com/generate_204',
        interval: '300',
        timeout: '5000',
        tolerance: '80',
        lazy: true,
        maxFailedTimes: '3',
      })
      expect(result).toEqual({
        name: '自动测速',
        type: 'url-test',
        proxies: ['节点 A', '节点 B'],
        url: 'https://www.gstatic.com/generate_204',
        interval: 300,
        timeout: 5000,
        tolerance: 80,
        lazy: true,
        'max-failed-times': 3,
      })
    })
    it('创建 fallback 代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '故障转移',
        type: 'fallback',
        proxies: ['主节点', '备用节点'],
        url: 'https://www.gstatic.com/generate_204',
        interval: '120',
        timeout: '3000',
        maxFailedTimes: '4',
        lazy: false,
      })
      expect(result).toEqual({
        name: '故障转移',
        type: 'fallback',
        proxies: ['主节点', '备用节点'],
        url: 'https://www.gstatic.com/generate_204',
        interval: 120,
        timeout: 3000,
        'max-failed-times': 4,
        lazy: false,
      })
    })
    it('创建 round-robin load-balance 代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '负载均衡',
        type: 'load-balance',
        strategy: 'round-robin',
        proxies: ['节点 A', '节点 B'],
        url: 'https://www.gstatic.com/generate_204',
      })
      expect(result.strategy).toBe('round-robin')
      expect(result.type).toBe('load-balance')
    })
    it('创建 consistent-hashing load-balance 代理组', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '负载均衡',
        type: 'load-balance',
        strategy: 'consistent-hashing',
        url: 'https://www.gstatic.com/generate_204',
      })
      expect(result.strategy).toBe('consistent-hashing')
    })
    it('支持 disable-udp、expected-status、hidden', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '自动测速',
        type: 'url-test',
        url: 'https://www.gstatic.com/generate_204',
        disableUdp: true,
        expectedStatus: '200-204',
        hidden: true,
      })
      expect(result['disable-udp']).toBe(true)
      expect(result['expected-status']).toBe('200-204')
      expect(result.hidden).toBe(true)
    })
    it('支持 default-selected 和 empty-fallback', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '手动选择',
        type: 'select',
        proxies: ['节点 A', '节点 B'],
        defaultSelected: '节点 B',
        emptyFallback: 'DIRECT',
      })
      expect(result['default-selected']).toBe('节点 B')
      expect(result['empty-fallback']).toBe('DIRECT')
    })
    it('拒绝空代理组名称', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: ' ',
        }),
      ).toThrow('代理组名称不能为空')
    })
    it('拒绝无效 filter 正则', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '香港',
          filter: '[',
        }),
      ).toThrow('filter 不是有效的正则表达式')
    })
    it('拒绝无效 exclude-filter 正则', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '香港',
          excludeFilter: '[',
        }),
      ).toThrow('exclude-filter 不是有效的正则表达式')
    })
    it('拒绝测速组缺少 URL', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '自动测速',
          type: 'url-test',
          url: '',
        }),
      ).toThrow('必须填写健康检查 URL')
    })
    it('拒绝无效 URL 协议', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '自动测速',
          type: 'url-test',
          url: 'ftp://example.com',
        }),
      ).toThrow(
        '健康检查 URL 必须是有效的 HTTP 或 HTTPS 地址',
      )
    })
    it('拒绝非整数 interval', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '自动测速',
          type: 'url-test',
          interval: '1.5',
        }),
      ).toThrow('interval 必须是整数')
    })
    it('拒绝零 interval', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '自动测速',
          type: 'url-test',
          interval: '0',
        }),
      ).toThrow('interval 必须是正整数')
    })
    it('拒绝零 timeout', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '自动测速',
          type: 'url-test',
          timeout: '0',
        }),
      ).toThrow('timeout 必须是正整数')
    })
    it('允许 tolerance 为 0', () => {
      const result = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '自动测速',
        type: 'url-test',
        tolerance: '0',
      })
      expect(result.tolerance).toBe(0)
    })
    it('拒绝负数 tolerance', () => {
      expect(() =>
        createProxyGroupConfig({
          ...DEFAULT_PROXY_GROUP_DRAFT,
          name: '自动测速',
          type: 'url-test',
          tolerance: '-1',
        }),
      ).toThrow('tolerance 必须是整数')
    })
  })
  describe('mergeProxyGroupConfig', () => {
    it('更新表单字段时保留原配置未知字段', () => {
      const original = {
        name: '香港节点',
        type: 'select',
        proxies: ['节点 A'],
        icon: 'https://example.com/icon.png',
        'custom-field': {
          enabled: true,
        },
      }
      const updated = createProxyGroupConfig({
        ...DEFAULT_PROXY_GROUP_DRAFT,
        name: '香港节点',
        type: 'select',
        proxies: ['节点 B'],
      })
      expect(
        mergeProxyGroupConfig(original, updated),
      ).toEqual({
        name: '香港节点',
        type: 'select',
        proxies: ['节点 B'],
        icon: 'https://example.com/icon.png',
        'custom-field': {
          enabled: true,
        },
      })
    })
  })
  describe('validateProxyGroups', () => {
    it('接受有效代理组和嵌套引用', () => {
      const result = validateProxyGroups(
        [
          {
            name: '自动测速',
            type: 'url-test',
            proxies: ['节点 A', '节点 B'],
            url: 'https://www.gstatic.com/generate_204',
          },
          {
            name: '业务代理',
            type: 'select',
            proxies: ['自动测速', 'DIRECT'],
          },
        ],
        ['节点 A', '节点 B'],
        [],
      )
      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })
    it('接受有效 provider 引用', () => {
      const result = validateProxyGroups(
        [
          {
            name: '香港节点',
            type: 'select',
            use: ['airport-a'],
            filter: '香港|HK',
          },
        ],
        [],
        ['airport-a'],
      )
      expect(result.valid).toBe(true)
    })
    it('检测不存在的代理节点引用', () => {
      const result = validateProxyGroups(
        [
          {
            name: '手动选择',
            type: 'select',
            proxies: ['missing-node'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'MISSING_GROUP_MEMBER',
        ),
      ).toBe(true)
    })
    it('检测不存在的嵌套代理组引用', () => {
      const result = validateProxyGroups(
        [
          {
            name: '业务组',
            type: 'select',
            proxies: ['missing-group'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'MISSING_GROUP_MEMBER',
        ),
      ).toBe(true)
    })
    it('检测不存在的 proxy-provider', () => {
      const result = validateProxyGroups(
        [
          {
            name: '订阅组',
            type: 'select',
            use: ['missing-provider'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'MISSING_PROXY_PROVIDER',
        ),
      ).toBe(true)
    })
    it('检测重复代理组名称', () => {
      const result = validateProxyGroups(
        [
          {
            name: '重复组',
            type: 'select',
          },
          {
            name: '重复组',
            type: 'select',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'DUPLICATE_GROUP_NAME',
        ),
      ).toBe(true)
    })
    it('检测空代理组名称', () => {
      const result = validateProxyGroups(
        [
          {
            name: '',
            type: 'select',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'EMPTY_GROUP_NAME',
        ),
      ).toBe(true)
    })
    it('检测不支持的代理组类型', () => {
      const result = validateProxyGroups(
        [
          {
            name: '旧组',
            type: 'relay',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'INVALID_GROUP_TYPE',
        ),
      ).toBe(true)
    })
    it('检测 filter 正则错误', () => {
      const result = validateProxyGroups(
        [
          {
            name: '香港',
            type: 'select',
            filter: '[',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) => issue.code === 'INVALID_REGEX',
        ),
      ).toBe(true)
    })
    it('检测 exclude-filter 正则错误', () => {
      const result = validateProxyGroups(
        [
          {
            name: '香港',
            type: 'select',
            'exclude-filter': '[',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) => issue.code === 'INVALID_REGEX',
        ),
      ).toBe(true)
    })
    it('检测测速组缺少 URL', () => {
      const result = validateProxyGroups(
        [
          {
            name: '自动测速',
            type: 'url-test',
            proxies: ['节点 A'],
          },
        ],
        ['节点 A'],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'MISSING_HEALTH_CHECK_URL',
        ),
      ).toBe(true)
    })
    it('检测 url-test 的无效 tolerance', () => {
      const result = validateProxyGroups(
        [
          {
            name: '自动测速',
            type: 'url-test',
            url: 'https://www.gstatic.com/generate_204',
            tolerance: -1,
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) => issue.code === 'INVALID_TOLERANCE',
        ),
      ).toBe(true)
    })
    it('检测无效 load-balance strategy', () => {
      const result = validateProxyGroups(
        [
          {
            name: '负载均衡',
            type: 'load-balance',
            url: 'https://www.gstatic.com/generate_204',
            strategy: 'random',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'INVALID_LOAD_BALANCE_STRATEGY',
        ),
      ).toBe(true)
    })
    it('检测两个组之间的循环引用', () => {
      const result = validateProxyGroups(
        [
          {
            name: '组 A',
            type: 'select',
            proxies: ['组 B'],
          },
          {
            name: '组 B',
            type: 'select',
            proxies: ['组 A'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'GROUP_REFERENCE_CYCLE',
        ),
      ).toBe(true)
    })
    it('检测多层嵌套循环引用', () => {
      const result = validateProxyGroups(
        [
          {
            name: '组 A',
            type: 'select',
            proxies: ['组 B'],
          },
          {
            name: '组 B',
            type: 'select',
            proxies: ['组 C'],
          },
          {
            name: '组 C',
            type: 'select',
            proxies: ['组 A'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (issue) =>
            issue.code === 'GROUP_REFERENCE_CYCLE',
        ),
      ).toBe(true)
    })
    it('没有成员时产生警告', () => {
      const result = validateProxyGroups(
        [
          {
            name: '空组',
            type: 'select',
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(true)
      expect(
        result.warnings.some(
          (issue) =>
            issue.code === 'EMPTY_GROUP_MEMBERS',
        ),
      ).toBe(true)
    })
    it('接受内置代理名称 DIRECT 和 REJECT', () => {
      const result = validateProxyGroups(
        [
          {
            name: '手动选择',
            type: 'select',
            proxies: ['DIRECT', 'REJECT'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(true)
    })
    it('接受 COMPATIBLE 内置代理名称', () => {
      const result = validateProxyGroups(
        [
          {
            name: '兼容组',
            type: 'select',
            proxies: ['COMPATIBLE'],
          },
        ],
        [],
        [],
      )
      expect(result.valid).toBe(true)
    })
  })
  describe('createProxyGroupReferences', () => {
    it('建立代理组名称与成员映射', () => {
      const result = createProxyGroupReferences([
        {
          name: '业务组',
          type: 'select',
          proxies: ['自动测速', 'DIRECT'],
        },
        {
          name: '自动测速',
          type: 'url-test',
          proxies: ['节点 A'],
        },
      ])
      expect(result.get('业务组')).toEqual([
        '自动测速',
        'DIRECT',
      ])
      expect(result.get('自动测速')).toEqual([
        '节点 A',
      ])
    })
    it('忽略无效组数据', () => {
      const result = createProxyGroupReferences([
        null,
        {
          type: 'select',
          proxies: ['节点 A'],
        },
      ])
      expect(result.size).toBe(0)
    })
  })
  describe('getProxyGroupTypeLabel', () => {
    it('返回四种代理组中文名称', () => {
      expect(getProxyGroupTypeLabel('select')).toBe('手动选择')
      expect(getProxyGroupTypeLabel('url-test')).toBe('自动测速')
      expect(getProxyGroupTypeLabel('fallback')).toBe('故障转移')
      expect(getProxyGroupTypeLabel('load-balance')).toBe('负载均衡')
    })
  })
})
