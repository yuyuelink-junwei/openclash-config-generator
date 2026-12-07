import { describe, expect, it, vi } from 'vitest'
import {
  fetchSubscriptionViaWorker,
} from './subscription-worker-client'
function createResponse(
  options: {
    ok: boolean
    status: number
    contentType?: string
    text?: string
    json?: unknown
  },
): Response {
  return {
    ok: options.ok,
    status: options.status,
    headers: new Headers({
      'content-type': options.contentType ?? 'text/plain',
    }),
    text: async () => options.text ?? '',
    json: async () => options.json,
  } as Response
}
describe('subscription-worker-client response formats', () => {
  it('接受 Worker 直接返回的纯文本订阅正文', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        ok: true,
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        text: 'proxies:\n  - name: node-a\n    type: ss\n',
      }),
    )
    const result = await fetchSubscriptionViaWorker(
      {
        url: 'https://subscription.example.com/sub',
      },
      {
        endpoint: 'https://worker.example.com/api/fetch-subscription',
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    )
    expect(result.content).toContain('proxies:')
    expect(result.content).toContain('name: node-a')
    expect(result.contentType).toContain('text/plain')
  })
  it('接受 Worker 返回的 JSON 内容', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        ok: true,
        status: 200,
        contentType: 'application/json',
        json: {
          content: 'proxies: []',
          contentType: 'text/yaml',
          finalUrl: 'https://subscription.example.com/final',
        },
      }),
    )
    const result = await fetchSubscriptionViaWorker(
      {
        url: 'https://subscription.example.com/sub',
      },
      {
        endpoint: 'https://worker.example.com/api/fetch-subscription',
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    )
    expect(result.content).toBe('proxies: []')
    expect(result.contentType).toBe('text/yaml')
    expect(result.finalUrl).toBe(
      'https://subscription.example.com/final',
    )
  })
  it('拒绝空文本响应', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        ok: true,
        status: 200,
        contentType: 'text/plain',
        text: '',
      }),
    )
    await expect(
      fetchSubscriptionViaWorker(
        {
          url: 'https://subscription.example.com/sub',
        },
        {
          endpoint: 'https://worker.example.com/api/fetch-subscription',
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toThrow('Worker 返回的订阅正文为空')
  })
  it('拒绝无法解析的 JSON 响应', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': 'application/json',
      }),
      json: async () => {
        throw new Error('invalid json')
      },
    } as unknown as Response)
    await expect(
      fetchSubscriptionViaWorker(
        {
          url: 'https://subscription.example.com/sub',
        },
        {
          endpoint: 'https://worker.example.com/api/fetch-subscription',
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toThrow('Worker 返回的 JSON 无法解析')
  })
})
