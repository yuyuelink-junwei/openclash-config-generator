import yaml from 'js-yaml'
import { parseConfigDocument } from './config-document'
import { renderConfigSections } from './yaml-section-patcher'
import type { ConfigState } from './schema'
export interface GenerateConfigResult {
  yaml: string
  parsed: Record<string, unknown>
}
export function generateConfig(
  state: ConfigState,
  dirtySections: Set<string>,
): GenerateConfigResult {
  const document = parseConfigDocument(state.templateSource)
  const output = renderConfigSections(
    document,
    state,
    dirtySections,
  )
  const parsedValue = yaml.load(output, {
    schema: yaml.DEFAULT_SCHEMA,
  })
  if (
    parsedValue === null ||
    typeof parsedValue !== 'object' ||
    Array.isArray(parsedValue)
  ) {
    throw new Error('生成的 YAML 根节点必须是 mapping')
  }
  return {
    yaml: output,
    parsed: parsedValue as Record<string, unknown>,
  }
}
