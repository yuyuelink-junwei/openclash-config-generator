import type {
  MihomoSnifferConfig,
  WebRtcEditorState,
  WebRtcRuleEditor,
  WebRtcRuleResult,
} from './webrtc-types'
export const TEMPLATE_WEBRTC_DOMAIN_REGEX =
  '(^|\\.)(stun|turn)[0-9]*\\.'
export const TEMPLATE_WEBRTC_PORTS = [
  '3478',
  '3479',
  '5349',
]
export const DEFAULT_HTTP_SNIFF_PORTS = [
  '80',
  '8080-8880',
]
export const DEFAULT_TLS_SNIFF_PORTS = [
  '443',
  '8443',
]
export const DEFAULT_QUIC_SNIFF_PORTS = [
  '443',
  '8443',
]
export const DEFAULT_WEBRTC_EDITOR: WebRtcEditorState = {
  rulesEnabled: true,
  snifferEnabled: true,
  domainRegex: TEMPLATE_WEBRTC_DOMAIN_REGEX,
  portsText: TEMPLATE_WEBRTC_PORTS.join('\n'),
  domainSuffixesText: '',
  parsePureIp: true,
  forceDnsMapping: false,
  overrideDestination: false,
  httpSniffEnabled: true,
  tlsSniffEnabled: true,
  quicSniffEnabled: true,
  httpPortsText: DEFAULT_HTTP_SNIFF_PORTS.join('\n'),
  tlsPortsText: DEFAULT_TLS_SNIFF_PORTS.join('\n'),
  quicPortsText: DEFAULT_QUIC_SNIFF_PORTS.join('\n'),
  httpOverrideDestination: true,
}
export class WebRtcConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WebRtcConfigError'
  }
}
function splitLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}
function parsePortToken(token: string): string | null {
  const normalized = token.trim()
  if (/^\d+$/.test(normalized)) {
    const port = Number(normalized)
    if (port < 1 || port > 65535) {
      return null
    }
    return String(port)
  }
  const rangeMatch = normalized.match(/^(\d+)-(\d+)$/)
  if (!rangeMatch) {
    return null
  }
  const start = Number(rangeMatch[1])
  const end = Number(rangeMatch[2])
  if (
    start < 1
    || end > 65535
    || start > end
  ) {
    return null
  }
  return `${start}-${end}`
}
export function parsePortLines(text: string): string[] {
  const tokens = splitLines(text)
  const result: string[] = []
  for (const token of tokens) {
    const parsed = parsePortToken(token)
    if (!parsed) {
      throw new WebRtcConfigError(
        `端口格式无效:${token}。请使用 3478 或 8080-8880 格式。`,
      )
    }
    if (!result.includes(parsed)) {
      result.push(parsed)
    }
  }
  return result
}
function validateRegex(pattern: string): void {
  if (!pattern.trim()) {
    throw new WebRtcConfigError('STUN/TURN 域名正则不能为空。')
  }
  try {
    new RegExp(pattern)
  } catch {
    throw new WebRtcConfigError(
      `STUN/TURN 域名正则格式错误:${pattern}`,
    )
  }
  if (pattern.includes(',')) {
    throw new WebRtcConfigError(
      '域名正则不能包含逗号,因为逗号是 mihomo 规则的字段分隔符。',
    )
  }
}
function validateDomainSuffix(domain: string): void {
  if (!domain || domain.includes(',')) {
    throw new WebRtcConfigError(
      `域名后缀格式无效:${domain}`,
    )
  }
  if (
    !/^(?:\*\.)?(?:\+\.)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.?$/.test(
      domain,
    )
  ) {
    throw new WebRtcConfigError(
      `域名后缀格式无效:${domain}`,
    )
  }
}
export function parseDomainSuffixLines(
  text: string,
): string[] {
  const domains = splitLines(text)
  const result: string[] = []
  for (const domain of domains) {
    validateDomainSuffix(domain)
    if (!result.includes(domain)) {
      result.push(domain)
    }
  }
  return result
}
export function buildWebRtcRules(
  editor: WebRtcRuleEditor,
): WebRtcRuleResult {
  const errors: string[] = []
  const rules: string[] = []
  try {
    validateRegex(editor.domainRegex)
    rules.push(
      `DOMAIN-REGEX,${editor.domainRegex},REJECT`,
    )
  } catch (error) {
    errors.push(
      error instanceof Error ? error.message : '域名正则无效。',
    )
  }
  for (const rawPort of editor.ports) {
    const parsed = parsePortToken(rawPort)
    if (!parsed) {
      errors.push(`端口格式无效:${rawPort}`)
      continue
    }
    rules.push(`DST-PORT,${parsed},REJECT`)
  }
  for (const rawDomain of editor.domainSuffixes) {
    try {
      validateDomainSuffix(rawDomain)
      rules.push(`DOMAIN-SUFFIX,${rawDomain},REJECT`)
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : '域名后缀无效。',
      )
    }
  }
  return {
    rules: [...new Set(rules)],
    errors,
  }
}
export function buildSnifferConfig(
  editor: WebRtcEditorState,
  existing: Record<string, unknown> = {},
): MihomoSnifferConfig {
  const sniff: MihomoSnifferConfig['sniff'] = {
    ...(
      existing.sniff
      && typeof existing.sniff === 'object'
      && !Array.isArray(existing.sniff)
        ? existing.sniff as Record<string, unknown>
        : {}
    ),
  }
  if (editor.httpSniffEnabled) {
    sniff.HTTP = {
      ...(
        sniff.HTTP
        && typeof sniff.HTTP === 'object'
          ? sniff.HTTP
          : {}
      ),
      ports: parsePortLines(editor.httpPortsText),
      'override-destination': editor.httpOverrideDestination,
    }
  } else {
    delete sniff.HTTP
  }
  if (editor.tlsSniffEnabled) {
    sniff.TLS = {
      ...(
        sniff.TLS
        && typeof sniff.TLS === 'object'
          ? sniff.TLS
          : {}
      ),
      ports: parsePortLines(editor.tlsPortsText),
    }
  } else {
    delete sniff.TLS
  }
  if (editor.quicSniffEnabled) {
    sniff.QUIC = {
      ...(
        sniff.QUIC
        && typeof sniff.QUIC === 'object'
          ? sniff.QUIC
          : {}
      ),
      ports: parsePortLines(editor.quicPortsText),
    }
  } else {
    delete sniff.QUIC
  }
  return {
    ...existing,
    enable: editor.snifferEnabled,
    'parse-pure-ip': editor.parsePureIp,
    'force-dns-mapping': editor.forceDnsMapping,
    'override-destination': editor.overrideDestination,
    sniff,
  } as MihomoSnifferConfig
}
export function createWebRtcEditorState(
  existingSniffer?: Record<string, unknown>,
): WebRtcEditorState {
  const editor = structuredClone(DEFAULT_WEBRTC_EDITOR)
  if (!existingSniffer) {
    return editor
  }
  const sniff = (
    existingSniffer.sniff
    && typeof existingSniffer.sniff === 'object'
    && !Array.isArray(existingSniffer.sniff)
  )
    ? existingSniffer.sniff as Record<string, unknown>
    : {}
  const http = sniff.HTTP as Record<string, unknown> | undefined
  const tls = sniff.TLS as Record<string, unknown> | undefined
  const quic = sniff.QUIC as Record<string, unknown> | undefined
  editor.snifferEnabled = existingSniffer.enable === true
  editor.parsePureIp =
    existingSniffer['parse-pure-ip'] === true
  editor.forceDnsMapping =
    existingSniffer['force-dns-mapping'] === true
  editor.overrideDestination =
    existingSniffer['override-destination'] === true
  editor.httpSniffEnabled = Boolean(http)
  editor.tlsSniffEnabled = Boolean(tls)
  editor.quicSniffEnabled = Boolean(quic)
  if (Array.isArray(http?.ports)) {
    editor.httpPortsText = http.ports.join('\n')
  }
  if (Array.isArray(tls?.ports)) {
    editor.tlsPortsText = tls.ports.join('\n')
  }
  if (Array.isArray(quic?.ports)) {
    editor.quicPortsText = quic.ports.join('\n')
  }
  editor.httpOverrideDestination =
    http?.['override-destination'] === true
  return editor
}
export function mergeWebRtcRules(
  currentRules: string[],
  generatedRules: string[],
): string[] {
  const result = [...currentRules]
  const existing = new Set(currentRules)
  for (const rule of generatedRules) {
    if (!existing.has(rule)) {
      result.push(rule)
      existing.add(rule)
    }
  }
  return result
}
export function hasWebRtcRule(
  rules: string[],
  rule: string,
): boolean {
  return rules.includes(rule)
}
