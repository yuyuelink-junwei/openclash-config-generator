import yaml from 'js-yaml'
import type {
  ConfigState,
  ValidationIssue,
  ValidationResult,
} from './schema'
const BUILTIN_TARGETS = new Set([
  'DIRECT',
  'REJECT',
  'REJECT-DROP',
  'PASS',
  'COMPATIBLE',
])
function getName(value: unknown): string | undefined {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    const name = (value as Record<string, unknown>).name
    if (typeof name === 'string') {
      return name
    }
  }
  return undefined
}
function getProxyNames(state: ConfigState): string[] {
  return state.entries.proxies
    .map((entry) => getName(entry.value))
    .filter((name): name is string => Boolean(name))
}
function getGroupNames(state: ConfigState): string[] {
  return state.entries['proxy-groups']
    .map((entry) => getName(entry.value))
    .filter((name): name is string => Boolean(name))
}
function pushDuplicateIssues(
  values: string[],
  section: string,
  errors: ValidationIssue[],
): void {
  const seen = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) {
      errors.push({
        level: 'error',
        code: 'DUPLICATE_NAME',
        section,
        message: `${section} 中存在重复名称:${value}`,
      })
    }
    seen.add(value)
  }
}
function getRuleTarget(rule: string): string | undefined {
  const parts = rule.split(',').map((part) => part.trim())
  if (parts.length < 2) {
    return undefined
  }
  const last = parts[parts.length - 1]
  if (last === 'no-resolve' || last === 'resolve') {
    return parts[parts.length - 2]
  }
  return last
}
export interface ProxyReference {
  section: string
  entryId: string
  description: string
}
export function findProxyReferences(
  state: ConfigState,
  proxyName: string,
): ProxyReference[] {
  const references: ProxyReference[] = []
  for (const entry of state.entries['proxy-groups']) {
    const groupName = getName(entry.value) ?? '未命名代理组'
    const value = entry.value as Record<string, unknown>
    const proxies = Array.isArray(value.proxies)
      ? value.proxies
      : []
    if (proxies.includes(proxyName)) {
      references.push({
        section: 'proxy-groups',
        entryId: entry.id,
        description: `代理组「${groupName}」的 proxies`,
      })
    }
  }
  for (const entry of state.entries.rules) {
    if (getRuleTarget(entry.value) === proxyName) {
      references.push({
        section: 'rules',
        entryId: entry.id,
        description: `规则「${entry.value}」的目标`,
      })
    }
  }
  for (const entry of state.entries.listeners) {
    const value = entry.value as Record<string, unknown>
    if (value.proxy === proxyName) {
      references.push({
        section: 'listeners',
        entryId: entry.id,
        description: `监听器「${String(value.name ?? entry.id)}」的 proxy`,
      })
    }
  }
  for (const entry of state.entries.proxies) {
    const value = entry.value as Record<string, unknown>
    if (value['dialer-proxy'] === proxyName) {
      references.push({
        section: 'proxies',
        entryId: entry.id,
        description: `节点「${String(value.name ?? entry.id)}」的 dialer-proxy`,
      })
    }
  }
  return references
}
export function validateConfigState(
  state: ConfigState,
  generatedYaml?: string,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const proxyNames = getProxyNames(state)
  const groupNames = getGroupNames(state)
  const allNames = [...proxyNames, ...groupNames]
  pushDuplicateIssues(proxyNames, 'proxies', errors)
  pushDuplicateIssues(groupNames, 'proxy-groups', errors)
  pushDuplicateIssues(allNames, 'proxies/proxy-groups', errors)
  const proxySet = new Set(proxyNames)
  const groupSet = new Set(groupNames)
  const validTargets = new Set([
    ...proxySet,
    ...groupSet,
    ...BUILTIN_TARGETS,
  ])
  for (const entry of state.entries['proxy-groups']) {
    const group = entry.value as Record<string, unknown>
    const groupName = String(group.name ?? entry.id)
    const members = Array.isArray(group.proxies)
      ? group.proxies
      : []
    for (const member of members) {
      if (
        typeof member === 'string' &&
        !validTargets.has(member)
      ) {
        errors.push({
          level: 'error',
          code: 'UNKNOWN_GROUP_MEMBER',
          section: 'proxy-groups',
          entryId: entry.id,
          message: `代理组「${groupName}」引用了不存在的节点或代理组「${member}」`,
        })
      }
    }
  }
  for (const entry of state.entries.proxies) {
    const proxy = entry.value as Record<string, unknown>
    const dialer = proxy['dialer-proxy']
    if (
      typeof dialer === 'string' &&
      !validTargets.has(dialer)
    ) {
      errors.push({
        level: 'error',
        code: 'UNKNOWN_DIALER_PROXY',
        section: 'proxies',
        entryId: entry.id,
        message: `节点「${String(proxy.name ?? entry.id)}」的 dialer-proxy
「${dialer}」不存在`,
      })
    }
  }
  for (const entry of state.entries.rules) {
    const target = getRuleTarget(entry.value)
    if (
      target &&
      !validTargets.has(target) &&
      !state['rule-providers'][target]
    ) {
      errors.push({
        level: 'error',
        code: 'UNKNOWN_RULE_TARGET',
        section: 'rules',
        entryId: entry.id,
        message: `规则「${entry.value}」的目标「${target}」既不是已有策略组,也不是内
置目标`,
      })
    }
  }
  for (const entry of state.entries.listeners) {
    const listener = entry.value as Record<string, unknown>
    const target = listener.proxy
    if (
      typeof target === 'string' &&
      !validTargets.has(target)
    ) {
      errors.push({
        level: 'error',
        code: 'UNKNOWN_LISTENER_PROXY',
        section: 'listeners',
        entryId: entry.id,
        message: `监听器「${String(listener.name ?? entry.id)}」引用了不存在的代理
「${target}」`,
      })
    }
  }
  if (generatedYaml !== undefined) {
    try {
      const parsed = yaml.load(generatedYaml)
      if (
        parsed === null ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed)
      ) {
        throw new Error('YAML 根节点不是 mapping')
      }
    } catch (error) {
      errors.push({
        level: 'error',
        code: 'INVALID_YAML',
        message: error instanceof Error
          ? `生成的 YAML 无法解析:${error.message}`
          : '生成的 YAML 无法解析',
      })
    }
  }
  if (state.general['allow-lan'] === true) {
    warnings.push({
      level: 'warning',
      code: 'ALLOW_LAN_ENABLED',
      message: 'allow-lan 已开启。请确认 bind-address、监听端口和认证设置符合你的网络暴露范围。',
    })
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
