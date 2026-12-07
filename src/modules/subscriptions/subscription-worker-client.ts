export interface WorkerSubscriptionRequest {
  url: string
}
export interface WorkerSubscriptionResponse {
  content: string
  contentType?: string
  finalUrl?: string
}
export interface SubscriptionWorkerOptions {
  endpoint: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}
export class SubscriptionWorkerError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SubscriptionWorkerError'
  }
}
function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  )
}
async function readWorkerResponse(
  response: Response,
): Promise<WorkerSubscriptionResponse> {
  const responseContentType =
    response.headers?.get('content-type') ?? ''
  const hasJsonReader =
    typeof (response as Response & {
      json?: () => Promise<unknown>
    }).json === 'function'
  const shouldReadJson =
    responseContentType.includes('application/json') ||
    (!response.headers && hasJsonReader)
  if (shouldReadJson) {
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new SubscriptionWorkerError(
        'Worker 返回的 JSON 无法解析',
      )
    }
    if (!isRecord(payload)) {
      throw new SubscriptionWorkerError(
        'Worker 返回的数据不是 JSON 对象',
      )
    }
    if (typeof payload.content !== 'string') {
      throw new SubscriptionWorkerError(
        'Worker 响应缺少 content 字符串',
      )
    }
    return {
      content: payload.content,
      contentType:
        typeof payload.contentType === 'string'
          ? payload.contentType
          : undefined,
      finalUrl:
        typeof payload.finalUrl === 'string'
          ? payload.finalUrl
          : undefined,
    }
  }
  const content = await response.text()
  if (!content) {
    throw new SubscriptionWorkerError(
      'Worker 返回的订阅正文为空',
    )
  }
  return {
    content,
    contentType: responseContentType || undefined,
  }
}
export async function fetchSubscriptionViaWorker(
  request: WorkerSubscriptionRequest,
  options: SubscriptionWorkerOptions,
): Promise<WorkerSubscriptionResponse> {
  const endpoint = options.endpoint.trim()
  if (!endpoint) {
    throw new SubscriptionWorkerError(
      '尚未配置 Cloudflare Worker endpoint',
    )
  }
  let parsedEndpoint: URL
  try {
    parsedEndpoint = new URL(endpoint)
  } catch {
    throw new SubscriptionWorkerError(
      'Cloudflare Worker endpoint 不是有效 URL',
    )
  }
  if (parsedEndpoint.protocol !== 'https:') {
    throw new SubscriptionWorkerError(
      'Cloudflare Worker endpoint 必须使用 HTTPS',
    )
  }
  let targetUrl: URL
  try {
    targetUrl = new URL(request.url)
  } catch {
    throw new SubscriptionWorkerError(
      '订阅 URL 格式无效',
    )
  }
  if (targetUrl.protocol !== 'https:') {
    throw new SubscriptionWorkerError(
      '订阅 URL 必须使用 HTTPS',
    )
  }
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 15000
  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(),
    timeoutMs,
  )
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        url: targetUrl.toString(),
      } satisfies WorkerSubscriptionRequest),
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new SubscriptionWorkerError(
        `Worker 请求失败:HTTP ${response.status}`,
      )
    }
    return await readWorkerResponse(response)
  } catch (error) {
    if (error instanceof SubscriptionWorkerError) {
      throw error
    }
    if (
      error instanceof DOMException &&
      error.name === 'AbortError'
    ) {
      throw new SubscriptionWorkerError(
        `Worker 请求超时(${timeoutMs} ms)`,
      )
    }
    throw new SubscriptionWorkerError(
      error instanceof Error
        ? `Worker 请求异常:${error.message}`
        : 'Worker 请求异常',
    )
  } finally {
    clearTimeout(timeout)
  }
}
