import { toRaw } from 'vue'
import type {
  EditableEntry,
  RawProxyNode,
} from '../../core/schema'

// Pinia state is Vue-reactive; structuredClone throws DataCloneError on
// reactive proxies, so unwrap deeply before cloning.
function deepToRaw<T>(value: T): T {
  const raw = toRaw(value)
  if (Array.isArray(raw)) {
    return raw.map((item) => deepToRaw(item)) as T
  }
  if (raw !== null && typeof raw === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(raw as Record<string, unknown>)) {
      out[key] = deepToRaw(item)
    }
    return out as T
  }
  return raw
}
export type ChainProxyErrorCode =
  | 'LANDING_NOT_FOUND'
  | 'ENTRY_NOT_FOUND'
  | 'SAME_NODE'
  | 'DUPLICATE_NODE_NAME'
  | 'CHAIN_ALREADY_CONFIGURED'
  | 'CHAIN_CYCLE'
  | 'DANGLING_DIALER_PROXY'
  | 'EMPTY_NODE_NAME'
export class ChainProxyError extends Error {
  readonly code: ChainProxyErrorCode
  constructor(code: ChainProxyErrorCode, message: string) {
    super(message)
    this.name = 'ChainProxyError'
    this.code = code
  }
}
export interface ChainRelationship {
  landingId: string
  landingName: string
  entryName: string
}
export interface ChainValidationIssue {
  code:
    | 'DUPLICATE_NODE_NAME'
    | 'EMPTY_NODE_NAME'
    | 'DANGLING_DIALER_PROXY'
    | 'CHAIN_CYCLE'
  message: string
  nodeIds: string[]
}
export interface ChainValidationResult {
  valid: boolean
  issues: ChainValidationIssue[]
}
export type ProxyEntry = EditableEntry<RawProxyNode>
function getNodeName(entry: ProxyEntry): string {
  return typeof entry.value.name === 'string'
    ? entry.value.name.trim()
    : ''
}
function getDialerProxy(entry: ProxyEntry): string | undefined {
  const value = entry.value['dialer-proxy']
  if (typeof value !== 'string') {
    return undefined
  }
  const normalized = value.trim()
  return normalized.length > 0 ? normalized : undefined
}
function cloneProxyNode(node: RawProxyNode): RawProxyNode {
  return structuredClone(deepToRaw(node))
}
function findEntryById(
  entries: ProxyEntry[],
  id: string,
): ProxyEntry | undefined {
  return entries.find((entry) => entry.id === id)
}
function findEntriesByName(
  entries: ProxyEntry[],
  name: string,
): ProxyEntry[] {
  return entries.filter((entry) => getNodeName(entry) === name)
}
export function getChainRelationships(
  entries: ProxyEntry[],
): ChainRelationship[] {
  return entries.flatMap((entry) => {
    const entryName = getDialerProxy(entry)
    if (!entryName) {
      return []
    }
    return [{
      landingId: entry.id,
      landingName: getNodeName(entry),
      entryName,
    }]
  })
}
function wouldCreateCycle(
  entries: ProxyEntry[],
  landingName: string,
  entryName: string,
): boolean {
  const visited = new Set<string>()
  let currentName: string | undefined = entryName
  while (currentName) {
    if (currentName === landingName) {
      return true
    }
    if (visited.has(currentName)) {
      return true
    }
    visited.add(currentName)
    const matches = findEntriesByName(entries, currentName)
    if (matches.length !== 1) {
      return false
    }
    currentName = getDialerProxy(matches[0])
  }
  return false
}
export function applyDialerProxy(
  entries: ProxyEntry[],
  landingId: string,
  entryId: string,
): RawProxyNode {
  const landing = findEntryById(entries, landingId)
  const entry = findEntryById(entries, entryId)
  if (!landing) {
    throw new ChainProxyError(
      'LANDING_NOT_FOUND',
      `找不到落地节点,ID:${landingId}`,
    )
  }
  if (!entry) {
    throw new ChainProxyError(
      'ENTRY_NOT_FOUND',
      `找不到入口节点,ID:${entryId}`,
    )
  }
  if (landing.id === entry.id) {
    throw new ChainProxyError(
      'SAME_NODE',
      '入口节点和落地节点不能是同一个节点。',
    )
  }
  const landingName = getNodeName(landing)
  const entryName = getNodeName(entry)
  if (!landingName || !entryName) {
    throw new ChainProxyError(
      'EMPTY_NODE_NAME',
      '入口节点和落地节点都必须具有有效名称。',
    )
  }
  const duplicateLandingNames = findEntriesByName(
    entries,
    landingName,
  )
  const duplicateEntryNames = findEntriesByName(
    entries,
    entryName,
  )
  if (
    duplicateLandingNames.length !== 1
    || duplicateEntryNames.length !== 1
  ) {
    throw new ChainProxyError(
      'DUPLICATE_NODE_NAME',
      '节点名称存在重复,无法安全设置 dialer-proxy 引用。',
    )
  }
  const existingDialerProxy = getDialerProxy(landing)
  if (existingDialerProxy && existingDialerProxy !== entryName) {
    throw new ChainProxyError(
      'CHAIN_ALREADY_CONFIGURED',
      `落地节点「${landingName}」已经通过「${existingDialerProxy}」建立链路。请先解除
现有链路,再设置新的入口节点。`,
    )
  }
  if (wouldCreateCycle(entries, landingName, entryName)) {
    throw new ChainProxyError(
      'CHAIN_CYCLE',
      `设置「${landingName}」通过「${entryName}」连接会形成链路循环。`,
    )
  }
  const updatedNode = cloneProxyNode(landing.value)
  updatedNode['dialer-proxy'] = entryName
  return updatedNode
}
export function removeDialerProxy(
  entries: ProxyEntry[],
  landingId: string,
): RawProxyNode {
  const landing = findEntryById(entries, landingId)
  if (!landing) {
    throw new ChainProxyError(
      'LANDING_NOT_FOUND',
      `找不到落地节点,ID:${landingId}`,
    )
  }
  const updatedNode = cloneProxyNode(landing.value)
  delete updatedNode['dialer-proxy']
  return updatedNode
}
export function validateChainConfiguration(
  entries: ProxyEntry[],
): ChainValidationResult {
  const issues: ChainValidationIssue[] = []
  const nameMap = new Map<string, ProxyEntry[]>()
  for (const entry of entries) {
    const name = getNodeName(entry)
    if (!name) {
      issues.push({
        code: 'EMPTY_NODE_NAME',
        message: `节点 ID「${entry.id}」没有有效名称。`,
        nodeIds: [entry.id],
      })
      continue
    }
    const matches = nameMap.get(name) ?? []
    matches.push(entry)
    nameMap.set(name, matches)
  }
  for (const [name, matches] of nameMap.entries()) {
    if (matches.length > 1) {
      issues.push({
        code: 'DUPLICATE_NODE_NAME',
        message: `节点名称「${name}」重复,dialer-proxy 无法可靠引用。`,
        nodeIds: matches.map((entry) => entry.id),
      })
    }
  }
  const uniqueNameMap = new Map<string, ProxyEntry>()
  for (const [name, matches] of nameMap.entries()) {
    if (matches.length === 1) {
      uniqueNameMap.set(name, matches[0])
    }
  }
  for (const entry of entries) {
    const referencedName = getDialerProxy(entry)
    if (!referencedName) {
      continue
    }
    const target = uniqueNameMap.get(referencedName)
    if (!target) {
      issues.push({
        code: 'DANGLING_DIALER_PROXY',
        message: `节点「${getNodeName(entry) || entry.id}」引用了不存在或名称不唯一
的入口节点「${referencedName}」。`,
        nodeIds: [entry.id],
      })
    }
  }
  const cycleReported = new Set<string>()
  for (const start of entries) {
    const startName = getNodeName(start)
    if (!startName || !uniqueNameMap.has(startName)) {
      continue
    }
    const path: string[] = []
    const pathIndex = new Map<string, number>()
    let currentName: string | undefined = startName
    while (currentName) {
      const current = uniqueNameMap.get(currentName)
      if (!current) {
        break
      }
      const previousIndex = pathIndex.get(currentName)
      if (previousIndex !== undefined) {
        const cycleNames = path.slice(previousIndex)
        const normalizedNames = [...cycleNames].sort()
        const cycleKey = normalizedNames.join('|')
        if (!cycleReported.has(cycleKey)) {
          cycleReported.add(cycleKey)
          issues.push({
            code: 'CHAIN_CYCLE',
            message: `检测到链路循环:${cycleNames.join(' → ')} → 
${currentName}`,
            nodeIds: cycleNames
              .map((name) => uniqueNameMap.get(name)?.id)
              .filter((id): id is string => Boolean(id)),
          })
        }
        break
      }
      pathIndex.set(currentName, path.length)
      path.push(currentName)
      currentName = getDialerProxy(current)
    }
  }
  return {
    valid: issues.length === 0,
    issues,
  }
}
