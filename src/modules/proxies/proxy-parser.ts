import type { AnyProxyNode } from '../../core/schema'

function decodeBase64(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}
function decodeBase64Safe(value: string): string {
  try { return decodeBase64(value) }
  catch { throw new Error('Base64 解码失败') }
}
function getName(url: URL, fallback: string): string {
  return url.hash ? decodeURIComponent(url.hash.slice(1)) : fallback
}
function getTransport(params: URLSearchParams): Record<string, unknown> {
  const network = params.get('type') || 'tcp'
  if (network === 'tcp') { return {} }
  if (network === 'ws') {
    return {
      network: 'ws',
      'ws-opts': {
        path: params.get('path') || '/',
        ...(params.get('host') ? { headers: { Host: params.get('host') } } : {})
      }
    }
  }
  if (network === 'grpc') {
    return {
      network: 'grpc',
      'grpc-opts': { 'grpc-service-name': params.get('serviceName') || '' }
    }
  }
  throw new Error(`暂不支持的传输方式:${network}`)
}
function parseSS(raw: string): AnyProxyNode {
  const body = raw.slice(5)
  const fragmentIndex = body.indexOf('#')
  const queryIndex = body.indexOf('?')
  const endIndex = [fragmentIndex, queryIndex].filter(index => index >= 0)
  const mainEnd = endIndex.length ? Math.min(...endIndex) : body.length
  const main = body.slice(0, mainEnd)
  const fragment = fragmentIndex >= 0 ? body.slice(fragmentIndex + 1) : ''
  let credentials = ''
  let endpoint = ''
  if (main.includes('@')) {
    const at = main.lastIndexOf('@')
    credentials = main.slice(0, at)
    endpoint = main.slice(at + 1)
    try {
      credentials = decodeURIComponent(credentials)
      if (!credentials.includes(':')) { credentials = decodeBase64Safe(credentials) }
    } catch {
      credentials = decodeBase64Safe(main.slice(0, at))
    }
  } else {
    const decoded = decodeBase64Safe(main)
    const at = decoded.lastIndexOf('@')
    if (at < 0) { throw new Error('SS 链接缺少服务器信息') }
    credentials = decoded.slice(0, at)
    endpoint = decoded.slice(at + 1)
  }
  const separator = credentials.indexOf(':')
  if (separator < 0) { throw new Error('SS 用户信息格式错误') }
  const cipher = credentials.slice(0, separator)
  const password = credentials.slice(separator + 1)
  if (!cipher || !password || !endpoint) { throw new Error('SS 节点参数不完整') }
  const address = new URL(`http://${endpoint}`)
  if (!address.port) { throw new Error('SS 节点缺少端口') }
  return {
    name: fragment ? decodeURIComponent(fragment) : 'SS 节点',
    type: 'ss', server: address.hostname, port: Number(address.port),
    cipher, password, udp: true
  }
}
function parseVmess(raw: string): AnyProxyNode {
  const decoded = decodeBase64Safe(raw.slice(8))
  const data = JSON.parse(decoded)
  if (!data.add || !data.port || !data.id) { throw new Error('VMess 节点缺少必要字段') }
  const node: Record<string, unknown> = {
    name: data.ps || 'VMess 节点', type: 'vmess',
    server: data.add, port: Number(data.port), uuid: data.id,
    alterId: Number(data.aid || 0), cipher: data.scy || 'auto',
    udp: true
  }
  const network = data.net || 'tcp'
  if (network === 'ws') {
    node.network = 'ws'
    node['ws-opts'] = { path: data.path || '/', headers: data.host ? { Host: data.host } : {} }
  } else if (network === 'grpc') {
    node.network = 'grpc'
    node['grpc-opts'] = { 'grpc-service-name': data.path || '' }
  } else if (network !== 'tcp') {
    throw new Error(`暂不支持 VMess 传输方式:${network}`)
  }
  if (data.tls === 'tls') {
    node.tls = true
    node.servername = data.sni || data.host || data.add
  }
  return node as unknown as AnyProxyNode
}
function parseVless(raw: string): AnyProxyNode {
  const url = new URL(raw)
  const params = url.searchParams
  if (!url.username) { throw new Error('VLESS 缺少 UUID') }
  const node: Record<string, unknown> = {
    name: getName(url, 'VLESS 节点'), type: 'vless',
    server: url.hostname, port: Number(url.port || 443),
    uuid: decodeURIComponent(url.username),
    udp: true, ...getTransport(params)
  }
  const security = params.get('security')
  if (security && security !== 'none' && security !== 'tls' && security !== 'reality') {
    throw new Error(`暂不支持 VLESS security:${security}`)
  }
  if (security === 'tls' || security === 'reality') {
    node.tls = true
    node.servername = params.get('sni') || params.get('serverName') || url.hostname
  }
  if (params.has('fp')) { node['client-fingerprint'] = params.get('fp') }
  if (params.has('flow')) { node.flow = params.get('flow') }
  if (security === 'reality') {
    node['reality-opts'] = { 'public-key': params.get('pbk') || '', 'short-id': params.get('sid') || '' }
  }
  return node as unknown as AnyProxyNode
}
function parseTrojan(raw: string): AnyProxyNode {
  const url = new URL(raw)
  const params = url.searchParams
  if (!url.username) { throw new Error('Trojan 缺少密码') }
  const security = params.get('security')
  if (security && security !== 'tls' && security !== 'none') {
    throw new Error(`暂不支持 Trojan security:${security}`)
  }
  const node: Record<string, unknown> = {
    name: getName(url, 'Trojan 节点'), type: 'trojan',
    server: url.hostname, port: Number(url.port || 443),
    password: decodeURIComponent(url.username),
    udp: true, ...getTransport(params)
  }
  node.sni = params.get('sni') || url.hostname
  if (params.has('alpn')) { node.alpn = params.get('alpn')!.split(',') }
  return node as unknown as AnyProxyNode
}
function parseHysteria2(raw: string): AnyProxyNode {
  const normalized = raw.replace(/^hy2:\/\//, 'hysteria2://')
  const url = new URL(normalized)
  const params = url.searchParams
  if (!url.username) { throw new Error('Hysteria2 缺少密码') }
  const node: Record<string, unknown> = {
    name: getName(url, 'Hysteria2 节点'), type: 'hysteria2',
    server: url.hostname, port: Number(url.port || 443),
    password: decodeURIComponent(url.username),
    udp: true
  }
  if (params.has('sni')) { node.sni = params.get('sni') }
  if (params.has('obfs')) { node.obfs = params.get('obfs') }
  if (params.has('obfs-password')) { node['obfs-password'] = params.get('obfs-password') }
  if (params.has('up')) { node.up = params.get('up') }
  if (params.has('down')) { node.down = params.get('down') }
  return node as unknown as AnyProxyNode
}
export function parseShareLink(raw: string): AnyProxyNode {
  const value = raw.trim()
  if (!value) { throw new Error('分享链接不能为空') }
  if (value.startsWith('ss://')) { return parseSS(value) }
  if (value.startsWith('vmess://')) { return parseVmess(value) }
  if (value.startsWith('vless://')) { return parseVless(value) }
  if (value.startsWith('trojan://')) { return parseTrojan(value) }
  if (value.startsWith('hysteria2://') || value.startsWith('hy2://')) { return parseHysteria2(value) }
  throw new Error('暂不支持该分享链接协议')
}
