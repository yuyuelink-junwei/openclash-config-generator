import {
  LISTENER_PORT_KEYS,
  type ListenerArrayKey,
  type ListenerPortKey,
  type ListenerSettings,
  type ListenerSettingsPatch,
  type ListenerValidationIssue,
  type ListenerValidationResult,
} from './listener-types'
export class ListenerConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ListenerConfigError'
  }
}
const PORT_MIN = 1
const PORT_MAX = 65535
const ARRAY_KEYS: ListenerArrayKey[] = [
  'authentication',
  'lan-allowed-ips',
  'lan-disallowed-ips',
  'skip-auth-prefixes',
]
function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}
function normalizeLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}
export function parseListenerArrayText(value: string): string[] {
  return normalizeLines(value)
}
export function parseListenerPort(
  value: string | number | null | undefined,
): number | undefined {
  if (value === '' || value === null || value === undefined) {
    return undefined
  }
  const parsed =
    typeof value === 'number'
      ? value
      : Number(value.trim())
  if (!Number.isInteger(parsed)) {
    throw new ListenerConfigError('监听端口必须是整数')
  }
  if (parsed < PORT_MIN || parsed > PORT_MAX) {
    throw new ListenerConfigError(
      `监听端口必须在 ${PORT_MIN} 到 ${PORT_MAX} 之间`,
    )
  }
  return parsed
}
export function parseListenerPortText(
  value: string,
): number | undefined {
  return parseListenerPort(value)
}
export function parseAuthenticationText(value: string): string[] {
  const entries = normalizeLines(value)
  for (const entry of entries) {
    const separatorIndex = entry.indexOf(':')
    if (
      separatorIndex <= 0 ||
      separatorIndex === entry.length - 1
    ) {
      throw new ListenerConfigError(
        `认证格式错误:${entry}。正确格式为用户名:密码`,
      )
    }
  }
  return entries
}
export function parseCidrText(value: string): string[] {
  return normalizeLines(value)
}
function isValidIpv4Address(value: string): boolean {
  const parts = value.split('.')
  if (parts.length !== 4) {
    return false
  }
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) {
      return false
    }
    const number = Number(part)
    return number >= 0 && number <= 255
  })
}
function isValidIpv6Address(value: string): boolean {
  if (!value.includes(':')) {
    return false
  }
  if (!/^[0-9a-fA-F:.]+$/.test(value)) {
    return false
  }
  return value.split(':').length <= 8
}
function isValidCidr(value: string): boolean {
  const parts = value.split('/')
  if (parts.length > 2 || parts.length === 0) {
    return false
  }
  const address = parts[0]
  if (!address) {
    return false
  }
  const isIpv4 = isValidIpv4Address(address)
  const isIpv6 = isValidIpv6Address(address)
  if (!isIpv4 && !isIpv6) {
    return false
  }
  if (parts.length === 1) {
    return true
  }
  const prefixText = parts[1]
  if (!prefixText || !/^\d+$/.test(prefixText)) {
    return false
  }
  const prefix = Number(prefixText)
  const maxPrefix = isIpv4 ? 32 : 128
  return prefix >= 0 && prefix <= maxPrefix
}
function validateCidrArray(
  values: string[],
  field: ListenerArrayKey,
  errors: ListenerValidationIssue[],
): void {
  values.forEach((value) => {
    if (!isValidCidr(value)) {
      errors.push({
        level: 'error',
        code: 'INVALID_CIDR',
        field,
        message: `${field} 中的地址格式无效:${value}`,
      })
    }
  })
}
function validateAuthentication(
  values: string[],
  errors: ListenerValidationIssue[],
): void {
  values.forEach((value) => {
    const separatorIndex = value.indexOf(':')
    if (
      separatorIndex <= 0 ||
      separatorIndex === value.length - 1
    ) {
      errors.push({
        level: 'error',
        code: 'INVALID_AUTHENTICATION',
        field: 'authentication',
        message: `认证项格式无效:${value}。格式应为用户名:密码`,
      })
    }
  })
}
function validatePorts(
  settings: ListenerSettings,
  errors: ListenerValidationIssue[],
  warnings: ListenerValidationIssue[],
): void {
  const usedPorts = new Map<number, ListenerPortKey[]>()
  for (const key of LISTENER_PORT_KEYS) {
    const value = settings[key]
    if (value === undefined || value === null) {
      continue
    }
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < PORT_MIN ||
      value > PORT_MAX
    ) {
      errors.push({
        level: 'error',
        code: 'INVALID_PORT',
        field: key,
        message: `${key} 必须是 ${PORT_MIN} 到 ${PORT_MAX} 之间的整数`,
      })
      continue
    }
    const existing = usedPorts.get(value) ?? []
    existing.push(key)
    usedPorts.set(value, existing)
  }
  for (const [port, keys] of usedPorts.entries()) {
    if (keys.length > 1) {
      errors.push({
        level: 'error',
        code: 'DUPLICATE_PORT',
        message: `端口 ${port} 被多个监听项重复使用:${keys.join(', ')}`,
      })
    }
  }
  if (
    settings['allow-lan'] === true &&
    settings['bind-address'] === '127.0.0.1'
  ) {
    warnings.push({
      level: 'warning',
      code: 'LAN_LOOPBACK_BIND',
      field: 'bind-address',
      message:
        'allow-lan 已开启,但 bind-address 为 127.0.0.1,局域网设备通常无法通过回环地址连接',
    })
  }
  if (
    settings['allow-lan'] === true &&
    settings['bind-address'] === '::1'
  ) {
    warnings.push({
      level: 'warning',
      code: 'LAN_IPV6_LOOPBACK_BIND',
      field: 'bind-address',
      message:
        'allow-lan 已开启,但 bind-address 为 IPv6 回环地址,局域网设备通常无法通过该地址连接',
    })
  }
  if (
    settings['allow-lan'] === true &&
    !settings.authentication?.length
  ) {
    warnings.push({
      level: 'warning',
      code: 'LAN_WITHOUT_AUTH',
      field: 'authentication',
      message:
        '已允许局域网访问,但没有配置认证。请确认网络环境和防火墙策略',
    })
  }
  if (
    settings['allow-lan'] === false &&
    settings['bind-address'] === '*'
  ) {
    warnings.push({
      level: 'warning',
      code: 'LAN_DISABLED_BIND_ALL',
      field: 'bind-address',
      message:
        'bind-address 为 *,但 allow-lan 为 false。当前不会因此自动开放局域网访问',
    })
  }
}
export function validateListenerSettings(
  input: unknown,
): ListenerValidationResult {
  const settings = isRecord(input)
    ? (input as ListenerSettings)
    : {}
  const errors: ListenerValidationIssue[] = []
  const warnings: ListenerValidationIssue[] = []
  validatePorts(settings, errors, warnings)
  const authentication = Array.isArray(settings.authentication)
    ? settings.authentication.filter(
        (item): item is string => typeof item === 'string',
      )
    : []
  validateAuthentication(authentication, errors)
  for (const field of [
    'lan-allowed-ips',
    'lan-disallowed-ips',
    'skip-auth-prefixes',
  ] as const) {
    const value = settings[field]
    if (value === undefined) {
      continue
    }
    if (!Array.isArray(value)) {
      errors.push({
        level: 'error',
        code: 'INVALID_ARRAY',
        field,
        message: `${field} 必须是字符串数组`,
      })
      continue
    }
    const strings = value.filter(
      (item): item is string => typeof item === 'string',
    )
    if (strings.length !== value.length) {
      errors.push({
        level: 'error',
        code: 'INVALID_ARRAY_ITEM',
        field,
        message: `${field} 中存在非字符串项`,
      })
      continue
    }
    validateCidrArray(strings, field, errors)
  }
  if (
    settings['bind-address'] !== undefined &&
    typeof settings['bind-address'] !== 'string'
  ) {
    errors.push({
      level: 'error',
      code: 'INVALID_BIND_ADDRESS',
      field: 'bind-address',
      message: 'bind-address 必须是字符串',
    })
  }
  if (
    settings['allow-lan'] !== undefined &&
    typeof settings['allow-lan'] !== 'boolean'
  ) {
    errors.push({
      level: 'error',
      code: 'INVALID_ALLOW_LAN',
      field: 'allow-lan',
      message: 'allow-lan 必须是布尔值',
    })
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
export function applyListenerSettings(
  current: Record<string, unknown>,
  patch: ListenerSettingsPatch,
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    ...current,
  }
  for (const key of LISTENER_PORT_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) {
      continue
    }
    const value = patch[key]
    if (value === undefined || value === null) {
      delete next[key]
    } else {
      next[key] = parseListenerPort(value)
    }
  }
  for (const key of ARRAY_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) {
      continue
    }
    const value = patch[key]
    if (value === undefined) {
      delete next[key]
      continue
    }
    if (!Array.isArray(value)) {
      throw new ListenerConfigError(`${key} 必须是数组`)
    }
    const strings = value.filter(
      (item): item is string => typeof item === 'string',
    )
    if (strings.length !== value.length) {
      throw new ListenerConfigError(`${key} 中存在非字符串项`)
    }
    next[key] = [...strings]
  }
  const scalarKeys = [
    'allow-lan',
    'bind-address',
    'mode',
    'unified-delay',
    'tcp-concurrent',
  ] as const
  for (const key of scalarKeys) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) {
      continue
    }
    const value = patch[key]
    if (value === undefined) {
      delete next[key]
    } else {
      next[key] = value
    }
  }
  return next
}
export function createListenerSettings(
  general: Record<string, unknown>,
): ListenerSettings {
  return {
    ...general,
  } as ListenerSettings
}
export function getListenerArrayText(
  general: Record<string, unknown>,
  key: ListenerArrayKey,
): string {
  const value = general[key]
  if (!Array.isArray(value)) {
    return ''
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .join('\n')
}
export function getListenerPortText(
  general: Record<string, unknown>,
  key: ListenerPortKey,
): string {
  const value = general[key]
  if (typeof value !== 'number') {
    return ''
  }
  return String(value)
}
export function isListenerArrayKey(
  value: string,
): value is ListenerArrayKey {
  return ARRAY_KEYS.includes(value as ListenerArrayKey)
}
