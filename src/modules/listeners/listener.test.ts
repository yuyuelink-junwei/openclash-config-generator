import { describe, expect, it } from 'vitest'
import {
  applyListenerSettings,
  createListenerSettings,
  getListenerArrayText,
  getListenerPortText,
  parseAuthenticationText,
  parseCidrText,
  parseListenerArrayText,
  parseListenerPort,
  parseListenerPortText,
  validateListenerSettings,
} from './listener-service'
describe('listener-service', () => {
  describe('parseListenerPort', () => {
    it('解析有效端口字符串', () => {
      expect(parseListenerPort('7890')).toBe(7890)
    })
    it('解析有效数字端口', () => {
      expect(parseListenerPort(7891)).toBe(7891)
    })
    it('空字符串返回 undefined', () => {
      expect(parseListenerPort('')).toBeUndefined()
    })
    it('null 返回 undefined', () => {
      expect(parseListenerPort(null)).toBeUndefined()
    })
    it('undefined 返回 undefined', () => {
      expect(parseListenerPort(undefined)).toBeUndefined()
    })
    it('拒绝小于 1 的端口', () => {
      expect(() => parseListenerPort('0')).toThrow(
        '监听端口必须在 1 到 65535 之间',
      )
    })
    it('拒绝大于 65535 的端口', () => {
      expect(() => parseListenerPort('65536')).toThrow(
        '监听端口必须在 1 到 65535 之间',
      )
    })
    it('拒绝小数端口', () => {
      expect(() => parseListenerPort('7890.5')).toThrow(
        '监听端口必须是整数',
      )
    })
    it('拒绝非数字字符串', () => {
      expect(() => parseListenerPort('abc')).toThrow(
        '监听端口必须是整数',
      )
    })
  })
  describe('parseListenerPortText', () => {
    it('解析端口输入框内容', () => {
      expect(parseListenerPortText('7890')).toBe(7890)
    })
    it('允许清空端口', () => {
      expect(parseListenerPortText('')).toBeUndefined()
    })
  })
  describe('parseListenerArrayText', () => {
    it('按行解析并去除空白行', () => {
      expect(
        parseListenerArrayText(
          ' 192.168.1.0/24 \n\n127.0.0.1/8\n',
        ),
      ).toEqual([
        '192.168.1.0/24',
        '127.0.0.1/8',
      ])
    })
    it('空内容返回空数组', () => {
      expect(parseListenerArrayText('')).toEqual([])
    })
  })
  describe('parseAuthenticationText', () => {
    it('解析多条用户名密码', () => {
      expect(
        parseAuthenticationText(
          'user1:pass1\nuser2:pass2',
        ),
      ).toEqual([
        'user1:pass1',
        'user2:pass2',
      ])
    })
    it('保留密码中的额外冒号', () => {
      expect(
        parseAuthenticationText('user:pass:with:colon'),
      ).toEqual(['user:pass:with:colon'])
    })
    it('拒绝缺少用户名的认证项', () => {
      expect(() => parseAuthenticationText(':password')).toThrow(
        '认证格式错误',
      )
    })
    it('拒绝缺少密码的认证项', () => {
      expect(() => parseAuthenticationText('username:')).toThrow(
        '认证格式错误',
      )
    })
    it('拒绝没有冒号的认证项', () => {
      expect(() => parseAuthenticationText('username')).toThrow(
        '认证格式错误',
      )
    })
    it('空内容返回空数组', () => {
      expect(parseAuthenticationText('')).toEqual([])
    })
  })
  describe('parseCidrText', () => {
    it('解析 IPv4 和 IPv6 网段文本', () => {
      expect(
        parseCidrText('192.168.1.0/24\n::1/128'),
      ).toEqual([
        '192.168.1.0/24',
        '::1/128',
      ])
    })
  })
  describe('applyListenerSettings', () => {
    it('更新监听字段并保留 general 中其他字段', () => {
      const current = {
        'mixed-port': 7890,
        mode: 'rule',
        ipv6: false,
        'log-level': 'info',
        sniffer: {
          enable: true,
        },
      }
      const result = applyListenerSettings(current, {
        'mixed-port': 7892,
        'allow-lan': true,
        'bind-address': '*',
      })
      expect(result).toEqual({
        'mixed-port': 7892,
        mode: 'rule',
        ipv6: false,
        'log-level': 'info',
        sniffer: {
          enable: true,
        },
        'allow-lan': true,
        'bind-address': '*',
      })
    })
    it('更新认证数组', () => {
      const result = applyListenerSettings(
        {},
        {
          authentication: [
            'user1:pass1',
            'user2:pass2',
          ],
        },
      )
      expect(result.authentication).toEqual([
        'user1:pass1',
        'user2:pass2',
      ])
    })
    it('更新访问控制网段', () => {
      const result = applyListenerSettings(
        {},
        {
          'lan-allowed-ips': ['192.168.1.0/24'],
          'lan-disallowed-ips': ['192.168.1.100/32'],
          'skip-auth-prefixes': ['127.0.0.1/8'],
        },
      )
      expect(result).toEqual({
        'lan-allowed-ips': ['192.168.1.0/24'],
        'lan-disallowed-ips': ['192.168.1.100/32'],
        'skip-auth-prefixes': ['127.0.0.1/8'],
      })
    })
    it('清空端口时删除对应配置项', () => {
      const result = applyListenerSettings(
        {
          'mixed-port': 7890,
          'socks-port': 7891,
        },
        {
          'mixed-port': undefined,
        },
      )
      expect(result).toEqual({
        'socks-port': 7891,
      })
    })
    it('空数组仍然保留为显式空数组', () => {
      const result = applyListenerSettings(
        {
          authentication: ['user:pass'],
        },
        {
          authentication: [],
        },
      )
      expect(result.authentication).toEqual([])
    })
    it('不修改传入的原对象', () => {
      const current = {
        'mixed-port': 7890,
        authentication: ['user:pass'],
      }
      applyListenerSettings(current, {
        'mixed-port': 7892,
        authentication: [],
      })
      expect(current).toEqual({
        'mixed-port': 7890,
        authentication: ['user:pass'],
      })
    })
    it('拒绝非数组认证配置', () => {
      expect(() =>
        applyListenerSettings(
          {},
          {
            authentication: 'user:pass' as unknown as string[],
          },
        ),
      ).toThrow('authentication 必须是数组')
    })
    it('拒绝数组中的非字符串项', () => {
      expect(() =>
        applyListenerSettings(
          {},
          {
            authentication: [123] as unknown as string[],
          },
        ),
      ).toThrow('authentication 中存在非字符串项')
    })
  })
  describe('validateListenerSettings', () => {
    it('接受有效监听配置', () => {
      const result = validateListenerSettings({
        'mixed-port': 7890,
        'socks-port': 7891,
        'allow-lan': false,
        'bind-address': '*',
        authentication: ['user:pass'],
        'lan-allowed-ips': ['192.168.1.0/24'],
        'lan-disallowed-ips': [],
        'skip-auth-prefixes': ['127.0.0.1/8'],
      })
      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })
    it('检测无效端口', () => {
      const result = validateListenerSettings({
        'mixed-port': 70000,
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some((item) => item.code === 'INVALID_PORT'),
      ).toBe(true)
    })
    it('检测重复端口', () => {
      const result = validateListenerSettings({
        'mixed-port': 7890,
        'socks-port': 7890,
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some((item) => item.code === 'DUPLICATE_PORT'),
      ).toBe(true)
    })
    it('检测认证格式错误', () => {
      const result = validateListenerSettings({
        authentication: [
          'valid:password',
          'invalid-entry',
        ],
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (item) => item.code === 'INVALID_AUTHENTICATION',
        ),
      ).toBe(true)
    })
    it('检测无效 IPv4 CIDR', () => {
      const result = validateListenerSettings({
        'lan-allowed-ips': ['192.168.1.0/40'],
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some((item) => item.code === 'INVALID_CIDR'),
      ).toBe(true)
    })
    it('检测无效 IPv6 CIDR 前缀', () => {
      const result = validateListenerSettings({
        'skip-auth-prefixes': ['::1/129'],
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some((item) => item.code === 'INVALID_CIDR'),
      ).toBe(true)
    })
    it('检测非数组访问控制字段', () => {
      const result = validateListenerSettings({
        'lan-allowed-ips': '192.168.1.0/24',
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some((item) => item.code === 'INVALID_ARRAY'),
      ).toBe(true)
    })
    it('允许空认证数组', () => {
      const result = validateListenerSettings({
        authentication: [],
      })
      expect(result.valid).toBe(true)
    })
    it('局域网开启且无认证时给出警告', () => {
      const result = validateListenerSettings({
        'allow-lan': true,
        'bind-address': '*',
        authentication: [],
      })
      expect(result.valid).toBe(true)
      expect(
        result.warnings.some(
          (item) => item.code === 'LAN_WITHOUT_AUTH',
        ),
      ).toBe(true)
    })
    it('局域网开启并绑定 IPv4 回环地址时给出警告', () => {
      const result = validateListenerSettings({
        'allow-lan': true,
        'bind-address': '127.0.0.1',
        authentication: ['user:pass'],
      })
      expect(result.valid).toBe(true)
      expect(
        result.warnings.some(
          (item) => item.code === 'LAN_LOOPBACK_BIND',
        ),
      ).toBe(true)
    })
    it('局域网关闭但绑定所有地址时给出提示', () => {
      const result = validateListenerSettings({
        'allow-lan': false,
        'bind-address': '*',
      })
      expect(result.valid).toBe(true)
      expect(
        result.warnings.some(
          (item) => item.code === 'LAN_DISABLED_BIND_ALL',
        ),
      ).toBe(true)
    })
    it('检测 allow-lan 类型错误', () => {
      const result = validateListenerSettings({
        'allow-lan': 'true',
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (item) => item.code === 'INVALID_ALLOW_LAN',
        ),
      ).toBe(true)
    })
    it('检测 bind-address 类型错误', () => {
      const result = validateListenerSettings({
        'bind-address': 123,
      })
      expect(result.valid).toBe(false)
      expect(
        result.errors.some(
          (item) => item.code === 'INVALID_BIND_ADDRESS',
        ),
      ).toBe(true)
    })
  })
  describe('general 读取辅助函数', () => {
    it('创建监听设置时保留所有 general 字段', () => {
      const general = {
        'mixed-port': 7890,
        ipv6: false,
        'log-level': 'info',
      }
      expect(createListenerSettings(general)).toEqual(general)
    })
    it('读取数组字段为多行文本', () => {
      expect(
        getListenerArrayText(
          {
            authentication: [
              'user1:pass1',
              'user2:pass2',
            ],
          },
          'authentication',
        ),
      ).toBe('user1:pass1\nuser2:pass2')
    })
    it('数组字段不存在时返回空文本', () => {
      expect(
        getListenerArrayText({}, 'authentication'),
      ).toBe('')
    })
    it('读取端口字段为文本', () => {
      expect(
        getListenerPortText(
          {
            'mixed-port': 7890,
          },
          'mixed-port',
        ),
      ).toBe('7890')
    })
    it('端口字段不存在时返回空文本', () => {
      expect(
        getListenerPortText({}, 'mixed-port'),
      ).toBe('')
    })
  })
})
