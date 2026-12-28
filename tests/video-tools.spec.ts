import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Config } from '../src/config.js'
import { VIDEO_AUTO_RULES, VIDEO_MODELS } from '../src/video-shared.js'
import { registerVideoTools } from '../src/video-tools.js'

let workspace: string

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'dsh-video-tools-'))
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(workspace, { recursive: true, force: true })
})

function imageRef(id: string, data = [1, 2, 3]): ImageAttachmentRef {
  return {
    attachmentId: id as ImageAttachmentRef['attachmentId'],
    mediaType: 'image/png',
    bytes: data.length,
    width: 32,
    height: 24,
    name: `${id}.png`,
  }
}

function harness(config: Config = {}) {
  const tools: ToolDefinition[] = []
  const readImage = vi.fn(async (ref: ImageAttachmentRef) => ({
    ref,
    data: new Uint8Array(ref.bytes),
  }))
  const resolveCredential = vi.fn(async () => ({ value: 'sk-token-plan-secret' }))
  const ctx = {
    tools: { register: (tool: ToolDefinition) => { tools.push(tool) } },
    credentials: { resolve: resolveCredential },
    attachments: {
      imageLimits: { maxImageBytes: 10 * 1024 * 1024, mediaTypes: ['image/png'] },
      readImage,
    },
  } as unknown as Context
  registerVideoTools(ctx, () => config, { pollIntervalMs: 1 })
  return { tools, readImage, resolveCredential }
}

function toolByName(tools: ToolDefinition[], name: string): ToolDefinition {
  const tool = tools.find(candidate => candidate.name === name)
  if (tool === undefined) throw new Error(`missing tool ${name}`)
  return tool
}

function execAt(root: string | undefined, ...images: string[]): never {
  return {
    signal: new AbortController().signal,
    agent: {
      session: {
        header: root === undefined ? {} : { cwd: root },
        deriveMessages: () => images.length === 0 ? [] : [{
          source: { kind: 'user' },
          content: images.map(id => ({ type: 'image', attachment: imageRef(id) })),
        }],
      },
    },
  } as never
}

function tokenPlanFetch(options: { videoBytes?: Uint8Array } = {}) {
  const bytes = options.videoBytes ?? new Uint8Array([9, 8, 7, 6])
  let submitted: Record<string, unknown> | undefined
  let submittedHeaders: Record<string, string> | undefined
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST' && url.endsWith('/api/v1/services/aigc/video-generation/video-synthesis')) {
      submitted = JSON.parse(String(init.body)) as Record<string, unknown>
      submittedHeaders = init.headers as Record<string, string>
      return new Response(JSON.stringify({ output: { task_id: 'tp-tool-1', task_status: 'PENDING' } }), {
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.includes('/api/v1/tasks/tp-tool-1')) {
      return new Response(JSON.stringify({
        output: {
          task_id: 'tp-tool-1',
          task_status: 'SUCCEEDED',
          video_url: 'https://result.example.test/tp-tool.mp4',
        },
      }), { headers: { 'content-type': 'application/json' } })
    }
    if (url === 'https://result.example.test/tp-tool.mp4') {
      return new Response(bytes, { headers: { 'content-type': 'video/mp4' } })
    }
    throw new Error(`Unexpected URL ${url}`)
  })
  return { fetchMock, submitted: () => submitted, submittedHeaders: () => submittedHeaders }
}

function seedanceFetch(options: { videoBytes?: Uint8Array } = {}) {
  const bytes = options.videoBytes ?? new Uint8Array([5, 6, 7, 8])
  let submitted: Record<string, unknown> | undefined
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST' && url.endsWith('/tokenplan/api/v3/contents/generations/tasks')) {
      submitted = JSON.parse(String(init.body)) as Record<string, unknown>
      return new Response(JSON.stringify({ id: 'seedance-tool-1' }), {
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/tokenplan/api/v3/contents/generations/tasks/seedance-tool-1')) {
      return new Response(JSON.stringify({
        id: 'seedance-tool-1',
        status: 'succeeded',
        content: { video_url: 'https://result.example.test/seedance-tool.mp4' },
      }), { headers: { 'content-type': 'application/json' } })
    }
    if (url === 'https://result.example.test/seedance-tool.mp4') {
      return new Response(bytes, { headers: { 'content-type': 'video/mp4' } })
    }
    throw new Error(`Unexpected URL ${url}`)
  })
  return { fetchMock, submitted: () => submitted }
}

