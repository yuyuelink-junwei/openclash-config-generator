import type { RawProxyNode } from '../../core/schema'
import type {
  ParsedSubscriptionNode,
  SubscriptionFilter,
  SubscriptionParseWarning,
  SubscriptionTransformResult,
} from './subscription-types'
function compileRegex(
  pattern: string,
  flags: string,
  label: string,
): {
  regex: RegExp | null
  warning?: SubscriptionParseWarning
} {
  if (!pattern.trim()) {
    return {
      regex: null,
    }
  }
  try {
    return {
      regex: new RegExp(pattern, flags),
    }
  } catch (error) {
    return {
      regex: null,
      warning: {
        code: 'INVALID_SHARE_LINK',
        message: `${label}正则表达式无效:${
          error instanceof Error ? error.message : '未知错误'
        }`,
      },
    }
  }
}
function cloneNode(
  item: ParsedSubscriptionNode,
): ParsedSubscriptionNode {
  return {
    ...item,
    node: structuredClone(item.node),
  }
}
export function transformSubscriptionNodes(
  inputNodes: ParsedSubscriptionNode[],
  filter: SubscriptionFilter,
): SubscriptionTransformResult {
  const warnings: SubscriptionParseWarning[] = []
  const includeResult = compileRegex(
    filter.includeNameRegex,
    '',
    '名称包含过滤',
  )
  const excludeResult = compileRegex(
    filter.excludeNameRegex,
    '',
    '名称排除过滤',
  )
  const renameResult = compileRegex(
    filter.renamePattern,
    filter.renameFlags,
    '名称重命名',
  )
  if (includeResult.warning) {
    warnings.push(includeResult.warning)
  }
  if (excludeResult.warning) {
    warnings.push(excludeResult.warning)
  }
  if (renameResult.warning) {
    warnings.push(renameResult.warning)
  }
  const output: ParsedSubscriptionNode[] = []
  let filteredCount = 0
  let renamedCount = 0
  for (const original of inputNodes) {
    const item = cloneNode(original)
    const originalName = item.node.name
    if (
      includeResult.regex &&
      !includeResult.regex.test(originalName)
    ) {
      filteredCount += 1
      continue
    }
    if (
      excludeResult.regex &&
      excludeResult.regex.test(originalName)
    ) {
      filteredCount += 1
      continue
    }
    if (renameResult.regex) {
const regex = new RegExp(
        renameResult.regex.source,
        renameResult.regex.flags,
      )
      const renamed = originalName.replace(
        regex,
        filter.renameReplacement,
      )
      if (renamed.trim().length === 0) {
        warnings.push({
          code: 'INVALID_PROXY_NODE',
          message: `节点「${originalName}」重命名结果为空,已保留原名称`,
          line: item.sourceLine,
        })
      } else if (renamed !== originalName) {
        item.node.name = renamed.trim()
        renamedCount += 1
      }
    }
    output.push(item)
  }
  return {
    nodes: output,
    filteredCount,
    renamedCount,
    warnings,
  }
}
export function makeUniqueProxyName(
  desiredName: string,
  existingNames: Set<string>,
): string {
  const baseName = desiredName.trim() || 'unnamed-node'
  if (!existingNames.has(baseName)) {
    existingNames.add(baseName)
    return baseName
  }
  let suffix = 2
  let candidate = `${baseName} (${suffix})`
  while (existingNames.has(candidate)) {
    suffix += 1
    candidate = `${baseName} (${suffix})`
  }
  existingNames.add(candidate)
  return candidate
}
export function makeUniqueProxyNodes(
  nodes: ParsedSubscriptionNode[],
  existingNames: string[],
): {
  nodes: RawProxyNode[]
  renamedCount: number
} {
  const names = new Set(existingNames)
  let renamedCount = 0
  const result = nodes.map((item) => {
    const node = structuredClone(item.node)
    const originalName = node.name
    const uniqueName = makeUniqueProxyName(
      originalName,
      names,
    )
    if (uniqueName !== originalName) {
      renamedCount += 1
      node.name = uniqueName
    }
    return node
  })
  return {
    nodes: result,
    renamedCount,
  }
}
