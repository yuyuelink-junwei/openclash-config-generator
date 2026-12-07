import yaml from 'js-yaml'
import type {
  ConfigDocument,
  ConfigDocumentSection,
  EditableEntry,
} from './schema'
const ROOT_KEY_PATTERN = /^([A-Za-z0-9_-]+):(?:[ \t]+.*)?$/
function getLineOffsets(source: string): number[] {
  const offsets = [0]
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') {
      offsets.push(i + 1)
    }
  }
  return offsets
}
function detectKind(raw: string): ConfigDocumentSection['kind'] {
  const lines = raw.split(/\r?\n/)
  for (const line of lines.slice(1)) {
    if (!line.trim() || line.trimStart().startsWith('#')) {
      continue
    }
    if (/^\s+-($|\s)/.test(line)) {
      return 'sequence'
    }
    if (/^\s+[^\s#][^:]*:/.test(line)) {
      return 'mapping'
    }
    return 'scalar'
  }
  return 'unknown'
}
export function parseConfigDocument(source: string): ConfigDocument {
  const parsedValue = yaml.load(source, {
    schema: yaml.DEFAULT_SCHEMA,
    json: false,
  })
  if (
    parsedValue === null ||
    typeof parsedValue !== 'object' ||
    Array.isArray(parsedValue)
  ) {
    throw new Error('配置文件根节点必须是 YAML mapping')
  }
  const parsed = parsedValue as Record<string, unknown>
  const lines = source.split(/\r?\n/)
  const offsets = getLineOffsets(source)
  const rootKeys: Array<{
    key: string
    line: number
    offset: number
  }> = []
  lines.forEach((line, index) => {
    if (
      line.startsWith('#') ||
      line.startsWith(' ') ||
      line.startsWith('\t')
    ) {
      return
    }
    const match = line.match(ROOT_KEY_PATTERN)
    if (match) {
      rootKeys.push({
        key: match[1],
        line: index,
        offset: offsets[index],
      })
    }
  })
  const sections: Record<string, ConfigDocumentSection> = {}
  rootKeys.forEach((item, index) => {
    const next = rootKeys[index + 1]
    const startLine = item.line
    const endLine = next ? next.line : lines.length
    const startOffset = item.offset
    const endOffset = next ? next.offset : source.length
    const raw = source.slice(startOffset, endOffset)
    sections[item.key] = {
      key: item.key,
      startLine,
      endLine,
      startOffset,
      endOffset,
      raw,
      kind: detectKind(raw),
    }
  })
  return {
    source,
    parsed,
    sections,
  }
}
function getSequenceItemStarts(raw: string): number[] {
  const lines = raw.split(/\r?\n/)
  const offsets = getLineOffsets(raw)
  const firstSequenceLine = lines.find(
    (line) => /^\s+-($|\s)/.test(line),
  )
  if (!firstSequenceLine) {
    return []
  }
  const indentation = firstSequenceLine.match(/^\s*/)?.[0].length ?? 0
  const pattern = new RegExp(`^\\s{${indentation}}-($|\\s)`)
  const starts: number[] = []
  lines.forEach((line, index) => {
    if (pattern.test(line)) {
      starts.push(offsets[index])
    }
  })
  return starts
}
function getStableEntryId(
  section: string,
  index: number,
  value: unknown,
): string {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).name === 'string'
  ) {
    const name = (value as Record<string, unknown>).name as string
    return `${section}:${index}:${name}`
  }
  return `${section}:${index}`
}
export function extractSequenceEntries<T>(
  sectionName: string,
  section: ConfigDocumentSection | undefined,
  parsedValue: unknown,
): EditableEntry<T>[] {
  if (!Array.isArray(parsedValue)) {
    return []
  }
  if (!section) {
    return parsedValue.map((value, index) => ({
      id: getStableEntryId(sectionName, index, value),
      value: structuredClone(value) as T,
      originalValue: structuredClone(value) as T,
      raw: '',
      originalIndex: index,
      isNew: false,
    }))
  }
  const starts = getSequenceItemStarts(section.raw)
  return parsedValue.map((value, index) => {
    const start = starts[index]
    const next = starts[index + 1]
    let raw = ''
    if (start !== undefined) {
      const end = next ?? section.raw.length
      raw = section.raw.slice(start, end).trimEnd()
    }
    return {
      id: getStableEntryId(sectionName, index, value),
      value: structuredClone(value) as T,
      originalValue: structuredClone(value) as T,
      raw,
      originalIndex: index,
      isNew: false,
    }
  })
}
export function getSectionValue<T>(
  parsed: Record<string, unknown>,
  key: string,
  fallback: T,
): T {
  const value = parsed[key]
  if (value === undefined || value === null) {
    return structuredClone(fallback)
  }
  return structuredClone(value) as T
}
export function createNewEntry<T>(
  section: string,
  value: T,
): EditableEntry<T> {
  const randomPart =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return {
    id: `${section}:new:${randomPart}`,
    value: structuredClone(value),
    originalValue: structuredClone(value),
    raw: '',
    originalIndex: -1,
    isNew: true,
  }
}