describe('video tool registration', () => {
  it('registers the two Token Plan video tools with selectable models and no inline output', () => {
    const { tools } = harness()
    expect(tools.map(tool => tool.name)).toEqual(['generate_video', 'image_to_video'])
    for (const tool of tools) {
      const schema = tool.output.schema as { properties?: Record<string, unknown> }
      expect(schema.properties).toHaveProperty('savedTo')
      expect(schema.properties).not.toHaveProperty('attachment')
      const parameters = tool.parameters as { properties?: Record<string, unknown> }
      expect(parameters.properties).toHaveProperty('model')
      expect((parameters.properties as Record<string, { enum?: string[] }>).model?.enum).toEqual([...VIDEO_MODELS])
      expect((parameters.properties as Record<string, { enum?: string[] }>).route_rule?.enum).toEqual([...VIDEO_AUTO_RULES])
    }
  })
})

describe('generate_video', () => {
  it('runs text-to-video through Token Plan, saves the MP4, and renders a non-inline result', async () => {
    const { fetchMock, submitted, submittedHeaders } = tokenPlanFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { tools, readImage, resolveCredential } = harness()
    const tool = toolByName(tools, 'generate_video')

    const value = await tool.execute(
      { prompt: 'a slow push-in over a harbour at sunrise', duration: 8, aspect_ratio: '9:16', resolution: '1080p', generate_audio: false, watermark: true },
      execAt(workspace),
    ) as {
      taskId: string
      provider: string
      model: string
      mode: string
      output: string
      savedTo: string
      mediaType: string
      bytes: number
    }

    expect(value).toMatchObject({
      taskId: 'tp-tool-1',
      provider: 'ecloud-token-plan',
      model: 'video-auto',
      mode: 'text',
      output: '9:16, 1080p, 8s, silent, watermark',
      mediaType: 'video/mp4',
      bytes: 4,
    })
    expect(value.savedTo.startsWith(join(workspace, 'dsh-video-gen'))).toBe(true)
    expect(await readFile(value.savedTo)).toEqual(Buffer.from([9, 8, 7, 6]))
    expect(readImage).not.toHaveBeenCalled()
    expect(resolveCredential).toHaveBeenCalledWith('YIDONG_VIDEO_API_KEY')
    expect(submitted()).toEqual({
      model: 'video-auto',
      input: { prompt: 'a slow push-in over a harbour at sunrise' },
      parameters: { resolution: '1080P', duration: 8, ratio: '9:16', audio: false, watermark: true },
    })
    expect(submittedHeaders()?.['x-video-auto-rule']).toBe('balance')

    const content = tool.output.render({ prompt: 'x' }, value as never)
    expect(content).toHaveLength(1)
    expect(content[0]?.type === 'text' ? content[0].text : '').toContain(value.savedTo)
    expect(content[0]?.type === 'text' ? content[0].text : '').toContain('not embedded')
    expect(content[0]?.type === 'text' ? content[0].text : '').toContain('present')
  })

  it('uses the configured video-auto quality rule and allows a per-call override', async () => {
    const configured = tokenPlanFetch()
    vi.stubGlobal('fetch', configured.fetchMock)
    const first = harness({ videoAutoRule: 'quality' })
    await toolByName(first.tools, 'generate_video').execute(
      { prompt: 'quality route' },
      execAt(workspace),
    )
    expect(configured.submittedHeaders()?.['x-video-auto-rule']).toBe('quality')

    const overridden = tokenPlanFetch()
    vi.stubGlobal('fetch', overridden.fetchMock)
    const second = harness({ videoAutoRule: 'quality' })
    await toolByName(second.tools, 'generate_video').execute(
      { prompt: 'balance route', route_rule: 'balance' },
      execAt(workspace),
    )
    expect(overridden.submittedHeaders()?.['x-video-auto-rule']).toBe('balance')
  })

  it('rejects route_rule when a Seedance model is selected', async () => {
    const { tools, resolveCredential } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'generate_video').execute(
      { prompt: 'x', model: 'doubao-seedance-2.0', route_rule: 'quality' },
      execAt(workspace),
    )).rejects.toThrow('route_rule only applies to the video-auto model')
    expect(resolveCredential).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses -1 for automatic duration from the request', async () => {
    const { fetchMock, submitted } = tokenPlanFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { tools } = harness()

    const value = await toolByName(tools, 'generate_video').execute(
      { prompt: 'surfing', duration: -1 },
      execAt(workspace),
    ) as { output: string }

    expect(value.output).toContain('auto duration')
    expect(submitted()).toMatchObject({ parameters: { duration: -1 } })
  })

  it('rejects an invalid duration before credentials or network work', async () => {
    const { tools, resolveCredential } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'generate_video').execute(
      { prompt: 'x', duration: 1 },
      execAt(workspace),
    )).rejects.toThrow('Video duration must be -1 (automatic) or an integer from 2 to 30')
    expect(resolveCredential).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('routes a per-call Seedance model through the Token Plan /api/v3 route', async () => {
    const { fetchMock, submitted } = seedanceFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { tools } = harness()

    const value = await toolByName(tools, 'generate_video').execute(
      { prompt: 'a crane rises over a misty city', model: 'doubao-seedance-2.0', duration: 8, resolution: '720p' },
      execAt(workspace),
    ) as { model: string; provider: string; output: string; savedTo: string }

    expect(value).toMatchObject({
      provider: 'ecloud-token-plan',
      model: 'doubao-seedance-2.0',
      output: '16:9, 720p, 8s, audio, no watermark',
    })
    expect(submitted()).toEqual({
      model: 'doubao-seedance-2.0',
      content: [{ type: 'text', text: 'a crane rises over a misty city' }],
      ratio: '16:9',
      resolution: '720p',
      duration: 8,
      generate_audio: true,
      watermark: false,
    })
    expect(await readFile(value.savedTo)).toEqual(Buffer.from([5, 6, 7, 8]))
  })

  it('applies the selected Seedance model duration limit before credentials or network work', async () => {
    const { tools, resolveCredential } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'generate_video').execute(
      { prompt: 'x', model: 'doubao-seedance-2.0', duration: 20 },
      execAt(workspace),
    )).rejects.toThrow('Video duration must be -1 (automatic) or an integer from 4 to 15')
    expect(resolveCredential).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requires a workspace before creating a paid task', async () => {
    const { tools, resolveCredential } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'generate_video').execute(
      { prompt: 'x' },
      execAt(undefined),
    )).rejects.toThrow('requires an active DSH session workspace')
    expect(resolveCredential).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports the Settings entry when the Token Plan key is missing', async () => {
    const { tools, resolveCredential } = harness()
    resolveCredential.mockResolvedValue(undefined as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'generate_video').execute(
      { prompt: 'x' },
      execAt(workspace),
    )).rejects.toThrow('generate_video requires the 移动云 Token Plan API key (YIDONG_VIDEO_API_KEY); configure it in Settings > Video generation.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects an escaping video folder before credentials or network work', async () => {
    const { tools, resolveCredential } = harness({ videoWorkspaceFolder: '../outside' })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'generate_video').execute(
      { prompt: 'x' },
      execAt(workspace),
    )).rejects.toThrow('must stay inside the session workspace')
    expect(resolveCredential).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('image_to_video', () => {
  it('uses inline images in upload order as first and last frames', async () => {
    const { fetchMock, submitted } = tokenPlanFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { tools } = harness()

    const value = await toolByName(tools, 'image_to_video').execute(
      { prompt: 'the flower opens', mode: 'first_last', duration: 8 },
      execAt(workspace, 'sha256:first', 'sha256:last'),
    ) as { mode: string; output: string; savedTo: string }

    expect(value.mode).toBe('first_last')
    expect(value.output).toBe('adaptive, 720p, 8s, audio, no watermark')
    const input = submitted()?.input as { media?: Array<Record<string, unknown>> }
    expect(input.media?.map(item => item.type)).toEqual(['first_frame', 'last_frame'])
    expect(submitted()).toMatchObject({ parameters: { ratio: 'adaptive' } })
    expect(await readFile(value.savedTo)).toEqual(Buffer.from([9, 8, 7, 6]))
  })

  it('accepts ordered reference images and maps every one to reference_image', async () => {
    const { fetchMock, submitted } = tokenPlanFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { tools } = harness()

    const value = await toolByName(tools, 'image_to_video').execute(
      { prompt: 'combine the products', mode: 'reference', source_attachment_ids: ['sha256:a', 'sha256:b'] },
      execAt(workspace, 'sha256:a', 'sha256:b'),
    ) as { mode: string }

    expect(value.mode).toBe('reference')
    const input = submitted()?.input as { media?: Array<Record<string, unknown>> }
    expect(input.media?.map(item => item.type)).toEqual(['reference_image', 'reference_image'])
  })

  it('rejects a count that does not match the selected mode before any request', async () => {
    const { tools } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'image_to_video').execute(
      { prompt: 'x', mode: 'first_last' },
      execAt(workspace, 'sha256:only-one'),
    )).rejects.toThrow('exactly two source images')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses image_to_video, not edit_image, in source-path validation errors', async () => {
    const { tools } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(toolByName(tools, 'image_to_video').execute(
      { prompt: 'x', mode: 'first_frame', source_path: 'missing.png' },
      execAt(workspace),
    )).rejects.toThrow('image_to_video could not find workspace image')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('allows up to 10 reference images and rejects an eleventh', async () => {
    const { tools } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const ids = Array.from({ length: 11 }, (_, index) => `sha256:ref-${String(index)}`)

    await expect(toolByName(tools, 'image_to_video').execute(
      { prompt: 'combine the references', mode: 'reference' },
      execAt(workspace, ...ids),
    )).rejects.toThrow('requires 1 to 10 source images for model video-auto')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses the Seedance 2.0 reference limit when that model is selected', async () => {
    const { tools } = harness()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const ids = Array.from({ length: 10 }, (_, index) => `sha256:sd-ref-${String(index)}`)

    await expect(toolByName(tools, 'image_to_video').execute(
      { prompt: 'combine the references', mode: 'reference', model: 'doubao-seedance-2.0' },
      execAt(workspace, ...ids),
    )).rejects.toThrow('requires 1 to 9 source images for model doubao-seedance-2.0')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('routes image_to_video through the selected Seedance model route', async () => {
    const { fetchMock, submitted } = seedanceFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { tools } = harness()

    const value = await toolByName(tools, 'image_to_video').execute(
      { prompt: 'the cat turns toward the camera', mode: 'first_frame', model: 'doubao-seedance-2.5', duration: 4 },
      execAt(workspace, 'sha256:first'),
    ) as { model: string; mode: string; output: string; savedTo: string }

    expect(value).toMatchObject({
      model: 'doubao-seedance-2.5',
      mode: 'first_frame',
      output: 'adaptive, 720p, 4s, audio, no watermark',
    })
    const body = submitted() as { model: string; content: Array<{ type: string; role?: string }>; ratio: string }
    expect(body.model).toBe('doubao-seedance-2.5')
    expect(body.ratio).toBe('adaptive')
    expect(body.content.map(item => item.type)).toEqual(['text', 'image_url'])
    expect(body.content[1]?.role).toBe('first_frame')
    expect(await readFile(value.savedTo)).toEqual(Buffer.from([5, 6, 7, 8]))
  })
})
