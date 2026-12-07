import type { RawProxyNode } from '../../core/schema'
export type SubscriptionFormat =
  | 'auto'
  | 'clash-yaml'
  | 'base64'
  | 'share-links'
export type SubscriptionSourceType =
  | 'url'
  | 'manual'
export interface SubscriptionFilter {
  includeNameRegex: string
  excludeNameRegex: string
  renamePattern: string
  renameReplacement: string
  renameFlags: string
}
export interface SubscriptionSource {
  id: string
  name: string
  type: SubscriptionSourceType
  url: string
  content: string
  format: SubscriptionFormat
  enabled: boolean
  filter: SubscriptionFilter
  createdAt: string
  updatedAt: string
  lastImportedAt: string | null
  lastImportCount: number
}
export interface SubscriptionParseWarning {
  code:
    | 'EMPTY_CONTENT'
    | 'BASE64_DECODE_FAILED'
    | 'YAML_PARSE_FAILED'
    | 'YAML_PROXIES_MISSING'
    | 'INVALID_PROXY_NODE'
    | 'UNSUPPORTED_SHARE_LINK'
    | 'INVALID_SHARE_LINK'
    | 'UNKNOWN_PROTOCOL'
  message: string
  line?: number
  sourceText?: string
}
export interface ParsedSubscriptionNode {
  node: RawProxyNode
  sourceFormat: 'clash-yaml' | 'share-link'
  sourceLine: number
  originalName: string
  protocol: string
  isUnknownProtocol: boolean
}
export interface SubscriptionParseResult {
  format: 'clash-yaml' | 'base64' | 'share-links'
  nodes: ParsedSubscriptionNode[]
  warnings: SubscriptionParseWarning[]
  decodedContent: string
}
export interface SubscriptionTransformResult {
  nodes: ParsedSubscriptionNode[]
  filteredCount: number
  renamedCount: number
  warnings: SubscriptionParseWarning[]
}
export interface SubscriptionImportResult {
  subscriptionId: string
  parsedCount: number
  filteredCount: number
  importedCount: number
  skippedCount: number
  renamedCount: number
  warnings: SubscriptionParseWarning[]
}
export interface SubscriptionImportPreview {
  subscriptionId: string
  parsed: SubscriptionParseResult
  transformed: SubscriptionTransformResult
  duplicateNames: string[]
}
export interface SubscriptionStoreState {
  version: 1
  subscriptions: SubscriptionSource[]
}
export const DEFAULT_SUBSCRIPTION_FILTER: SubscriptionFilter = {
  includeNameRegex: '',
  excludeNameRegex: '',
  renamePattern: '',
  renameReplacement: '',
  renameFlags: 'g',
}
