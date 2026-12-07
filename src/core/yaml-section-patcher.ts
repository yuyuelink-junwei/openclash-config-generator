import yaml from 'js-yaml'
import {
  sanitizeProxyNode,
  stripInternalKeys,
} from '../modules/proxies/proxy-serializer'
import type {
  ConfigDocument,
  ConfigDocumentSection,
  EditableEntry,
} from './schema'
function deepEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}
function indentYaml(text: string, spaces: number): string {
  const prefix = ' '.repeat(spaces)
  return text
    .split('\n')
    .map((line) => (line.length > 0 ? `${prefix}${line}` : line))
    .join('\n')
}
function serializeSequenceEntry(
  value: unknown,
  indent: number,
  isProxy: boolean,
): string {
  // Generation chokepoint: every sequence entry written back to YAML
  // passes through here. Internal bookkeeping keys (id / source /
  // enabled) must never leak into the output, and proxy nodes are
  // reordered into the template's key order (name, type, server, port,
  // then protocol fields). Unmodified template entries keep their
  // original raw text and never reach this function.
  let data = value
  if (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    const record = value as Record<string, unknown>
    data = isProxy
      ? sanitizeProxyNode(record)
      : stripInternalKeys(record)
  }
  const dumped = yaml.dump([data], {
    noRefs: true,
    lineWidth: -1,
    noCompatMode: true,
    sortKeys: false,
  })
  return indentYaml(dumped.trimEnd(), indent)
}
function getSequenceIndent(
  section: ConfigDocumentSection | undefined,
): number {
  // The template may indent sequence items by 3 spaces (listeners:) or
  // any other width; re-serializing an edited entry with the default 2
  // spaces next to untouched 3-space entries produces invalid YAML
  // ("bad indentation of a sequence entry"). Detect it from the first
  // item line of the original section; default 2 when unknown.
  if (!section) {
    return 2
  }
  const headerEnd = section.raw.indexOf('\n')
  if (headerEnd === -1) {
    return 2
  }
  const body = section.raw.slice(headerEnd + 1)
  const match = body.match(/^( *)-(?:$|\s)/m)
  return match ? match[1].length : 2
}
function serializeMappingField(
  key: string,
  value: unknown,
): string {
  const dumped = yaml.dump(
    { [key]: value },
    {
      noRefs: true,
      lineWidth: -1,
      noCompatMode: true,
      sortKeys: false,
    },
  )
  return indentYaml(dumped.trimEnd(), 2)
}
function getSequencePrefix(
  section: ConfigDocumentSection | undefined,
): string {
  if (!section) {
    return ''
  }
  const headerEnd = section.raw.indexOf('\n')
  if (headerEnd === -1) {
    return ''
  }
  const body = section.raw.slice(headerEnd + 1)
  const firstItem = body.search(/^\s+-($|\s)/m)
  if (firstItem === -1) {
    return body
  }
  return body.slice(0, firstItem)
}
function getMappingFieldBlocks(
  section: ConfigDocumentSection | undefined,
): {
  prefix: string
  blocks: Map<string, string>
} {
  const blocks = new Map<string, string>()
  if (!section) {
    return {
      prefix: '',
      blocks,
    }
  }
  const headerEnd = section.raw.indexOf('\n')
  if (headerEnd === -1) {
    return {
      prefix: '',
      blocks,
    }
  }
  const body = section.raw.slice(headerEnd + 1)
  const lines = body.split(/\r?\n/)
  const offsets = [0]
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '\n') {
      offsets.push(i + 1)
    }
  }
  const starts: Array<{
    key: string
    offset: number
  }> = []
  lines.forEach((line, index) => {
    const match = line.match(/^  ([^#\s][^:]*):(?:\s|$)/)
    if (!match) {
      return
    }
    let startLine = index - 1
    while (startLine >= 0) {
      const previous = lines[startLine]
      const trimmed = previous.trim()
      if (
        trimmed.length === 0 ||
        (previous.startsWith('  #') && !previous.startsWith('   #'))
      ) {
        startLine -= 1
        continue
      }
      break
    }
    const blockStartLine = startLine + 1
    starts.push({
      key: match[1].trim(),
      offset: offsets[blockStartLine],
    })
  })
  if (starts.length === 0) {
    return {
      prefix: body,
      blocks,
    }
  }
  const prefix = body.slice(0, starts[0].offset)
  starts.forEach((item, index) => {
    const next = starts[index + 1]
    const end = next ? next.offset : body.length
    blocks.set(
      item.key,
      body.slice(item.offset, end).trimEnd(),
    )
  })
  return {
    prefix,
    blocks,
  }
}
function renderSequenceEntries<T>(
  entries: EditableEntry<T>[],
  indent: number,
  isProxy: boolean,
): string {
  return entries
    .map((entry) => {
      if (
        !entry.isNew &&
        entry.raw.trim().length > 0 &&
        deepEqual(entry.value, entry.originalValue)
      ) {
        return entry.raw.trimEnd()
      }
      return serializeSequenceEntry(entry.value, indent, isProxy)
    })
    .join('\n')
}
function renderMappingFields(
  value: Record<string, unknown>,
  originalValue: Record<string, unknown>,
  section: ConfigDocumentSection | undefined,
): string {
  const { prefix, blocks } = getMappingFieldBlocks(section)
  const output: string[] = []
  if (prefix.length > 0) {
    output.push(prefix.trimEnd())
  }
  for (const [key, fieldValue] of Object.entries(value)) {
    const originalExists = Object.prototype.hasOwnProperty.call(
      originalValue,
      key,
    )
    if (
      originalExists &&
      deepEqual(fieldValue, originalValue[key]) &&
      blocks.has(key)
    ) {
      output.push(blocks.get(key) ?? '')
      continue
    }
    output.push(serializeMappingField(key, fieldValue))
  }
  return output.filter((item) => item.length > 0).join('\n')
}
function replaceRange(
  source: string,
  start: number,
  end: number,
  replacement: string,
): string {
  return source.slice(0, start) + replacement + source.slice(end)
}
function ensureTrailingNewline(value: string): string {
  return value.endsWith('\n') ? value : `${value}\n`
}
export function renderSequenceSection<T>(
  key: string,
  entries: EditableEntry<T>[],
  originalSection?: ConfigDocumentSection,
): string {
  const prefix = getSequencePrefix(originalSection)
  const body = renderSequenceEntries(
    entries,
    getSequenceIndent(originalSection),
    key === 'proxies',
  )
  const parts = [`${key}:`]
  if (prefix.length > 0) {
    parts.push(prefix.trimEnd())
  }
  if (body.length > 0) {
    parts.push(body)
  }
  return `${parts.join('\n')}\n`
}
export function renderMappingSection(
  key: string,
  value: Record<string, unknown>,
  originalValue: Record<string, unknown>,
  originalSection?: ConfigDocumentSection,
): string {
  const body = renderMappingFields(
    value,
    originalValue,
    originalSection,
  )
  if (!body) {
    return `${key}: {}\n`
  }
  return `${key}:\n${body}\n`
}
export function patchConfigDocument(
  document: ConfigDocument,
  replacements: Record<string, string>,
): string {
  const edits = Object.entries(replacements)
    .map(([key, replacement]) => {
      const section = document.sections[key]
      if (!section) {
        return {
          key,
          start: document.source.length,
          end: document.source.length,
          replacement: ensureTrailingNewline(replacement),
        }
      }
      return {
        key,
        start: section.startOffset,
        end: section.endOffset,
        replacement: ensureTrailingNewline(replacement),
      }
    })
    .sort((a, b) => b.start - a.start)
  let output = document.source
  for (const edit of edits) {
    output = replaceRange(
      output,
      edit.start,
      edit.end,
      edit.replacement,
    )
  }
  return output
}
function renderRootField(
  key: string,
  value: unknown,
  originalValue: unknown,
  section: ConfigDocumentSection | undefined,
): string {
  if (section !== undefined && deepEqual(value, originalValue)) {
    return section.raw.trimEnd()
  }
  const dumped = yaml.dump(
    { [key]: value },
    {
      noRefs: true,
      lineWidth: -1,
      noCompatMode: true,
      sortKeys: false,
    },
  )
  return dumped.trimEnd()
}
export function renderConfigSections(
  document: ConfigDocument,
  state: {
    entries: {
      proxies: EditableEntry<unknown>[]
      'proxy-groups': EditableEntry<unknown>[]
      rules: EditableEntry<string>[]
      listeners: EditableEntry<unknown>[]
    }
    dns: EditableEntry<Record<string, unknown>>
    'proxy-providers': Record<string, Record<string, unknown>>
    'rule-providers': Record<string, Record<string, unknown>>
    general: Record<string, unknown>
  },
  dirty: Set<string>,
): string {
  const replacements: Record<string, string> = {}
  if (dirty.has('proxies')) {
    replacements.proxies = renderSequenceSection(
      'proxies',
      state.entries.proxies,
      document.sections.proxies,
    )
  }
  if (dirty.has('proxy-groups')) {
    replacements['proxy-groups'] = renderSequenceSection(
      'proxy-groups',
      state.entries['proxy-groups'],
      document.sections['proxy-groups'],
    )
  }
  if (dirty.has('rules')) {
    replacements.rules = renderSequenceSection(
      'rules',
      state.entries.rules,
      document.sections.rules,
    )
  }
  if (dirty.has('listeners')) {
    replacements.listeners = renderSequenceSection(
      'listeners',
      state.entries.listeners,
      document.sections.listeners,
    )
  }
  if (dirty.has('dns')) {
    const originalDns =
      (document.parsed.dns as Record<string, unknown> | undefined) ?? {}
    replacements.dns = renderMappingSection(
      'dns',
      state.dns.value,
      originalDns,
      document.sections.dns,
    )
  }
  if (dirty.has('proxy-providers')) {
    const originalProviders =
      (document.parsed['proxy-providers'] as Record<string, unknown> | 
undefined) ?? {}
    replacements['proxy-providers'] = renderMappingSection(
      'proxy-providers',
      state['proxy-providers'],
      originalProviders,
      document.sections['proxy-providers'],
    )
  }
  if (dirty.has('rule-providers')) {
    const originalProviders =
      (document.parsed['rule-providers'] as Record<string, unknown> | 
undefined) ?? {}
    replacements['rule-providers'] = renderMappingSection(
      'rule-providers',
      state['rule-providers'],
      originalProviders,
      document.sections['rule-providers'],
    )
  }
  if (dirty.has('general')) {
    const knownSections = new Set([
      'proxies',
      'proxy-groups',
      'rules',
      'listeners',
      'dns',
      'proxy-providers',
      'rule-providers',
    ])
    for (const [key, value] of Object.entries(state.general)) {
      replacements[key] = `${renderRootField(
        key,
        value,
        document.parsed[key],
        document.sections[key],
      )}\n`
    }
    for (const key of Object.keys(document.parsed)) {
      if (
        !knownSections.has(key) &&
        !Object.prototype.hasOwnProperty.call(state.general, key)
      ) {
        replacements[key] = ''
      }
    }
  }
  return patchConfigDocument(document, replacements)
}
