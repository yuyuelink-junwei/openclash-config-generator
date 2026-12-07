export interface DecodeResult {
  content: string
  wasBase64: boolean
}
function normalizeBase64(input: string): string {
  const compact = input
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const remainder = compact.length % 4
  if (remainder === 0) {
    return compact
  }
  return compact + '='.repeat(4 - remainder)
}
function decodeBase64Bytes(input: string): Uint8Array {
  const normalized = normalizeBase64(input)
  if (!normalized) {
    return new Uint8Array()
  }
  const binary = atob(normalized)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}
function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', {
    fatal: true,
  }).decode(bytes)
}
export function decodeBase64Text(input: string): string {
  return decodeUtf8(decodeBase64Bytes(input))
}
export function looksLikeBase64Subscription(input: string): boolean {
  const compact = input.replace(/\s+/g, '')
  if (compact.length < 16) {
    return false
  }
  if (/^(ss|vmess|vless|trojan|hysteria2|hy2):\/\//i.test(input.trim())) {
    return false
  }
  if (/^(proxies|proxy-groups|rules|dns):/m.test(input)) {
    return false
  }
  if (/^[\[{]/.test(input.trim())) {
    return false
  }
  if (!/^[A-Za-z0-9+/_=-]+$/.test(compact)) {
    return false
  }
  try {
    const decoded = decodeBase64Text(compact).trim()
    if (!decoded) {
      return false
    }
    return (
      /^(ss|vmess|vless|trojan|hysteria2|hy2):\/\//im.test(decoded) ||
      /^proxies:\s*$/m.test(decoded) ||
      /^proxy-groups:\s*$/m.test(decoded)
    )
  } catch {
    return false
  }
}
export function decodeSubscriptionContent(
  input: string,
): DecodeResult {
  const trimmed = input.trim()
  if (!trimmed) {
    return {
      content: '',
      wasBase64: false,
    }
  }
  if (looksLikeBase64Subscription(trimmed)) {
    return {
      content: decodeBase64Text(trimmed),
      wasBase64: true,
    }
  }
  return {
    content: trimmed,
    wasBase64: false,
  }
}
