import {
  PROXY_GROUP_TYPES,
  type LoadBalanceStrategy,
  type ProxyGroupConfig,
  type ProxyGroupDraft,
  type ProxyGroupType,
  type ProxyGroupValidationIssue,
  type ProxyGroupValidationResult,
} from './group-types'
const BUILTIN_PROXY_NAMES = new Set([
  'DIRECT',
  'REJECT',
  'REJECT-DROP',
  'PASS',
  'COMPATIBLE',
])
const VALID_LOAD_BALANCE_STRATEGIES =
  new Set<LoadBalanceStrategy>([
    'consistent-hashing',
    'round-robin',
  ])
export class ProxyGroupConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProxyGroupConfigError'
  }
}
function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}
function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
}
function parsePositiveInteger(
  value: string,
  field: string,
  allowZero = false,
): number | undefined {
  const normalized = value.trim()
  if (!normalized) {
    return undefined
  }
  if (!/^\d+$/.test(normalized)) {
    throw new ProxyGroupConfigError(
      `${field} 必须是整数`,
    )
  }
  const parsed = Number(normalized)
  if (
    !Number.isSafeInteger(parsed) ||
    (allowZero ? parsed < 0 : parsed <= 0)
  ) {
    throw new ProxyGroupConfigError(
      `${field} 必须是${allowZero ? '非负' : '正'}整数`,
    )
  }
  return parsed
}
function isValidProxyGroupType(
  value: string,
): value is ProxyGroupType {
  return PROXY_GROUP_TYPES.includes(
    value as ProxyGroupType,
  )
}
function compileGroupRegex(value: string): RegExp {
  const normalized = value.trim()
  if (normalized.startsWith('(?i)')) {
    return new RegExp(
      normalized.slice(4),
      'i',
    )
  }
  return new RegExp(normalized)
}
function validateRegex(
  value: string,
  field: string,
  groupName: string,
  errors: ProxyGroupValidationIssue[],
): void {
  if (!value.trim()) {
    return
  }
  try {
    compileGroupRegex(value)
  } catch {
    errors.push({
      level: 'error',
      code: 'INVALID_REGEX',
      groupName,
      field,
      message: `代理组 ${groupName} 的 ${field} 不是有效的正则表达式`,
    })
  }
}
function addIssue(
  errors: ProxyGroupValidationIssue[],
  code: string,
  message: string,
  groupName?: string,
  field?: string,
): void {
  errors.push({
    level: 'error',
    code,
    message,
    groupName,
    field,
  })
}
export function createProxyGroupDraft(
  input: unknown,
): ProxyGroupDraft {
  if (!isRecord(input)) {
    throw new ProxyGroupConfigError(
      '代理组配置必须是对象',
    )
  }
  const type =
    typeof input.type === 'string' &&
    isValidProxyGroupType(input.type)
      ? input.type
      : 'select'
  const strategy =
    typeof input.strategy === 'string' &&
    VALID_LOAD_BALANCE_STRATEGIES.has(
      input.strategy as LoadBalanceStrategy,
    )
      ? (input.strategy as LoadBalanceStrategy)
      : 'consistent-hashing'
  return {
    name: typeof input.name === 'string' ? input.name : '',
    type,
    proxies: cleanStringArray(input.proxies),
    use: cleanStringArray(input.use),
    filter: typeof input.filter === 'string' ? input.filter : '',
    excludeFilter:
      typeof input['exclude-filter'] === 'string'
        ? input['exclude-filter']
        : '',
    url: typeof input.url === 'string' ? input.url : '',
    interval:
      typeof input.interval === 'number'
        ? String(input.interval)
        : '300',
    timeout:
      typeof input.timeout === 'number'
        ? String(input.timeout)
        : '5000',
    tolerance:
      typeof input.tolerance === 'number'
        ? String(input.tolerance)
        : '50',
    lazy:
      typeof input.lazy === 'boolean'
        ? input.lazy
        : true,
    maxFailedTimes:
      typeof input['max-failed-times'] === 'number'
        ? String(input['max-failed-times'])
        : '5',
    strategy,
    disableUdp:
      typeof input['disable-udp'] === 'boolean'
        ? input['disable-udp']
        : false,
    expectedStatus:
      typeof input['expected-status'] === 'string' ||
      typeof input['expected-status'] === 'number'
        ? String(input['expected-status'])
        : '',
    defaultSelected:
      typeof input['default-selected'] === 'string'
        ? input['default-selected']
        : '',
    emptyFallback:
      typeof input['empty-fallback'] === 'string'
        ? input['empty-fallback']
        : '',
    hidden:
      typeof input.hidden === 'boolean'
        ? input.hidden
        : false,
  }
}
export function createProxyGroupConfig(
  draft: ProxyGroupDraft,
): ProxyGroupConfig {
  const name = draft.name.trim()
  if (!name) {
    throw new ProxyGroupConfigError('代理组名称不能为空')
  }
  if (!isValidProxyGroupType(draft.type)) {
    throw new ProxyGroupConfigError(
      `不支持的代理组类型:${draft.type}`,
    )
  }
  const proxies = [...new Set(
    draft.proxies.map((item) => item.trim()).filter(Boolean),
  )]
  const use = [...new Set(
    draft.use.map((item) => item.trim()).filter(Boolean),
  )]
  const filter = draft.filter.trim()
  const excludeFilter = draft.excludeFilter.trim()
  if (filter) {
    try {
      compileGroupRegex(filter)
    } catch {
      throw new ProxyGroupConfigError(
        'filter 不是有效的正则表达式',
      )
    }
  }
  if (excludeFilter) {
    try {
      compileGroupRegex(excludeFilter)
    } catch {
      throw new ProxyGroupConfigError(
        'exclude-filter 不是有效的正则表达式',
      )
    }
  }
  const config: ProxyGroupConfig = {
    name,
    type: draft.type,
  }
  if (proxies.length > 0) {
    config.proxies = proxies
  }
  if (use.length > 0) {
    config.use = use
  }
  if (filter) {
    config.filter = filter
  }
  if (excludeFilter) {
    config['exclude-filter'] = excludeFilter
  }
  if (draft.type !== 'select') {
    const url = draft.url.trim()
    if (!url) {
      throw new ProxyGroupConfigError(
        `${draft.type} 必须填写健康检查 URL`,
      )
    }
    try {
      const parsedUrl = new URL(url)
      if (
        parsedUrl.protocol !== 'http:' &&
        parsedUrl.protocol !== 'https:'
      ) {
        throw new Error('invalid protocol')
      }
    } catch {
      throw new ProxyGroupConfigError(
        '健康检查 URL 必须是有效的 HTTP 或 HTTPS 地址',
      )
    }
    config.url = url
    const interval = parsePositiveInteger(
      draft.interval,
      'interval',
    )
    if (interval !== undefined) {
      config.interval = interval
    }
    const timeout = parsePositiveInteger(
      draft.timeout,
      'timeout',
    )
    if (timeout !== undefined) {
      config.timeout = timeout
    }
    const maxFailedTimes = parsePositiveInteger(
      draft.maxFailedTimes,
      'max-failed-times',
    )
    if (maxFailedTimes !== undefined) {
      config['max-failed-times'] = maxFailedTimes
    }
    config.lazy = draft.lazy
  }
  if (draft.type === 'url-test') {
    const tolerance = parsePositiveInteger(
      draft.tolerance,
      'tolerance',
      true,
    )
    if (tolerance !== undefined) {
      config.tolerance = tolerance
    }
  }
  if (draft.type === 'load-balance') {
    if (
      !VALID_LOAD_BALANCE_STRATEGIES.has(draft.strategy)
    ) {
      throw new ProxyGroupConfigError(
        'load-balance strategy 无效',
      )
    }
    config.strategy = draft.strategy
  }
  if (draft.disableUdp) {
    config['disable-udp'] = true
  }
  const expectedStatus = draft.expectedStatus.trim()
  if (expectedStatus) {
    config['expected-status'] = expectedStatus
  }
  const defaultSelected = draft.defaultSelected.trim()
  if (defaultSelected) {
    config['default-selected'] = defaultSelected
  }
  const emptyFallback = draft.emptyFallback.trim()
  if (emptyFallback) {
    config['empty-fallback'] = emptyFallback
  }
  if (draft.hidden) {
    config.hidden = true
  }
  return config
}
export function mergeProxyGroupConfig(
  original: Record<string, unknown>,
  updated: ProxyGroupConfig,
): ProxyGroupConfig {
  const managedKeys = [
    'name',
    'type',
    'proxies',
    'use',
    'filter',
    'exclude-filter',
    'url',
    'interval',
    'timeout',
    'tolerance',
    'lazy',
    'max-failed-times',
    'strategy',
    'disable-udp',
    'expected-status',
    'default-selected',
    'empty-fallback',
    'hidden',
  ]
  const result: Record<string, unknown> = {
    ...original,
  }
  for (const key of managedKeys) {
    delete result[key]
  }
  return {
    ...result,
    ...updated,
  } as ProxyGroupConfig
}
export function validateProxyGroups(
  groups: unknown[],
  proxyNames: string[],
  providerNames: string[],
): ProxyGroupValidationResult {
  const errors: ProxyGroupValidationIssue[] = []
  const warnings: ProxyGroupValidationIssue[] = []
  const validProxyNames = new Set([
    ...BUILTIN_PROXY_NAMES,
    ...proxyNames,
  ])
  const validProviderNames = new Set(providerNames)
  const normalizedGroups: ProxyGroupConfig[] = []
  const groupNames = new Set<string>()
  for (const value of groups) {
    if (!isRecord(value)) {
      addIssue(
        errors,
        'INVALID_GROUP',
        '代理组必须是对象',
      )
      continue
    }
    const name =
      typeof value.name === 'string'
        ? value.name.trim()
        : ''
    const type =
      typeof value.type === 'string'
        ? value.type
        : ''
    if (!name) {
      addIssue(
        errors,
        'EMPTY_GROUP_NAME',
        '代理组名称不能为空',
      )
      continue
    }
    if (!isValidProxyGroupType(type)) {
      addIssue(
        errors,
        'INVALID_GROUP_TYPE',
        `代理组 ${name} 的 type 不受本模块支持:${type}`,
        name,
        'type',
      )
      continue
    }
    if (groupNames.has(name)) {
      addIssue(
        errors,
        'DUPLICATE_GROUP_NAME',
        `代理组名称重复:${name}`,
        name,
        'name',
      )
    }
    groupNames.add(name)
    normalizedGroups.push(value as unknown as ProxyGroupConfig)
  }
  const allGroupNames = new Set(
    normalizedGroups.map((group) => group.name),
  )
  for (const group of normalizedGroups) {
    const name = group.name
    const proxies = cleanStringArray(group.proxies)
    const use = cleanStringArray(group.use)
    if (proxies.length === 0 && use.length === 0) {
      warnings.push({
        level: 'warning',
        code: 'EMPTY_GROUP_MEMBERS',
        groupName: name,
        message: `代理组 ${name} 没有配置 proxies 或 use 成员`,
      })
    }
    for (const member of proxies) {
      if (
        !validProxyNames.has(member) &&
        !allGroupNames.has(member)
      ) {
        addIssue(
          errors,
          'MISSING_GROUP_MEMBER',
          `代理组 ${name} 引用了不存在的代理或代理组:${member}`,
          name,
          'proxies',
        )
      }
    }
    for (const provider of use) {
      if (!validProviderNames.has(provider)) {
        addIssue(
          errors,
          'MISSING_PROXY_PROVIDER',
          `代理组 ${name} 引用了不存在的 proxy-provider:${provider}`,
          name,
          'use',
        )
      }
    }
    if (group.filter) {
      validateRegex(
        group.filter,
        'filter',
        name,
        errors,
      )
    }
    if (group['exclude-filter']) {
      validateRegex(
        group['exclude-filter'],
        'exclude-filter',
        name,
        errors,
      )
    }
    if (
      group.type !== 'select' &&
      (
        typeof group.url !== 'string' ||
        !group.url.trim()
      )
    ) {
      addIssue(
        errors,
        'MISSING_HEALTH_CHECK_URL',
        `代理组 ${name} 使用 ${group.type},必须配置 url`,
        name,
        'url',
      )
    }
    if (
      group.type === 'url-test' &&
      group.tolerance !== undefined &&
      (
        typeof group.tolerance !== 'number' ||
        !Number.isInteger(group.tolerance) ||
        group.tolerance < 0
      )
    ) {
      addIssue(
        errors,
        'INVALID_TOLERANCE',
        `代理组 ${name} 的 tolerance 必须是非负整数`,
        name,
        'tolerance',
      )
    }
    if (
      group.type === 'load-balance' &&
      group.strategy !== undefined &&
      !VALID_LOAD_BALANCE_STRATEGIES.has(
        group.strategy as LoadBalanceStrategy,
      )
    ) {
      addIssue(
        errors,
        'INVALID_LOAD_BALANCE_STRATEGY',
        `代理组 ${name} 的 load-balance strategy 无效`,
        name,
        'strategy',
      )
    }
  }
  const groupMap = new Map(
    normalizedGroups.map((group) => [group.name, group]),
  )
  const visitState = new Map<string, 'visiting' | 'visited'>()
  function visit(name: string, path: string[]): void {
    const state = visitState.get(name)
    if (state === 'visited') {
      return
    }
    if (state === 'visiting') {
      const cycleStart = path.indexOf(name)
      const cycle = [
        ...path.slice(cycleStart),
        name,
      ]
      addIssue(
        errors,
        'GROUP_REFERENCE_CYCLE',
        `检测到代理组循环引用:${cycle.join(' → ')}`,
        name,
        'proxies',
      )
      return
    }
    visitState.set(name, 'visiting')
    const group = groupMap.get(name)
    if (group) {
      for (const member of cleanStringArray(group.proxies)) {
        if (groupMap.has(member)) {
          visit(member, [...path, name])
        }
      }
    }
    visitState.set(name, 'visited')
  }
  for (const name of groupMap.keys()) {
    visit(name, [])
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
export function createProxyGroupReferences(
  groups: unknown[],
): Map<string, string[]> {
  const result = new Map<string, string[]>()
  for (const value of groups) {
    if (!isRecord(value) || typeof value.name !== 'string') {
      continue
    }
    result.set(
      value.name,
      cleanStringArray(value.proxies),
    )
  }
  return result
}
export function getProxyGroupTypeLabel(
  type: ProxyGroupType,
): string {
  const labels: Record<ProxyGroupType, string> = {
    select: '手动选择',
    'url-test': '自动测速',
    fallback: '故障转移',
    'load-balance': '负载均衡',
  }
  return labels[type]
}
export function isProxyGroupType(
  value: string,
): value is ProxyGroupType {
  return isValidProxyGroupType(value)
}
