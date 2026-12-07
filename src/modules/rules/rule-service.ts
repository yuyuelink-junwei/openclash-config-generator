import {
  SUPPORTED_RULE_TYPES,
  type ParsedRule,
  type RuleDraft,
  type RuleProviderConfig,
  type RuleProviderDraft,
  type RuleProviderFormat,
  type RuleProviderType,
  type RuleValidationIssue,
  type RuleValidationResult,
  type SupportedRuleType,
} from './rule-types'
// NOTE: RULE-SET stays here even though the module-07 §7 review note suggested
// removing it: the user's own template uses RULE-SET,...,no-resolve
// (yuyuelink.yaml lines 364, 500) and rules.test.ts expects it to serialize.
// mihomo accepts no-resolve on RULE-SET.
const NO_RESOLVE_TYPES = new Set<SupportedRuleType>([
  'GEOIP',
  'IP-CIDR',
  'RULE-SET',
])
const VALID_PROVIDER_TYPES = new Set<RuleProviderType>([
  'http',
  'file',
  'inline',
])
const VALID_PROVIDER_BEHAVIORS = new Set([
  'domain',
  'ipcidr',
  'classical',
])
const VALID_PROVIDER_FORMATS = new Set<RuleProviderFormat>([
  'yaml',
  'text',
  'mrs',
])
export class RuleConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RuleConfigError'
  }
}
function splitRule(raw: string): string[] {
  return raw.split(',').map((part) => part.trim())
}
function isSupportedRuleType(
  value: string,
): value is SupportedRuleType {
  return SUPPORTED_RULE_TYPES.includes(
    value as SupportedRuleType,
  )
}
export function parseRule(raw: string): ParsedRule {
  const normalized = raw.trim()
  if (!normalized) {
    return {
      raw,
      supported: false,
      error: '规则内容为空',
    }
  }
  const parts = splitRule(normalized)
  const type = parts[0]
  if (!isSupportedRuleType(type)) {
    return {
      raw,
      supported: false,
    }
  }
  if (parts.length < 3) {
    return {
      raw,
      supported: true,
      type,
      error: `${type} 规则至少需要规则值和策略名`,
    }
  }
  const value = parts[1]
  const target = parts[2]
  const extra = parts.slice(3)
  if (!value) {
    return {
      raw,
      supported: true,
      type,
      target,
      error: `${type} 规则的匹配值不能为空`,
    }
  }
  if (!target) {
    return {
      raw,
      supported: true,
      type,
      value,
      error: `${type} 规则的策略名不能为空`,
    }
  }
  const unknownOptions = extra.filter(
    (item) => item !== 'no-resolve',
  )
  if (unknownOptions.length > 0) {
    return {
      raw,
      supported: true,
      type,
      value,
      target,
      error: `不支持的规则参数:${unknownOptions.join(', ')}`,
    }
  }
  if (
    extra.includes('no-resolve') &&
    !NO_RESOLVE_TYPES.has(type)
  ) {
    return {
      raw,
      supported: true,
      type,
      value,
      target,
      error: `${type} 不支持 no-resolve 参数`,
    }
  }
  return {
    raw,
    supported: true,
    type,
    value,
    target,
    noResolve: extra.includes('no-resolve'),
  }
}
export function serializeRule(draft: RuleDraft): string {
  const type = draft.type
  const value = draft.value.trim()
  const target = draft.target.trim()
  if (!isSupportedRuleType(type)) {
    throw new RuleConfigError(`不支持的规则类型:${type}`)
  }
  if (!target) {
    throw new RuleConfigError('规则策略名不能为空')
  }
  if (target.includes(',')) {
    throw new RuleConfigError(
      '规则策略名不能包含英文逗号',
    )
  }
  if (!value) {
    throw new RuleConfigError('规则匹配值不能为空')
  }
  if (value.includes(',')) {
    throw new RuleConfigError(
      '规则匹配值不能包含英文逗号',
    )
  }
  const parts = [type, value, target]
  if (draft.noResolve) {
    if (!NO_RESOLVE_TYPES.has(type)) {
      throw new RuleConfigError(
        `${type} 规则不支持 no-resolve 参数`,
      )
    }
    parts.push('no-resolve')
  }
  return parts.join(',')
}
export function createRuleDraft(
  parsed: ParsedRule,
): RuleDraft {
  if (
    !parsed.supported ||
    !parsed.type ||
    parsed.error
  ) {
    throw new RuleConfigError(
      parsed.error ?? '无法将该规则转换为编辑表单',
    )
  }
  return {
    type: parsed.type,
    value: parsed.value ?? '',
    target: parsed.target ?? '',
    noResolve: parsed.noResolve ?? false,
  }
}
export function validateRuleString(
  raw: string,
): RuleValidationIssue[] {
  const parsed = parseRule(raw)
  if (!parsed.supported) {
    return []
  }
  if (parsed.error) {
    return [
      {
        level: 'error',
        code: 'INVALID_RULE',
        message: parsed.error,
      },
    ]
  }
  return []
}
export function validateRules(
  rules: string[],
  ruleProviders: Record<string, unknown>,
): RuleValidationResult {
  const errors: RuleValidationIssue[] = []
  const warnings: RuleValidationIssue[] = []
  const seen = new Set<string>()
  rules.forEach((raw, index) => {
    const normalized = raw.trim()
    if (!normalized) {
      errors.push({
        level: 'error',
        code: 'EMPTY_RULE',
        ruleIndex: index,
        message: `第 ${index + 1} 条规则为空`,
      })
      return
    }
    const parsed = parseRule(normalized)
    if (parsed.error) {
      errors.push({
        level: 'error',
        code: 'INVALID_RULE',
        ruleIndex: index,
        message: `第 ${index + 1} 条规则:${parsed.error}`,
      })
      return
    }
    if (seen.has(normalized)) {
      warnings.push({
        level: 'warning',
        code: 'DUPLICATE_RULE',
        ruleIndex: index,
        message: `第 ${index + 1} 条规则与前面的规则重复`,
      })
    }
    seen.add(normalized)
    if (
      parsed.supported &&
      parsed.type === 'RULE-SET' &&
      parsed.value &&
      !Object.prototype.hasOwnProperty.call(
        ruleProviders,
        parsed.value,
      )
    ) {
      errors.push({
        level: 'error',
        code: 'MISSING_RULE_PROVIDER',
        ruleIndex: index,
        message: `第 ${index + 1} 条规则引用了不存在的 rule-provider:
${parsed.value}`,
      })
    }
  })
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
export function validateRuleProvider(
  name: string,
  config: unknown,
): RuleValidationIssue[] {
  const errors: RuleValidationIssue[] = []
  if (!name.trim()) {
    errors.push({
      level: 'error',
      code: 'EMPTY_PROVIDER_NAME',
      providerName: name,
      message: '规则集名称不能为空',
    })
    return errors
  }
  if (
    typeof config !== 'object' ||
    config === null ||
    Array.isArray(config)
  ) {
    errors.push({
      level: 'error',
      code: 'INVALID_PROVIDER_CONFIG',
      providerName: name,
      message: `规则集 ${name} 的配置必须是对象`,
    })
    return errors
  }
  const provider = config as Record<string, unknown>
  if (
    typeof provider.type !== 'string' ||
    !VALID_PROVIDER_TYPES.has(
      provider.type as RuleProviderType,
    )
  ) {
    errors.push({
      level: 'error',
      code: 'INVALID_PROVIDER_TYPE',
      providerName: name,
      message: `规则集 ${name} 的 type 必须是 http、file 或 inline`,
    })
  }
  if (
    typeof provider.behavior !== 'string' ||
    !VALID_PROVIDER_BEHAVIORS.has(provider.behavior)
  ) {
    errors.push({
      level: 'error',
      code: 'INVALID_PROVIDER_BEHAVIOR',
      providerName: name,
      message: `规则集 ${name} 的 behavior 必须是 domain、ipcidr 或 classical`,
    })
  }
  if (
    provider.format !== undefined &&
    (
      typeof provider.format !== 'string' ||
      !VALID_PROVIDER_FORMATS.has(
        provider.format as RuleProviderFormat,
      )
    )
  ) {
    errors.push({
      level: 'error',
      code: 'INVALID_PROVIDER_FORMAT',
      providerName: name,
      message: `规则集 ${name} 的 format 必须是 yaml、text 或 mrs`,
    })
  }
  if (provider.type === 'http') {
    if (
      typeof provider.url !== 'string' ||
      !provider.url.trim()
    ) {
      errors.push({
        level: 'error',
        code: 'MISSING_PROVIDER_URL',
        providerName: name,
        message: `HTTP 规则集 ${name} 必须配置 url`,
      })
    }
    if (
      typeof provider.path !== 'string' ||
      !provider.path.trim()
    ) {
      errors.push({
        level: 'error',
        code: 'MISSING_PROVIDER_PATH',
        providerName: name,
        message: `HTTP 规则集 ${name} 必须配置 path`,
      })
    }
    if (
      provider.interval !== undefined &&
      (
        typeof provider.interval !== 'number' ||
        !Number.isInteger(provider.interval) ||
        provider.interval <= 0
      )
    ) {
      errors.push({
        level: 'error',
        code: 'INVALID_PROVIDER_INTERVAL',
        providerName: name,
        message: `HTTP 规则集 ${name} 的 interval 必须是正整数`,
      })
    }
  }
  if (
    provider.type === 'file' &&
    (
      typeof provider.path !== 'string' ||
      !provider.path.trim()
    )
  ) {
    errors.push({
      level: 'error',
      code: 'MISSING_PROVIDER_PATH',
      providerName: name,
      message: `File 规则集 ${name} 必须配置 path`,
    })
  }
  return errors
}
export function validateRuleProviderMap(
  providers: Record<string, unknown>,
): RuleValidationResult {
  const errors: RuleValidationIssue[] = []
  for (const [name, config] of Object.entries(providers)) {
    errors.push(
      ...validateRuleProvider(name, config),
    )
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings: [],
  }
}
export function createRuleProviderConfig(
  draft: RuleProviderDraft,
): RuleProviderConfig {
  const name = draft.name.trim()
  if (!name) {
    throw new RuleConfigError('规则集名称不能为空')
  }
  if (!VALID_PROVIDER_TYPES.has(draft.type)) {
    throw new RuleConfigError('规则集 type 无效')
  }
  if (!VALID_PROVIDER_BEHAVIORS.has(draft.behavior)) {
    throw new RuleConfigError('规则集 behavior 无效')
  }
  const result: RuleProviderConfig = {
    type: draft.type,
    behavior: draft.behavior,
  }
  if (draft.type === 'http') {
    const url = draft.url.trim()
    const path = draft.path.trim()
    const interval = Number(draft.interval)
    if (!url) {
      throw new RuleConfigError('HTTP 规则集必须填写 URL')
    }
    if (!path) {
      throw new RuleConfigError('HTTP 规则集必须填写本地 path')
    }
    if (
      !Number.isInteger(interval) ||
      interval <= 0
    ) {
      throw new RuleConfigError(
        'HTTP 规则集 interval 必须是正整数',
      )
    }
    result.url = url
    result.path = path
    result.interval = interval
    result.format = draft.format
  }
  if (draft.type === 'file') {
    const path = draft.path.trim()
    if (!path) {
      throw new RuleConfigError('File 规则集必须填写 path')
    }
    result.path = path
    result.format = draft.format
  }
  if (draft.type === 'inline') {
    result.format = draft.format
  }
  if (draft.proxy.trim()) {
    result.proxy = draft.proxy.trim()
  }
  return result
}
export function createRuleProviderDraft(
  name: string,
  config: Record<string, unknown>,
): RuleProviderDraft {
  const type =
    typeof config.type === 'string' &&
    VALID_PROVIDER_TYPES.has(config.type as RuleProviderType)
      ? (config.type as RuleProviderType)
      : 'http'
  const behavior =
    typeof config.behavior === 'string' &&
    VALID_PROVIDER_BEHAVIORS.has(config.behavior)
      ? (config.behavior as RuleProviderDraft['behavior'])
      : 'classical'
  const format =
    typeof config.format === 'string' &&
    VALID_PROVIDER_FORMATS.has(config.format as RuleProviderFormat)
      ? (config.format as RuleProviderFormat)
      : 'yaml'
  return {
    name,
    type,
    behavior,
    format,
    url: typeof config.url === 'string' ? config.url : '',
    path: typeof config.path === 'string' ? config.path : '',
    interval:
      typeof config.interval === 'number'
        ? String(config.interval)
        : '86400',
    proxy: typeof config.proxy === 'string' ? config.proxy : '',
  }
}
export function getRuleProviderReferences(
  rules: string[],
  providerName: string,
): number[] {
  const result: number[] = []
  rules.forEach((raw, index) => {
    const parsed = parseRule(raw)
    if (
      parsed.supported &&
      parsed.type === 'RULE-SET' &&
      parsed.value === providerName
    ) {
      result.push(index)
    }
  })
  return result
}
export function isRuleProviderType(
  value: string,
): value is RuleProviderType {
  return VALID_PROVIDER_TYPES.has(value as RuleProviderType)
}
export function isRuleProviderBehavior(
  value: string,
): value is RuleProviderDraft['behavior'] {
  return VALID_PROVIDER_BEHAVIORS.has(value)
}
