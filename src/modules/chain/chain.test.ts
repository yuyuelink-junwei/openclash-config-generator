import { describe, expect, it } from 'vitest'
import type {
  EditableEntry,
  RawProxyNode,
} from '../../core/schema'
import {
  applyDialerProxy,
  ChainProxyError,
  getChainRelationships,
  removeDialerProxy,
  validateChainConfiguration,
} from './chain-service'
function createEntry(
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
): EditableEntry<RawProxyNode> {
  const value: RawProxyNode = {
    name,
    type: 'ss',
    server: `${name.toLowerCase()}.example.com`,
    port: 443,
    cipher: 'aes-128-gcm',
    password: 'test-password',
    ...extra,
  }
  return {
    id,
    value,
    originalValue: structuredClone(value),
    raw: '',
    originalIndex: 0,
    isNew: true,
  }
}
describe('chain-service', () => {
  describe('applyDialerProxy', () => {
    it('应该在落地节点上设置入口节点名称', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing'),
      ]
      const updated = applyDialerProxy(
        entries,
        'landing-id',
        'entry-id',
      )
      expect(updated.name).toBe('US-Landing')
      expect(updated['dialer-proxy']).toBe('HK-Entry')
      expect(entries[1].value['dialer-proxy']).toBeUndefined()
    })
    it('应该保留落地节点的其他字段', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing', {
          uuid: 'landing-uuid',
          tls: true,
          network: 'ws',
          'ws-opts': {
            path: '/custom-path',
            headers: {
              Host: 'cdn.example.com',
            },
          },
          'custom-unknown-field': {
            enabled: true,
            values: [1, 2, 3],
          },
        }),
      ]
      const updated = applyDialerProxy(
        entries,
        'landing-id',
        'entry-id',
      )
      expect(updated.uuid).toBe('landing-uuid')
      expect(updated.tls).toBe(true)
      expect(updated.network).toBe('ws')
      expect(updated['ws-opts']).toEqual({
        path: '/custom-path',
        headers: {
          Host: 'cdn.example.com',
        },
      })
      expect(updated['custom-unknown-field']).toEqual({
        enabled: true,
        values: [1, 2, 3],
      })
      expect(updated['dialer-proxy']).toBe('HK-Entry')
    })
    it('不应该允许入口节点和落地节点相同', () => {
      const entries = [
        createEntry('same-id', 'HK-Node'),
      ]
      expect(() => {
        applyDialerProxy(entries, 'same-id', 'same-id')
      }).toThrowError(ChainProxyError)
      try {
        applyDialerProxy(entries, 'same-id', 'same-id')
      } catch (error) {
        expect(error).toMatchObject({
          code: 'SAME_NODE',
        })
      }
    })
    it('落地节点不存在时应该报错', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
      ]
      expect(() => {
        applyDialerProxy(
          entries,
          'missing-landing',
          'entry-id',
        )
      }).toThrowError(
        expect.objectContaining({
          code: 'LANDING_NOT_FOUND',
        }),
      )
    })
    it('入口节点不存在时应该报错', () => {
      const entries = [
        createEntry('landing-id', 'US-Landing'),
      ]
      expect(() => {
        applyDialerProxy(
          entries,
          'landing-id',
          'missing-entry',
        )
      }).toThrowError(
        expect.objectContaining({
          code: 'ENTRY_NOT_FOUND',
        }),
      )
    })
    it('节点名称重复时应该拒绝设置链路', () => {
      const entries = [
        createEntry('entry-1', 'HK-Entry'),
        createEntry('entry-2', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing'),
      ]
      expect(() => {
        applyDialerProxy(
          entries,
          'landing-id',
          'entry-1',
        )
      }).toThrowError(
        expect.objectContaining({
          code: 'DUPLICATE_NODE_NAME',
        }),
      )
    })
    it('不应该静默覆盖落地节点已有的 dialer-proxy', () => {
      const entries = [
        createEntry('entry-1', 'HK-Entry'),
        createEntry('entry-2', 'JP-Entry'),
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': 'HK-Entry',
        }),
      ]
      expect(() => {
        applyDialerProxy(
          entries,
          'landing-id',
          'entry-2',
        )
      }).toThrowError(
        expect.objectContaining({
          code: 'CHAIN_ALREADY_CONFIGURED',
        }),
      )
    })
    it('相同入口节点重复应用时应该保持幂等', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': 'HK-Entry',
        }),
      ]
      const updated = applyDialerProxy(
        entries,
        'landing-id',
        'entry-id',
      )
      expect(updated['dialer-proxy']).toBe('HK-Entry')
    })
    it('不应该创建直接循环', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry', {
          'dialer-proxy': 'US-Landing',
        }),
        createEntry('landing-id', 'US-Landing'),
      ]
      expect(() => {
        applyDialerProxy(
          entries,
          'landing-id',
          'entry-id',
        )
      }).toThrowError(
        expect.objectContaining({
          code: 'CHAIN_CYCLE',
        }),
      )
    })
    it('不应该创建多节点循环', () => {
      const entries = [
        createEntry('entry-a', 'A', {
          'dialer-proxy': 'B',
        }),
        createEntry('entry-b', 'B', {
          'dialer-proxy': 'C',
        }),
        createEntry('landing-c', 'C'),
      ]
      expect(() => {
        applyDialerProxy(
          entries,
          'landing-c',
          'entry-a',
        )
      }).toThrowError(
        expect.objectContaining({
          code: 'CHAIN_CYCLE',
        }),
      )
    })
  })
  describe('removeDialerProxy', () => {
    it('应该只删除 dialer-proxy 字段', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': 'HK-Entry',
          uuid: 'landing-uuid',
          tls: true,
          'custom-field': 'keep-me',
        }),
      ]
      const updated = removeDialerProxy(
        entries,
        'landing-id',
      )
      expect(updated['dialer-proxy']).toBeUndefined()
      expect(updated.uuid).toBe('landing-uuid')
      expect(updated.tls).toBe(true)
      expect(updated['custom-field']).toBe('keep-me')
      expect(entries[1].value['dialer-proxy']).toBe('HK-Entry')
    })
    it('落地节点不存在时应该报错', () => {
      expect(() => {
        removeDialerProxy([], 'missing-id')
      }).toThrowError(
        expect.objectContaining({
          code: 'LANDING_NOT_FOUND',
        }),
      )
    })
  })
  describe('getChainRelationships', () => {
    it('应该识别落地节点上的 dialer-proxy', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': 'HK-Entry',
        }),
      ]
      expect(getChainRelationships(entries)).toEqual([
        {
          landingId: 'landing-id',
          landingName: 'US-Landing',
          entryName: 'HK-Entry',
        },
      ])
    })
    it('没有 dialer-proxy 时应该返回空数组', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing'),
      ]
      expect(getChainRelationships(entries)).toEqual([])
    })
    it('空字符串 dialer-proxy 不应该被识别为链路', () => {
      const entries = [
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': '   ',
        }),
      ]
      expect(getChainRelationships(entries)).toEqual([])
    })
  })
  describe('validateChainConfiguration', () => {
    it('正常链路应该通过检查', () => {
      const entries = [
        createEntry('entry-id', 'HK-Entry'),
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': 'HK-Entry',
        }),
      ]
      expect(validateChainConfiguration(entries)).toEqual({
        valid: true,
        issues: [],
      })
    })
    it('应该检测重复节点名称', () => {
      const entries = [
        createEntry('entry-1', 'HK-Entry'),
        createEntry('entry-2', 'HK-Entry'),
      ]
      const result = validateChainConfiguration(entries)
      expect(result.valid).toBe(false)
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'DUPLICATE_NODE_NAME',
          }),
        ]),
      )
    })
    it('应该检测空节点名称', () => {
      const entries = [
        createEntry('empty-id', '   '),
      ]
      const result = validateChainConfiguration(entries)
      expect(result.valid).toBe(false)
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'EMPTY_NODE_NAME',
          }),
        ]),
      )
    })
    it('应该检测不存在的入口节点引用', () => {
      const entries = [
        createEntry('landing-id', 'US-Landing', {
          'dialer-proxy': 'Missing-Entry',
        }),
      ]
      const result = validateChainConfiguration(entries)
      expect(result.valid).toBe(false)
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'DANGLING_DIALER_PROXY',
          }),
        ]),
      )
    })
    it('应该检测两个节点互相引用形成的循环', () => {
      const entries = [
        createEntry('node-a', 'A', {
          'dialer-proxy': 'B',
        }),
        createEntry('node-b', 'B', {
          'dialer-proxy': 'A',
        }),
      ]
      const result = validateChainConfiguration(entries)
      expect(result.valid).toBe(false)
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'CHAIN_CYCLE',
          }),
        ]),
      )
    })
    it('应该检测三个节点形成的循环', () => {
      const entries = [
        createEntry('node-a', 'A', {
          'dialer-proxy': 'B',
        }),
        createEntry('node-b', 'B', {
          'dialer-proxy': 'C',
        }),
        createEntry('node-c', 'C', {
          'dialer-proxy': 'A',
        }),
      ]
      const result = validateChainConfiguration(entries)
      expect(result.valid).toBe(false)
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'CHAIN_CYCLE',
          }),
        ]),
      )
    })
    it('多个互不相关的链路应该通过检查', () => {
      const entries = [
        createEntry('entry-a', 'Entry-A'),
        createEntry('landing-a', 'Landing-A', {
          'dialer-proxy': 'Entry-A',
        }),
        createEntry('entry-b', 'Entry-B'),
        createEntry('landing-b', 'Landing-B', {
          'dialer-proxy': 'Entry-B',
        }),
      ]
      const result = validateChainConfiguration(entries)
      expect(result.valid).toBe(true)
      expect(result.issues).toEqual([])
    })
  })
})
