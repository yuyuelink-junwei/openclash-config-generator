export interface Env {
  ALLOWED_HOSTS: string
  ALLOWED_ORIGINS: string
  MAX_BODY_SIZE?: string
}
const MAX_REDIRECTS = 3
const DEFAULT_MAX_SIZE = 5 * 1024 * 1024
function json(data: unknown, status = 200, origin = '*'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json;charset=utf-8',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
      'Cache-Control': 'no-store'
    }
  })
}
function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin')
  if (!origin) { return null }
  const allowed = env.ALLOWED_ORIGINS.split(',').map(value => value.trim()).filter(Boolean)
  return allowed.includes(origin) ? origin : null
}
function validateUrl(input: string, env: Env): URL {
  const url = new URL(input)
  if (url.protocol !== 'https:') { throw new Error('仅允许 HTTPS 订阅地址') }
  if (url.username || url.password) { throw new Error('不允许 URL 内嵌认证信息') }
  const allowedHosts = env.ALLOWED_HOSTS.split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
  if (!allowedHosts.includes(url.hostname.toLowerCase())) { throw new Error('订阅域名不在允许列表中') }
  return url
}
async function fetchSubscription(initialUrl: URL, env: Env): Promise<Response> {
  let currentUrl = initialUrl
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const response = await fetch(currentUrl.toString(), {
      method: 'GET', redirect: 'manual',
      headers: { 'User-Agent': 'clash.meta' },
      signal: AbortSignal.timeout(15000)
    })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location')
      if (!location) { throw new Error('重定向地址缺失') }
      if (i === MAX_REDIRECTS) { throw new Error('重定向次数超出限制') }
      currentUrl = validateUrl(new URL(location, currentUrl).toString(), env)
      continue
    }
    if (!response.ok) { throw new Error(`订阅服务器返回 HTTP ${response.status}`) }
    return response
  }
  throw new Error('订阅请求失败')
}
async function readLimited(response: Response, maxSize: number): Promise<string> {
  const declaredSize = Number(response.headers.get('Content-Length') || 0)
  if (declaredSize > maxSize) { throw new Error('订阅内容超过大小限制') }
  if (!response.body) { throw new Error('订阅响应为空') }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) { break }
      total += value.length
      if (total > maxSize) { await reader.cancel(); throw new Error('订阅内容超过大小限制') }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length }
  return new TextDecoder().decode(merged)
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = allowedOrigin(request, env)
    if (request.method === 'OPTIONS') {
      if (!origin) { return new Response(null, { status: 403 }) }
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin'
        }
      })
    }
    if (!origin) { return json({ error: 'Origin 不允许' }, 403, 'null') }
    if (request.method !== 'POST') { return json({ error: 'Method Not Allowed' }, 405, origin) }
    if (new URL(request.url).pathname !== '/api/fetch-subscription') {
      return json({ error: 'Not Found' }, 404, origin)
    }
    try {
      const body = await request.json() as { url?: string }
      if (typeof body.url !== 'string' || !body.url) { throw new Error('缺少订阅 URL') }
      const url = validateUrl(body.url, env)
      const response = await fetchSubscription(url, env)
      const maxSize = Number(env.MAX_BODY_SIZE || DEFAULT_MAX_SIZE)
      const content = await readLimited(response, maxSize)
      return json({ content, contentType: response.headers.get('Content-Type') || 'text/plain' }, 200, origin)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : '订阅请求失败' }, 400, origin)
    }
  }
}
