import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  buildSeedanceVideoTaskBody,
  generateEcloudSeedanceVideo,
  type SeedanceVideoInputImage,
} from '../src/ecloud-seedance-video.js'

const signal = new AbortController().signal
const image: SeedanceVideoInputImage = { data: new Uint8Array([1, 2, 3]), mediaType: 'image/png' }
const videoBytes = new Uint8Array([9, 8, 7, 6])

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function baseOptions() {
  return {
    apiKey: 'sk-token-plan-secret',
    baseURL: 'https://tp.example.test/tokenplan',
    model: 'doubao-seedance-2.5',
    mode: 'text' as const,
    prompt: 'a camera drifts over a quiet lake',
    images: [] as SeedanceVideoInputImage[],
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

describe('buildSeedanceVideoTaskBody', () => {
  it('builds the model-specific Seedance request body', () => {
    expect(buildSeedanceVideoTaskBody({
      model: 'doubao-seedance-2.5', mode: 'text', prompt: '  a drifting shot  ', images: [],
      ratio: '16:9', resolution: '720p', durationSeconds: 8, generateAudio: false, watermark: true,
    })).toEqual({
      model: 'doubao-seedance-2.5',
      content: [{ type: 'text', text: 'a drifting shot' }],
      ratio: '16:9',
      resolution: '720p',
      duration: 8,
      generate_audio: false,
      watermark: true,
    })
  })

  it('maps image-conditioned modes to ordered roles', () => {
    const body = buildSeedanceVideoTaskBody({
      model: 'doubao-seedance-2.0', mode: 'first_last', prompt: 'p', images: [image, image],
      ratio: 'adaptive', resolution: '720p', durationSeconds: 5, generateAudio: true, watermark: false,
    })
    expect((body.content as Array<Record<string, unknown>>).map(item => item.role).filter(Boolean))
      .toEqual(['first_frame', 'last_frame'])
  })

  it('rejects wrong image counts before any request', () => {
    const base = { model: 'm', prompt: 'p', ratio: 'adaptive', resolution: '720p', durationSeconds: 5, generateAudio: true, watermark: false }
    expect(() => buildSeedanceVideoTaskBody({ ...base, mode: 'text', images: [image] })).toThrow('does not accept input images')
    expect(() => buildSeedanceVideoTaskBody({ ...base, mode: 'first_frame', images: [] })).toThrow('exactly 1 image')
    expect(() => buildSeedanceVideoTaskBody({ ...base, mode: 'first_last', images: [image] })).toThrow('exactly 2 images')
  })
})

describe('generateEcloudSeedanceVideo', () => {
  it('uses the Token Plan /api/v3 Seedance route and streams the MP4', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/tokenplan/api/v3/contents/generations/tasks') && init?.method === 'POST') {
        return jsonResponse({ id: 'cgt-seedance-1' })
      }
      if (url.includes('/tokenplan/api/v3/contents/generations/tasks/cgt-seedance-1')) {
        return jsonResponse({
          id: 'cgt-seedance-1',
          status: 'succeeded',
          content: { video_url: 'https://cdn.example.test/seedance.mp4' },
        })
      }
      if (url === 'https://cdn.example.test/seedance.mp4') {
        return new Response(videoBytes, { headers: { 'content-type': 'video/mp4' } })
      }
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const saved: Uint8Array[] = []
    const save = vi.fn(async ({ chunks }: { chunks: AsyncIterable<Uint8Array> }) => {
      for await (const chunk of chunks) saved.push(chunk)
      return { savedTo: '/workspace/seedance.mp4', bytes: videoBytes.byteLength }
    })

    const result = await generateEcloudSeedanceVideo({ ...baseOptions(), save })

    expect(result).toEqual({
      taskId: 'cgt-seedance-1',
      mediaType: 'video/mp4',
      savedTo: '/workspace/seedance.mp4',
      bytes: videoBytes.byteLength,
    })
    expect(Buffer.concat(saved.map(chunk => Buffer.from(chunk)))).toEqual(Buffer.from(videoBytes))

    const [submitUrl, submitInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(submitUrl).toBe('https://tp.example.test/tokenplan/api/v3/contents/generations/tasks')
    const headers = submitInit.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer sk-token-plan-secret')
    expect(headers['x-dashscope-async']).toBeUndefined()
    expect(JSON.parse(String(submitInit.body))).toMatchObject({
      model: 'doubao-seedance-2.5',
      content: [{ type: 'text', text: 'a camera drifts over a quiet lake' }],
      ratio: '16:9',
      resolution: '720p',
      duration: 5,
      generate_audio: true,
      watermark: false,
    })

    const [queryUrl, queryInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(queryUrl).toBe('https://tp.example.test/tokenplan/api/v3/contents/generations/tasks/cgt-seedance-1')
    expect((queryInit.headers as Record<string, string>).authorization).toBe('Bearer sk-token-plan-secret')

    const [downloadUrl, downloadInit] = fetchMock.mock.calls[2] as unknown as [string, RequestInit]
    expect(downloadUrl).toBe('https://cdn.example.test/seedance.mp4')
    expect(downloadInit.headers).toBeUndefined()
  })

  it('reports a failed task and never downloads', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') return jsonResponse({ id: 'cgt-failed' })
      if (url.includes('/cgt-failed')) {
        return jsonResponse({
          id: 'cgt-failed',
          status: 'failed',
          error: { code: 'InvalidParameter', message: 'bad prompt' },
        })
      }
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const save = vi.fn(async () => ({ savedTo: '/never', bytes: 0 }))

    await expect(generateEcloudSeedanceVideo({ ...baseOptions(), save }))
      .rejects.toThrow('cgt-failed failed: InvalidParameter: bad prompt')
    expect(save).not.toHaveBeenCalled()
  })

  it('never retries task creation and redacts the key from errors', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: { message: 'bad key sk-token-plan-secret' } }, 500))
    vi.stubGlobal('fetch', fetchMock)

    const error = await generateEcloudSeedanceVideo({
      ...baseOptions(),
      save: async () => ({ savedTo: '/never', bytes: 0 }),
    }).catch(cause => cause)

    expect(String(error)).toContain('500')
    expect(String(error)).not.toContain('sk-token-plan-secret')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
