import yaml from 'js-yaml'

export interface LoadedTemplate {
  name: string
  source: string
  parsed: Record<string, unknown>
}

let cachedTemplate: LoadedTemplate | null = null

export async function loadTemplate(): Promise<LoadedTemplate> {
  if (cachedTemplate) { return cachedTemplate }
  const response = await fetch(`${import.meta.env.BASE_URL}templates/yuyuelink.yaml`)
  if (!response.ok) { throw new Error(`模板加载失败:HTTP ${response.status}`) }
  const source = await response.text()
  const parsed = yaml.load(source, { schema: yaml.DEFAULT_SCHEMA })
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('模板不是有效的 YAML 对象')
  }
  cachedTemplate = { name: 'yuyuelink', source, parsed: parsed as Record<string, unknown> }
  return cachedTemplate
}

export function setTemplateForTesting(template: LoadedTemplate | null): void {
  cachedTemplate = template
}
