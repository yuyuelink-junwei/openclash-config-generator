export type ListenerPortKey =
  | 'port'
  | 'socks-port'
  | 'mixed-port'
  | 'redir-port'
  | 'tproxy-port'
export type ListenerArrayKey =
  | 'authentication'
  | 'lan-allowed-ips'
  | 'lan-disallowed-ips'
  | 'skip-auth-prefixes'
export interface ListenerSettings {
  port?: number
  'socks-port'?: number
  'mixed-port'?: number
  'redir-port'?: number
  'tproxy-port'?: number
  'allow-lan'?: boolean
  'bind-address'?: string
  authentication?: string[]
  'lan-allowed-ips'?: string[]
  'lan-disallowed-ips'?: string[]
  'skip-auth-prefixes'?: string[]
  mode?: string
  'unified-delay'?: boolean
  'tcp-concurrent'?: boolean
  [key: string]: unknown
}
export interface ListenerValidationIssue {
  level: 'error' | 'warning'
  code: string
  field?: string
  message: string
}
export interface ListenerValidationResult {
  valid: boolean
  errors: ListenerValidationIssue[]
  warnings: ListenerValidationIssue[]
}
export type ListenerSettingsPatch = Partial<ListenerSettings>
export const LISTENER_PORT_KEYS: ListenerPortKey[] = [
  'port',
  'socks-port',
  'mixed-port',
  'redir-port',
  'tproxy-port',
]
export const LISTENER_ARRAY_KEYS: ListenerArrayKey[] = [
  'authentication',
  'lan-allowed-ips',
  'lan-disallowed-ips',
  'skip-auth-prefixes',
]
