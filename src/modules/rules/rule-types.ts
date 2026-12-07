export const SUPPORTED_RULE_TYPES = [
  'DOMAIN',
  'DOMAIN-SUFFIX',
  'GEOIP',
  'GEOSITE',
  'IP-CIDR',
  'PROCESS-NAME',
  'RULE-SET',
] as const
export type SupportedRuleType =
  (typeof SUPPORTED_RULE_TYPES)[number]
export type RuleProviderType = 'http' | 'file' | 'inline'
export type RuleProviderBehavior =
  | 'domain'
  | 'ipcidr'
  | 'classical'
export type RuleProviderFormat =
  | 'yaml'
  | 'text'
  | 'mrs'
export interface RuleDraft {
  type: SupportedRuleType
  value: string
  target: string
  noResolve: boolean
}
export interface ParsedRule {
  raw: string
  supported: boolean
  type?: SupportedRuleType
  value?: string
  target?: string
  noResolve?: boolean
  error?: string
}
export interface RuleProviderConfig {
  type: RuleProviderType
  behavior: RuleProviderBehavior
  format?: RuleProviderFormat
  url?: string
  path?: string
  interval?: number
  proxy?: string
  size?: number
  [key: string]: unknown
}
export interface RuleProviderDraft {
  name: string
  type: RuleProviderType
  behavior: RuleProviderBehavior
  format: RuleProviderFormat
  url: string
  path: string
  interval: string
  proxy: string
}
export interface RuleValidationIssue {
  level: 'error' | 'warning'
  code: string
  message: string
  ruleIndex?: number
  providerName?: string
}
export interface RuleValidationResult {
  valid: boolean
  errors: RuleValidationIssue[]
  warnings: RuleValidationIssue[]
}
export const DEFAULT_RULE_DRAFT: RuleDraft = {
  type: 'DOMAIN-SUFFIX',
  value: '',
  target: 'DIRECT',
  noResolve: false,
}
export const DEFAULT_RULE_PROVIDER_DRAFT: RuleProviderDraft = {
  name: '',
  type: 'http',
  behavior: 'classical',
  format: 'yaml',
  url: '',
  path: '',
  interval: '86400',
  proxy: '',
}
