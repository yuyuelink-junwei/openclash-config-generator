export const PROXY_GROUP_TYPES = [
  'select',
  'url-test',
  'fallback',
  'load-balance',
] as const
export type ProxyGroupType =
  (typeof PROXY_GROUP_TYPES)[number]
export type LoadBalanceStrategy =
  | 'consistent-hashing'
  | 'round-robin'
export interface ProxyGroupConfig {
  name: string
  type: ProxyGroupType
  proxies?: string[]
  use?: string[]
  filter?: string
  'exclude-filter'?: string
  url?: string
  interval?: number
  timeout?: number
  tolerance?: number
  lazy?: boolean
  'max-failed-times'?: number
  strategy?: LoadBalanceStrategy
  'disable-udp'?: boolean
  'expected-status'?: string | number
  'default-selected'?: string
  'empty-fallback'?: string
  hidden?: boolean
  icon?: string
  [key: string]: unknown
}
export interface ProxyGroupDraft {
  name: string
  type: ProxyGroupType
  proxies: string[]
  use: string[]
  filter: string
  excludeFilter: string
  url: string
  interval: string
  timeout: string
  tolerance: string
  lazy: boolean
  maxFailedTimes: string
  strategy: LoadBalanceStrategy
  disableUdp: boolean
  expectedStatus: string
  defaultSelected: string
  emptyFallback: string
  hidden: boolean
}
export interface ProxyGroupValidationIssue {
  level: 'error' | 'warning'
  code: string
  message: string
  groupName?: string
  field?: string
}
export interface ProxyGroupValidationResult {
  valid: boolean
  errors: ProxyGroupValidationIssue[]
  warnings: ProxyGroupValidationIssue[]
}
export const DEFAULT_PROXY_GROUP_DRAFT: ProxyGroupDraft = {
  name: '',
  type: 'select',
  proxies: [],
  use: [],
  filter: '',
  excludeFilter: '',
  url: 'https://www.gstatic.com/generate_204',
  interval: '300',
  timeout: '5000',
  tolerance: '50',
  lazy: true,
  maxFailedTimes: '5',
  strategy: 'consistent-hashing',
  disableUdp: false,
  expectedStatus: '',
  defaultSelected: '',
  emptyFallback: '',
  hidden: false,
}
