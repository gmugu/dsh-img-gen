import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  buildEcloudTokenPlanVideoTaskBody,
  generateEcloudTokenPlanVideo,
  type EcloudTokenPlanVideoInputImage,
} from '../src/ecloud-token-plan-video.js'

const signal = new AbortController().signal
const image: EcloudTokenPlanVideoInputImage = { data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' }
const videoBytes = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2])

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function videoResponse(bytes = videoBytes, contentType = 'video/mp4'): Response {
  return new Response(bytes, { status: 200, headers: { 'content-type': contentType } })
}

function baseOptions() {
  return {
    apiKey: 'sk-token-plan-secret',
    baseURL: 'https://tp.example.test/tokenplan',
    routeRule: 'balance' as const,
    mode: 'text' as const,
    prompt: 'a camera drifts over a quiet lake',
    images: [] as EcloudTokenPlanVideoInputImage[],
    ratio: '16:9',
    resolution: '720p',
    durationSeconds: 5,
    generateAudio: true,
    watermark: false,
    timeoutMs: 60_000,
    signal,
    pollIntervalMs: 1,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('buildEcloudTokenPlanVideoTaskBody', () => {
  it('builds a text-to-video video-auto body with upper-case resolution', () => {
    const body = buildEcloudTokenPlanVideoTaskBody({
      mode: 'text',
      prompt: '  a drifting shot  ',
      images: [],
      ratio: '16:9',
      resolution: '720p',
      durationSeconds: 5,
      generateAudio: true,
      watermark: false,
    })

    expect(body).toEqual({
      model: 'video-auto',
      input: { prompt: 'a drifting shot' },
      parameters: {
        resolution: '720P',
        duration: 5,
        ratio: '16:9',
        audio: true,
        watermark: false,
      },
    })
  })

  it('maps image-conditioned modes to ordered media entries', () => {
    const first = buildEcloudTokenPlanVideoTaskBody({
      mode: 'first_frame', prompt: 'p', images: [image], ratio: 'adaptive',
      resolution: '480p', durationSeconds: 4, generateAudio: false, watermark: true,
    })
    const pair = buildEcloudTokenPlanVideoTaskBody({
      mode: 'first_last', prompt: 'p', images: [image, image], ratio: 'adaptive',
      resolution: '1080p', durationSeconds: 4, generateAudio: false, watermark: true,
    })
    const refs = buildEcloudTokenPlanVideoTaskBody({
      mode: 'reference', prompt: 'p', images: [image, image], ratio: 'adaptive',
      resolution: '720p', durationSeconds: 4, generateAudio: true, watermark: false,
    })

    const media = (body: Record<string, unknown>) => (body.input as { media?: Array<Record<string, unknown>> }).media ?? []
    expect(media(first)).toEqual([{ type: 'first_frame', url: 'data:image/png;base64,AQID' }])
    expect(media(pair).map(item => item.type)).toEqual(['first_frame', 'last_frame'])
    expect(media(refs).map(item => item.type)).toEqual(['reference_image', 'reference_image'])
    expect((first.parameters as Record<string, unknown>).resolution).toBe('480P')
  })

  it('rejects wrong image counts before any request is built', () => {
    const base = {
      prompt: 'p', ratio: 'adaptive', resolution: '720p',
      durationSeconds: 5, generateAudio: true, watermark: false,
    }
    expect(() => buildEcloudTokenPlanVideoTaskBody({ ...base, mode: 'text', images: [image] })).toThrow('does not accept input images')
    expect(() => buildEcloudTokenPlanVideoTaskBody({ ...base, mode: 'first_frame', images: [] })).toThrow('exactly 1 image')
    expect(() => buildEcloudTokenPlanVideoTaskBody({ ...base, mode: 'first_last', images: [image] })).toThrow('exactly 2 images')
    expect(() => buildEcloudTokenPlanVideoTaskBody({ ...base, mode: 'reference', images: [] })).toThrow('at least 1 image')
  })
})

describe('generateEcloudTokenPlanVideo', () => {
  it('creates, polls, downloads without forwarding the key, and streams to the sink', async () => {
    let queries = 0
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/tokenplan/api/v1/services/aigc/video-generation/video-synthesis') && init?.method === 'POST') {
        return jsonResponse({ output: { task_id: 'tp-task-1', task_status: 'PENDING' }, request_id: 'req-1' })
      }
      if (url.includes('/tokenplan/api/v1/tasks/tp-task-1')) {
        queries += 1
        if (queries === 1) return jsonResponse({ output: { task_id: 'tp-task-1', task_status: 'RUNNING' } })
        return jsonResponse({
          output: {
            task_id: 'tp-task-1',
            task_status: 'SUCCEEDED',
            video_url: 'https://cdn.example.test/tp.mp4',
          },
        })
      }
      if (url === 'https://cdn.example.test/tp.mp4') return videoResponse()
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const saved: Uint8Array[] = []
    const save = vi.fn(async ({ chunks }: { chunks: AsyncIterable<Uint8Array> }) => {
      for await (const chunk of chunks) saved.push(chunk)
      return { savedTo: '/workspace/tp.mp4', bytes: videoBytes.byteLength }
    })

    const result = await generateEcloudTokenPlanVideo({ ...baseOptions(), routeRule: 'quality', save })

    expect(result).toEqual({
      taskId: 'tp-task-1',
      mediaType: 'video/mp4',
      savedTo: '/workspace/tp.mp4',
      bytes: videoBytes.byteLength,
    })
    expect(Buffer.concat(saved.map(chunk => Buffer.from(chunk)))).toEqual(Buffer.from(videoBytes))
    expect(queries).toBe(2)

    const [submitUrl, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(submitUrl).toBe('https://tp.example.test/tokenplan/api/v1/services/aigc/video-generation/video-synthesis')
    expect(submitInit.headers).toMatchObject({
      authorization: 'Bearer sk-token-plan-secret',
      'x-dashscope-async': 'enable',
      'x-video-auto-rule': 'quality',
    })
    expect(JSON.parse(String(submitInit.body))).toEqual({
      model: 'video-auto',
      input: { prompt: 'a camera drifts over a quiet lake' },
      parameters: { resolution: '720P', duration: 5, ratio: '16:9', audio: true, watermark: false },
    })

    const [, queryInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(queryInit.headers).toMatchObject({ authorization: 'Bearer sk-token-plan-secret' })
    const [downloadUrl, downloadInit] = fetchMock.mock.calls[3] as unknown as [string, RequestInit]
    expect(downloadUrl).toBe('https://cdn.example.test/tp.mp4')
    expect(downloadInit.headers).toBeUndefined()
    expect(JSON.stringify(downloadInit)).not.toContain('sk-token-plan-secret')
  })

  it('surfaces a FAILED video-auto task with its code and message', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') return jsonResponse({ output: { task_id: 'tp-failed', task_status: 'PENDING' } })
      if (url.includes('/tasks/tp-failed')) {
        return jsonResponse({
          output: {
            task_id: 'tp-failed',
            task_status: 'FAILED',
            code: 'InternalError',
            message: '视频生成失败，请重试',
          },
        })
      }
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const save = vi.fn(async () => ({ savedTo: '/never', bytes: 0 }))

    const error = await generateEcloudTokenPlanVideo({ ...baseOptions(), save }).catch(cause => cause)
    expect(String(error)).toContain('tp-failed FAILED: InternalError: 视频生成失败，请重试')
    expect(save).not.toHaveBeenCalled()
  })

  it('treats UNKNOWN as a terminal task state', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') return jsonResponse({ output: { task_id: 'tp-unknown', task_status: 'PENDING' } })
      return jsonResponse({ output: { task_id: 'tp-unknown', task_status: 'UNKNOWN' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(generateEcloudTokenPlanVideo({
      ...baseOptions(),
      save: async () => ({ savedTo: '/never', bytes: 0 }),
    })).rejects.toThrow('tp-unknown UNKNOWN (the task was not found or has expired)')
  })

  it('does not retry task creation and redacts the key from provider errors', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({
      error: { type: 'invalid_authentication_error', message: 'bad key sk-token-plan-secret' },
    }, 403))
    vi.stubGlobal('fetch', fetchMock)

    const error = await generateEcloudTokenPlanVideo({
      ...baseOptions(),
      save: async () => ({ savedTo: '/never', bytes: 0 }),
    }).catch(cause => cause)

    expect(String(error)).toContain('403')
    expect(String(error)).toContain('invalid_authentication_error')
    expect(String(error)).not.toContain('sk-token-plan-secret')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries a transient poll error and succeeds on the next query', async () => {
    let queries = 0
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') return jsonResponse({ output: { task_id: 'tp-retry', task_status: 'PENDING' } })
      if (url.includes('/tasks/tp-retry')) {
        queries += 1
        if (queries === 1) return jsonResponse({ error: { message: 'temporarily busy' } }, 503)
        return jsonResponse({ output: { task_id: 'tp-retry', task_status: 'SUCCEEDED', video_url: 'https://cdn.example.test/retry.mp4' } })
      }
      if (url === 'https://cdn.example.test/retry.mp4') return videoResponse()
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const save = vi.fn(async ({ chunks }: { chunks: AsyncIterable<Uint8Array> }) => {
      let bytes = 0
      for await (const chunk of chunks) bytes += chunk.byteLength
      return { savedTo: '/workspace/retry.mp4', bytes }
    })

    const result = await generateEcloudTokenPlanVideo({ ...baseOptions(), save })
    expect(queries).toBe(2)
    expect(result.savedTo).toBe('/workspace/retry.mp4')
  })

  it('times out while the task is still running', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') return jsonResponse({ output: { task_id: 'tp-timeout', task_status: 'PENDING' } })
      if (url.includes('/tasks/tp-timeout')) return jsonResponse({ output: { task_id: 'tp-timeout', task_status: 'RUNNING' } })
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const save = vi.fn(async () => ({ savedTo: '/never', bytes: 0 }))

    const error = await generateEcloudTokenPlanVideo({
      ...baseOptions(),
      timeoutMs: 20,
      pollIntervalMs: 5,
      save,
    }).catch(cause => cause)

    expect(String(error)).toContain('tp-timeout was still RUNNING')
    expect(save).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE')).toBe(false)
  })
})
