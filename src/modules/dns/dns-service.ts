import { dump, load } from 'js-yaml'
import { toRaw } from 'vue'

// The manager passes the reactive store value in as `original`;
// structuredClone throws DataCloneError on reactive proxies.
function deepToRaw<T>(value: T): T {
  const raw = toRaw(value)
  if (Array.isArray(raw)) {
    return raw.map((item) => deepToRaw(item)) as T
  }
  if (raw !== null && typeof raw === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(raw as Record<string, unknown>)) {
      out[key] = deepToRaw(item)
    }
    return out as T
  }
  return raw
}

import type { DnsConfig } from '../../core/schema'
import type {
  DnsArrayField,
  DnsEditorValues,
  DnsEnhancedMode,
  DnsPreset,
  DnsPresetId,
} from './dns-types'
export const DNS_ARRAY_FIELDS: DnsArrayField[] = [
  'default-nameserver',
  'proxy-server-nameserver',
  'nameserver',
  'fallback',
  'direct-nameserver',
  'fake-ip-filter',
]
export const DNS_PRESETS: DnsPreset[] = [
  {
    id: 'template',
    name: '修正版模板',
    description: '使用当前修正版模板中的 DNS 上游与国内域名策略。',
    values: {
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
      'fake-ip-filter': [
        '*.lan',
        '*.local',
        '*.localhost',
        '*.test',
        'localhost.ptlogin2.qq.com',
        '+.stun.*.*',
        '+.stun.*.*.*',
        '+.stun.*.*.*.*',
        'lens.l.google.com',
        '*.srv.nintendo.net',
        '+.stun.playstation.net',
        'xbox.*.*.microsoft.com',
        '*.*.xboxlive.com',
        '+.msftncsi.com',
        '+.msftconnecttest.com',
        '*.ys7.com',
        'ys7.com',
        '*.ezvizlife.com',
        'ezvizlife.com',
        '+.mi.com',
        '+.xiaomi.com',
        '+.miwifi.com',
        '+.xiaomi.net',
        '+.xiaomi.cn',
      ],
    },
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare DoH',
    description: '使用 Cloudflare DNS 作为默认上游。',
    values: {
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
        'https://1.0.0.1/dns-query',
      ],
      fallback: [],
      'direct-nameserver': [
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ],
    },
  },
  {
    id: 'google',
    name: 'Google DoH',
    description: '使用 Google Public DNS 作为默认上游。',
    values: {
      'default-nameserver': [
        '223.5.5.5',
        '119.29.29.29',
      ],
      'proxy-server-nameserver': [
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ],
      nameserver: [
        'https://dns.google/dns-query',
        'https://8.8.8.8/dns-query',
        'https://8.8.4.4/dns-query',
      ],
      fallback: [],
      'direct-nameserver': [
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ],
    },
  },
  {
    id: 'alidns',
    name: '国内 DNS',
    description: '使用阿里 DoH 和 DNSPod DoH 作为默认上游。',
    values: {
      'default-nameserver': [
        '223.5.5.5',
        '119.29.29.29',
      ],
      'proxy-server-nameserver': [
        'https://223.5.5.5/dns-query',
        'https://doh.pub/dns-query',
      ],
      nameserver: [
        'https://dns.alidns.com/dns-query',
        'https://doh.pub/dns-query',
      ],
      fallback: [],
      'direct-nameserver': [
        'https://dns.alidns.com/dns-query',
        'https://doh.pub/dns-query',
      ],
    },
  },
]
const ARRAY_FIELD_SET = new Set<string>(DNS_ARRAY_FIELDS)
export class DnsConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DnsConfigError'
  }
}
function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object'
    && value !== null
    && !Array.isArray(value)
  )
}
function readArrayField(
  dns: DnsConfig,
  field: DnsArrayField,
): string[] {
  const value = dns[field]
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter(
    (item): item is string => typeof item === 'string',
  )
}
function getEnhancedMode(value: unknown): DnsEnhancedMode {
  return value === 'redir-host' ? 'redir-host' : 'fake-ip'
}
function formatArray(values: string[]): string {
  return values.join('\n')
}
export function createDnsEditorValues(
  dns: DnsConfig,
): DnsEditorValues {
  const arrays = {} as Record<DnsArrayField, string>
  for (const field of DNS_ARRAY_FIELDS) {
    arrays[field] = formatArray(readArrayField(dns, field))
  }
  const policy = dns['nameserver-policy']
  return {
    enhancedMode: getEnhancedMode(dns['enhanced-mode']),
    arrays,
    nameserverPolicyText: dump(
      isRecord(policy) ? policy : {},
      {
        lineWidth: -1,
        noRefs: true,
        sortKeys: false,
      },
    ).trimEnd(),
  }
}
export function parseDnsArrayText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => line.trim())
}
export function parseNameserverPolicy(
  text: string,
): Record<string, string | string[]> {
  if (!text.trim()) {
    return {}
  }
  let parsed: unknown
  try {
    parsed = load(text)
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : 'YAML 解析失败。'
    throw new DnsConfigError(
      `nameserver-policy YAML 格式错误:${message}`,
    )
  }
  if (!isRecord(parsed)) {
    throw new DnsConfigError(
      'nameserver-policy 必须是 YAML 映射对象。',
    )
  }
  const result: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === 'string') {
      result[key] = value
      continue
    }
    if (
      Array.isArray(value)
      && value.every((item) => typeof item === 'string')
    ) {
      result[key] = value
      continue
    }
    throw new DnsConfigError(
      `nameserver-policy 的「${key}」必须是字符串或字符串数组。`,
    )
  }
  return result
}
export function applyDnsEditorValues(
  original: DnsConfig,
  editor: DnsEditorValues,
): DnsConfig {
  const updated: DnsConfig = {
    ...structuredClone(deepToRaw(original)),
    'enhanced-mode': editor.enhancedMode,
  }
  for (const field of DNS_ARRAY_FIELDS) {
    updated[field] = parseDnsArrayText(editor.arrays[field])
  }
  updated['nameserver-policy'] = parseNameserverPolicy(
    editor.nameserverPolicyText,
  )
  return updated
}
export function applyDnsPreset(
  original: DnsConfig,
  presetId: DnsPresetId,
): DnsConfig {
  const preset = DNS_PRESETS.find(
    (item) => item.id === presetId,
  )
  if (!preset) {
    throw new DnsConfigError(
      `不存在 DNS 预设:${presetId}`,
    )
  }
  const updated = structuredClone(deepToRaw(original))
  for (const [key, value] of Object.entries(preset.values)) {
    if (!ARRAY_FIELD_SET.has(key) && key !== 'nameserver-policy') {
      continue
    }
    updated[key] = structuredClone(value) as never
  }
  return updated
}
export function getDnsPreset(
  presetId: DnsPresetId,
): DnsPreset | undefined {
  return DNS_PRESETS.find(
    (preset) => preset.id === presetId,
  )
}
export function serializeDnsConfig(
  dns: DnsConfig,
): string {
  return JSON.stringify(dns, null, 2)
}
