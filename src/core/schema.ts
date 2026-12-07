import type { ProxyType } from './proxy-types'
export type { ProxyType } from './proxy-types'
export type ConfigSection =
  | 'proxies'
  | 'proxy-groups'
  | 'rules'
  | 'listeners'
export type MappingSection =
  | 'proxy-providers'
  | 'rule-providers'
export type EditableSection = ConfigSection | MappingSection
export type ModuleName =
  | 'proxies'
  | 'subscriptions'
  | 'chain'
  | 'dns'
  | 'webrtc'
  | 'listeners'
  | 'rules'
  | 'groups'
export interface ModuleStates {
  proxies: { enabled: boolean }
  subscriptions: { enabled: boolean }
  chain: { enabled: boolean }
  dns: { enabled: boolean }
  webrtc: { enabled: boolean }
  listeners: { enabled: boolean }
  rules: { enabled: boolean }
  groups: { enabled: boolean }
}
export interface EditableEntry<T = unknown> {
  id: string
  value: T
  originalValue: T
  raw: string
  originalIndex: number
  isNew: boolean
}
export interface RawProxyNode {
  name: string
  type: string
  [key: string]: unknown
}
export interface BaseProxy {
  name: string
  type: ProxyType
  server: string
  port: number
  udp?: boolean
  [key: string]: unknown
}
export interface ShadowsocksProxy extends BaseProxy {
  type: 'ss'
  cipher: string
  password: string
}
export interface VmessProxy extends BaseProxy {
  type: 'vmess'
  uuid: string
  alterId?: number
  cipher?: string
  tls?: boolean
  network?: string
}
export interface VlessProxy extends BaseProxy {
  type: 'vless'
  uuid: string
  tls?: boolean
  servername?: string
  flow?: string
  network?: string
  'reality-opts'?: {
    'public-key'?: string
    'short-id'?: string
  }
}
export interface TrojanProxy extends BaseProxy {
  type: 'trojan'
  password: string
  sni?: string
  network?: string
}
export interface Hysteria2Proxy extends BaseProxy {
  type: 'hysteria2'
  password: string
  sni?: string
  obfs?: string
  'obfs-password'?: string
}
export interface WireGuardProxy extends BaseProxy {
  type: 'wireguard'
  ip: string
  'private-key': string
  'public-key': string
  'allowed-ips': string[]
}
export type AnyProxyNode =
  | ShadowsocksProxy
  | VmessProxy
  | VlessProxy
  | TrojanProxy
  | Hysteria2Proxy
  | WireGuardProxy
  | RawProxyNode
export interface ProxyGroup {
  name: string
  type: 'select' | 'url-test' | 'fallback' | 'load-balance' | string
  proxies?: string[]
  use?: string[]
  filter?: string
  'exclude-filter'?: string
  url?: string
  interval?: number
  tolerance?: number
  [key: string]: unknown
}
export interface DnsConfig {
  enable?: boolean
  ipv6?: boolean
  'enhanced-mode'?: 'fake-ip' | 'redir-host' | string
  'fake-ip-range'?: string
  'default-nameserver'?: string[]
  'proxy-server-nameserver'?: string[]
  nameserver?: string[]
  fallback?: string[]
  'nameserver-policy'?: Record<string, string | string[]>
  'direct-nameserver'?: string[]
  'direct-nameserver-follow-policy'?: boolean
  'fake-ip-filter'?: string[]
  [key: string]: unknown
}
export interface ListenerConfig {
  name: string
  type: string
  port: number
  listen?: string
  proxy?: string
  users?: Array<{
    username: string
    password: string
  }>
  [key: string]: unknown
}
export interface GeneralConfig {
  'mixed-port'?: number
  'allow-lan'?: boolean
  'bind-address'?: string
  mode?: string
  'log-level'?: string
  ipv6?: boolean
  'external-controller'?: string
  [key: string]: unknown
}
export interface ParsedConfig {
  general: Record<string, unknown>
  proxies: RawProxyNode[]
  'proxy-groups': ProxyGroup[]
  rules: string[]
  dns: DnsConfig
  listeners: ListenerConfig[]
  'proxy-providers': Record<string, Record<string, unknown>>
  'rule-providers': Record<string, Record<string, unknown>>
  [key: string]: unknown
}
export interface ConfigDocumentSection {
  key: string
  startLine: number
  endLine: number
  startOffset: number
  endOffset: number
  raw: string
  kind: 'sequence' | 'mapping' | 'scalar' | 'unknown'
}
export interface ConfigDocument {
  source: string
  parsed: Record<string, unknown>
  sections: Record<string, ConfigDocumentSection>
}
export interface ConfigState {
  version: 2
  templateName: string
  templateSource: string
  templateParsed: Record<string, unknown>
  modules: ModuleStates
  entries: {
    proxies: EditableEntry<RawProxyNode>[]
    'proxy-groups': EditableEntry<ProxyGroup>[]
    rules: EditableEntry<string>[]
    listeners: EditableEntry<ListenerConfig>[]
  }
  dns: EditableEntry<DnsConfig>
  'proxy-providers': Record<string, Record<string, unknown>>
  'rule-providers': Record<string, Record<string, unknown>>
  general: Record<string, unknown>
}
export interface ValidationIssue {
  level: 'error' | 'warning'
  code: string
  message: string
  section?: string
  entryId?: string
  references?: string[]
}
export interface ValidationResult {
  valid: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}
export interface ConfigImportExport {
  format: 'openclash-config-generator'
  version: 2
  exportedAt: string
  state: ConfigState
}
