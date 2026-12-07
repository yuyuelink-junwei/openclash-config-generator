import yaml from 'js-yaml'
import type { RawProxyNode } from '../../core/schema'
import { parseShareLink } from '../proxies/proxy-parser'
import {
  decodeSubscriptionContent,
} from './subscription-decoder'
import type {
  ParsedSubscriptionNode,
  SubscriptionFormat,
  SubscriptionParseResult,
  SubscriptionParseWarning,
} from './subscription-types'
const SUPPORTED_PROTOCOLS = new Set([
  'ss',
  'vmess',
  'vless',
  'trojan',
  'hysteria2',
  'hy2',
])
function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  )
}
function getProtocolFromShareLink(line: string): string {
  const match = line.trim().match(/^([a-z0-9+.-]+):\/\//i)
  return match?.[1]?.toLowerCase() ?? ''
}
function getNodeName(
  value: Record<string, unknown>,
  fallback: string,
): string {
  if (
    typeof value.name === 'string' &&
    value.name.trim().length > 0
  ) {
    return value.name.trim()
  }
  return fallback
}
function normalizeYamlProxyNode(
  value: unknown,
  index: number,
  warnings: SubscriptionParseWarning[],
): ParsedSubscriptionNode | null {
  if (!isRecord(value)) {
    warnings.push({
      code: 'INVALID_PROXY_NODE',
      message: `YAML proxies 第 ${index + 1} 项不是对象,已跳过`,
      line: index + 1,
    })
    return null
  }
  if (
    typeof value.name !== 'string' ||
    value.name.trim().length === 0
  ) {
    warnings.push({
      code: 'INVALID_PROXY_NODE',
      message: `YAML proxies 第 ${index + 1} 项缺少有效 name,已跳过`,
      line: index + 1,
    })
    return null
  }
  if (
    typeof value.type !== 'string' ||
    value.type.trim().length === 0
  ) {
    warnings.push({
      code: 'INVALID_PROXY_NODE',
      message: `节点「${value.name}」缺少 type,已跳过`,
      line: index + 1,
    })
    return null
  }
  const protocol = value.type.toLowerCase()
const node = structuredClone(value) as RawProxyNode
  return {
    node,
    sourceFormat: 'clash-yaml',
    sourceLine: index + 1,
    originalName: getNodeName(value, `node-${index + 1}`),
    protocol,
    isUnknownProtocol: !SUPPORTED_PROTOCOLS.has(protocol),
  }
}
function parseClashYaml(
  content: string,
): {
  nodes: ParsedSubscriptionNode[]
  warnings: SubscriptionParseWarning[]
} {
  const warnings: SubscriptionParseWarning[] = []
  const parsed = yaml.load(content, {
    schema: yaml.DEFAULT_SCHEMA,
  })
  if (!isRecord(parsed)) {
    warnings.push({
      code: 'YAML_PARSE_FAILED',
      message: '订阅 YAML 根节点必须是对象',
    })
    return {
      nodes: [],
      warnings,
    }
  }
  if (!Array.isArray(parsed.proxies)) {
    warnings.push({
      code: 'YAML_PROXIES_MISSING',
      message: 'YAML 内容中没有 proxies 数组',
    })
    return {
      nodes: [],
      warnings,
    }
  }
  const nodes = parsed.proxies
    .map((value, index) =>
      normalizeYamlProxyNode(value, index, warnings),
    )
    .filter(
      (value): value is ParsedSubscriptionNode => value !== null,
    )
  return {
    nodes,
    warnings,
  }
}
function parseShareLinks(
  content: string,
): {
  nodes: ParsedSubscriptionNode[]
  warnings: SubscriptionParseWarning[]
} {
  const nodes: ParsedSubscriptionNode[] = []
  const warnings: SubscriptionParseWarning[] = []
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  lines.forEach((line, index) => {
    const protocol = getProtocolFromShareLink(line)
    if (!protocol) {
      return
    }
    if (!SUPPORTED_PROTOCOLS.has(protocol)) {
      warnings.push({
        code: 'UNSUPPORTED_SHARE_LINK',
        message: `第 ${index + 1} 行协议「${protocol}」不在当前支持列表中,分享链接无
法转换为节点对象`,
        line: index + 1,
        sourceText: line,
      })
      return
    }
    try {
      const parsed = parseShareLink(line)
      const node = structuredClone(
        parsed,
      ) as unknown as RawProxyNode
      if (
        typeof node.name !== 'string' ||
        node.name.trim().length === 0
      ) {
        node.name = `${protocol}-${index + 1}`
      }
      if (typeof node.type !== 'string') {
        node.type = protocol === 'hy2' ? 'hysteria2' : protocol
      }
      nodes.push({
        node,
        sourceFormat: 'share-link',
        sourceLine: index + 1,
        originalName: node.name,
        protocol,
        isUnknownProtocol: false,
      })
    } catch (error) {
      warnings.push({
        code: 'INVALID_SHARE_LINK',
        message: `第 ${index + 1} 行分享链接解析失败:${
          error instanceof Error ? error.message : '未知错误'
        }`,
        line: index + 1,
        sourceText: line,
      })
    }
  })
  return {
    nodes,
    warnings,
  }
}
function detectFormat(
  content: string,
  requestedFormat: SubscriptionFormat,
): 'clash-yaml' | 'share-links' {
  if (requestedFormat === 'clash-yaml') {
    return 'clash-yaml'
  }
  if (requestedFormat === 'share-links') {
    return 'share-links'
  }
  const trimmed = content.trim()
  if (
    /^proxies:\s*(?:#.*)?$/m.test(trimmed) ||
    /^proxy-groups:\s*(?:#.*)?$/m.test(trimmed) ||
    /^rules:\s*(?:#.*)?$/m.test(trimmed) ||
    trimmed.startsWith('---')
  ) {
    return 'clash-yaml'
  }
  try {
    const parsed = yaml.load(trimmed)
    if (
      isRecord(parsed) &&
      Array.isArray(parsed.proxies)
    ) {
      return 'clash-yaml'
    }
  } catch {
}
  return 'share-links'
}
export function parseSubscriptionContent(
  input: string,
  requestedFormat: SubscriptionFormat = 'auto',
): SubscriptionParseResult {
  const decoded = decodeSubscriptionContent(input)
  const warnings: SubscriptionParseWarning[] = []
  if (!decoded.content) {
    return {
      format: 'share-links',
      nodes: [],
      warnings: [{
        code: 'EMPTY_CONTENT',
        message: '订阅内容为空',
      }],
      decodedContent: '',
    }
  }
  const detectedFormat = detectFormat(
    decoded.content,
    requestedFormat === 'base64' ? 'auto' : requestedFormat,
  )
  if (detectedFormat === 'clash-yaml') {
    const parsed = parseClashYaml(decoded.content)
    return {
      format: decoded.wasBase64 ? 'base64' : 'clash-yaml',
      nodes: parsed.nodes,
      warnings: parsed.warnings,
      decodedContent: decoded.content,
    }
  }
  const parsed = parseShareLinks(decoded.content)
  warnings.push(...parsed.warnings)
  return {
    format: decoded.wasBase64 ? 'base64' : 'share-links',
    nodes: parsed.nodes,
    warnings,
    decodedContent: decoded.content,
  }
}
