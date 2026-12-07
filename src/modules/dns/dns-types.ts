import type { DnsConfig } from '../../core/schema'
export type DnsEnhancedMode = 'fake-ip' | 'redir-host'
export type DnsArrayField =
  | 'default-nameserver'
  | 'proxy-server-nameserver'
  | 'nameserver'
  | 'fallback'
  | 'direct-nameserver'
  | 'fake-ip-filter'
export type DnsMappingField = 'nameserver-policy'
export type DnsPresetId =
  | 'template'
  | 'cloudflare'
  | 'google'
  | 'alidns'
export interface DnsPreset {
  id: DnsPresetId
  name: string
  description: string
  values: Partial<DnsConfig>
}
export interface DnsEditorValues {
  enhancedMode: DnsEnhancedMode
  arrays: Record<DnsArrayField, string>
  nameserverPolicyText: string
}
