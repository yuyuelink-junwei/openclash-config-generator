import { describe, expect, it } from 'vitest'
import {
  parseConfigDocument,
  extractSequenceEntries,
} from './config-document'
import {
  patchConfigDocument,
  renderMappingSection,
  renderSequenceSection,
} from './yaml-section-patcher'
describe('yaml-section-patcher', () => {
  it('未修改的区块不被重写', () => {
    const source = [
      '# header comment',
      'proxies:',
      '  - name: node-a # inline comment',
      '    type: ss',
      '    server: a.example.com',
      '    port: 443',
      'proxy-groups:',
      '  - name: GLOBAL',
      '    type: select',
      '    proxies: [node-a]',
      '',
    ].join('\n')
    const document = parseConfigDocument(source)
    const result = patchConfigDocument(document, {})
    expect(result).toBe(source)
  })
  it('新增条目时保留区块前置注释和未修改条目的原始文本', () => {
    const source = [
      'proxies:',
      '  # original node comment',
      '  - name: node-a',
      '    type: ss',
      '    server: a.example.com',
      '    port: 443',
      'proxy-groups:',
      '  - name: GLOBAL',
      '    type: select',
      '    proxies: [node-a]',
    ].join('\n')
    const document = parseConfigDocument(source)
    const entries = extractSequenceEntries<Record<string, unknown>>(
      'proxies',
      document.sections.proxies,
      document.parsed.proxies,
    )
    entries.push({
      id: 'proxies:new:1',
      value: {
        name: 'node-b',
        type: 'ss',
        server: 'b.example.com',
        port: 443,
        cipher: 'aes-128-gcm',
        password: 'secret',
      },
      originalValue: {},
      raw: '',
      originalIndex: -1,
      isNew: true,
    })
    const replacement = renderSequenceSection(
      'proxies',
      entries,
      document.sections.proxies,
    )
    const result = patchConfigDocument(document, {
      proxies: replacement,
    })
    expect(result).toContain('# original node comment')
    expect(result).toContain('name: node-a')
    expect(result).toContain('name: node-b')
    expect(result).toContain('proxy-groups:')
  })
  it('删除列表条目时不改变其他区块', () => {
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
      '    proxies: [node-a]',
    ].join('\n')
    const document = parseConfigDocument(source)
    const entries = extractSequenceEntries<Record<string, unknown>>(
      'proxies',
      document.sections.proxies,
      document.parsed.proxies,
    )
    const remaining = entries.filter(
      (entry) => entry.value.name !== 'node-a',
    )
    const result = patchConfigDocument(document, {
      proxies: renderSequenceSection(
        'proxies',
        remaining,
        document.sections.proxies,
      ),
    })
    expect(result).not.toContain('name: node-a')
    expect(result).toContain('name: node-b')
    expect(result).toContain('proxy-groups:')
    expect(result).toContain('name: GLOBAL')
  })
  it('修改条目时使用新值序列化', () => {
    const source = [
      'rules:',
      '  # rule section note',
      '  - DOMAIN-SUFFIX,example.com,DIRECT',
      '  - MATCH,GLOBAL',
    ].join('\n')
    const document = parseConfigDocument(source)
    const entries = extractSequenceEntries<string>(
      'rules',
      document.sections.rules,
      document.parsed.rules,
    )
    entries[0].value = 'DOMAIN-SUFFIX,example.org,GLOBAL'
    const result = patchConfigDocument(document, {
      rules: renderSequenceSection(
        'rules',
        entries,
        document.sections.rules,
      ),
    })
    expect(result).toContain('# rule section note')
    expect(result).toContain('DOMAIN-SUFFIX,example.org,GLOBAL')
    expect(result).toContain('MATCH,GLOBAL')
    expect(result).not.toContain('DOMAIN-SUFFIX,example.com,DIRECT')
  })
  it('修改 DNS 一个字段时保留其他字段原文和注释', () => {
    const source = [
      'dns:',
      '  enable: true',
      '  # nameserver comment',
      '  nameserver:',
      '    - https://1.1.1.1/dns-query',
      '    - https://8.8.8.8/dns-query',
      '  fake-ip-filter:',
      '    - "*.lan"',
      'proxies: []',
    ].join('\n')
    const document = parseConfigDocument(source)
    const originalDns = document.parsed.dns as Record<string, unknown>
    const updatedDns = {
      ...originalDns,
      enable: false,
    }
    const replacement = renderMappingSection(
      'dns',
      updatedDns,
      originalDns,
      document.sections.dns,
    )
    const result = patchConfigDocument(document, {
      dns: replacement,
    })
    expect(result).toContain('enable: false')
    expect(result).toContain('# nameserver comment')
    expect(result).toContain('https://1.1.1.1/dns-query')
    expect(result).toContain('fake-ip-filter:')
    expect(result).toContain('proxies: []')
  })
})
