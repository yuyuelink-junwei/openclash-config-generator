import { toRaw } from 'vue'
import type {
  ConfigSection,
  EditableEntry,
} from '../../core/schema'
function deepToRaw<T>(value: T): T {
  const raw = toRaw(value)
  if (Array.isArray(raw)) {
    return raw.map((item) => deepToRaw(item)) as T
  }
  if (raw !== null && typeof raw === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(
      raw as Record<string, unknown>,
    )) {
      out[key] = deepToRaw(item)
    }
    return out as T
  }
  return raw
}
export function cloneValue<T>(value: T): T {
  return structuredClone(deepToRaw(value))
}
export function makeBlankValue(
  section: ConfigSection,
): unknown {
  switch (section) {
    case 'proxies':
      return {
        name: '新节点',
        type: 'ss',
        server: '127.0.0.1',
        port: 443,
        cipher: 'aes-128-gcm',
        password: '',
      }
    case 'proxy-groups':
      return {
        name: '新代理组',
        type: 'select',
        proxies: ['DIRECT'],
      }
    case 'rules':
      return 'DOMAIN-SUFFIX,example.com,DIRECT'
    case 'listeners':
      return {
        name: 'new-listener',
        type: 'socks',
        port: 1080,
        listen: '127.0.0.1',
        proxy: 'DIRECT',
      }
  }
}
export function formatEntryValue(value: unknown): string {
  return JSON.stringify(value, null, 2)
}
export function parseEntryValue<T>(source: string): T {
  return JSON.parse(source) as T
}
export function getEntryLabel<T>(
  entry: EditableEntry<T>,
): string {
  if (typeof entry.value === 'string') {
    return entry.value
  }
  if (
    entry.value &&
    typeof entry.value === 'object' &&
    'name' in entry.value
  ) {
    return String(
      (entry.value as Record<string, unknown>).name,
    )
  }
  return entry.id
}
