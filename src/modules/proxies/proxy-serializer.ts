import yaml from 'js-yaml'
import type { AnyProxyNode } from '../../core/schema'

// Bookkeeping keys from the app's data model. They must never be written
// into generated mihomo YAML: mihomo rejects unknown fields like `id`
// on a proxy, and they leak internal UUIDs into the exported config.
export const INTERNAL_PROXY_KEYS = ['id', 'source', 'enabled'] as const

// Canonical key order, taken from the template's own nodes
// (public/templates/yuyuelink.yaml): name, type, server, port first,
// then protocol fields in the order the template uses them.
//   vless:     name, type, server, port, uuid, flow, udp, tls,
//              servername, reality-opts, client-fingerprint
//   wireguard: name, type, server, port, ip, private-key, public-key,
//              allowed-ips, udp, mtu, persistent-keepalive,
//              remote-dns-resolve, dns
// Other protocols follow the same principle (identity fields, then
// transport / TLS, then extras). `dialer-proxy` always goes last,
// matching the template's chain nodes.
const HEAD_KEYS = ['name', 'type', 'server', 'port']
const TYPE_FIELD_ORDER: Record<string, string[]> = {
  vless: [
    'uuid',
    'flow',
    'udp',
    'tls',
    'servername',
    'reality-opts',
    'client-fingerprint',
    'network',
    'ws-opts',
    'grpc-opts',
  ],
  vmess: [
    'uuid',
    'alterId',
    'cipher',
    'udp',
    'tls',
    'servername',
    'network',
    'ws-opts',
    'grpc-opts',
    'client-fingerprint',
  ],
  ss: ['cipher', 'password', 'plugin', 'plugin-opts', 'udp'],
  trojan: [
    'password',
    'sni',
    'alpn',
    'network',
    'ws-opts',
    'grpc-opts',
    'udp',
  ],
  hysteria2: [
    'password',
    'sni',
    'obfs',
    'obfs-password',
    'up',
    'down',
    'udp',
  ],
  wireguard: [
    'ip',
    'private-key',
    'public-key',
    'allowed-ips',
    'udp',
    'mtu',
    'persistent-keepalive',
    'remote-dns-resolve',
    'dns',
  ],
}
const TAIL_KEYS = ['dialer-proxy']

function isInternalKey(key: string): boolean {
  return (INTERNAL_PROXY_KEYS as readonly string[]).includes(key)
}

export function stripInternalKeys(
  record: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (isInternalKey(key)) {
      continue
    }
    out[key] = value
  }
  return out
}

// Drop internal bookkeeping keys and reorder the remaining keys into
// the template's order. Unknown keys keep their original relative order
// after the known ones, so future mihomo fields survive a round-trip.
export function sanitizeProxyNode(
  node: Record<string, unknown>,
): Record<string, unknown> {
  const raw =
    node.raw !== null &&
    typeof node.raw === 'object' &&
    !Array.isArray(node.raw)
      ? (node.raw as Record<string, unknown>)
      : node
  const order = [
    ...HEAD_KEYS,
    ...(TYPE_FIELD_ORDER[String(raw.type ?? '')] ?? []),
    ...TAIL_KEYS,
  ]
  const out: Record<string, unknown> = {}
  const seen = new Set<string>()
  for (const key of order) {
    if (key in raw && !isInternalKey(key)) {
      out[key] = raw[key]
      seen.add(key)
    }
  }
  for (const [key, value] of Object.entries(raw)) {
    if (seen.has(key) || isInternalKey(key)) {
      continue
    }
    out[key] = value
  }
  return out
}

export function serializeProxy(proxy: AnyProxyNode): string {
  const data = sanitizeProxyNode(
    proxy as unknown as Record<string, unknown>,
  )
  return yaml
    .dump([data], {
      noRefs: true,
      lineWidth: -1,
      noCompatMode: true,
      sortKeys: false,
    })
    .trimEnd()
}

export function serializeProxies(proxies: AnyProxyNode[]): string {
  return proxies
    .filter((proxy) => {
      const enabled = (proxy as unknown as Record<string, unknown>)
        .enabled
      return enabled !== false
    })
    .map(serializeProxy)
    .join('\n')
}
