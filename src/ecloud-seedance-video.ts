/** Mobile-cloud Token Plan Seedance model-specific video route. */
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { redactSecrets } from './redact.js'
import { MAX_VIDEO_INPUT_IMAGE_BYTES, type VideoMode } from './video-shared.js'
import {
  VideoTaskTerminalError,
  errorText,
  requestVideoJson,
  runAsyncVideo,
  type AsyncVideoResult,
  type VideoTaskState,
} from './video-task.js'

const TASK_PATH = 'api/v3/contents/generations/tasks'
const CANCEL_TIMEOUT_MS = 5_000

export interface SeedanceVideoInputImage {
  data: Uint8Array
  mediaType: ImageMediaType
}

export interface SeedanceVideoOptions {
  apiKey: string
  /** Token Plan gateway base URL, for example `https://moma.cmecloud.cn/tokenplan`. */
  baseURL: string
  /** Concrete Seedance model id from the Token Plan address list. */
  model: string
  mode: VideoMode
  prompt: string
  images: readonly SeedanceVideoInputImage[]
  /** Provider ratio value. Image-conditioned calls pass `adaptive`. */
  ratio: string
  resolution: string
  durationSeconds: number
  generateAudio: boolean
  watermark: boolean
  timeoutMs: number
  signal: AbortSignal
  save: (input: {
    taskId: string
    mediaType: 'video/mp4'
    videoUrl: string
    chunks: AsyncIterable<Uint8Array>
  }) => Promise<{ savedTo: string; bytes: number }>
  /** Test seam; production uses the provider's recommended polling cadence. */
  pollIntervalMs?: number
}

export type SeedanceVideoResult = AsyncVideoResult

interface SeedanceTaskPayload {
  id?: unknown
  status?: unknown
  content?: { video_url?: unknown }
  error?: { message?: unknown; code?: unknown; type?: unknown }
  message?: unknown
}

/** Build the Seedance create-task body used by the Token Plan `/api/v3` route. */
export function buildSeedanceVideoTaskBody(input: {
  model: string
  mode: VideoMode
  prompt: string
  images: readonly SeedanceVideoInputImage[]
  ratio: string
  resolution: string
  durationSeconds: number
  generateAudio: boolean
  watermark: boolean
}): Record<string, unknown> {
  const prompt = input.prompt.trim()
  if (prompt.length === 0) throw new Error('Video generation requires a non-empty prompt.')
  const images = input.images
  if (input.mode === 'text' && images.length > 0) {
    throw new Error('Text-to-video does not accept input images; use image_to_video for image-conditioned generation.')
  }
  if (input.mode === 'first_frame' && images.length !== 1) {
    throw new Error(`First-frame video generation requires exactly 1 image; this call resolved ${String(images.length)}.`)
  }
  if (input.mode === 'first_last' && images.length !== 2) {
    throw new Error(`First/last-frame video generation requires exactly 2 images in first,last order; this call resolved ${String(images.length)}.`)
  }
  if (input.mode === 'reference' && images.length === 0) {
    throw new Error('Reference-image video generation requires at least 1 image.')
  }

  const totalBytes = images.reduce((sum, image) => sum + image.data.byteLength, 0)
  if (totalBytes > MAX_VIDEO_INPUT_IMAGE_BYTES) {
    throw new Error(`Video input images total ${String(totalBytes)} bytes, above the ${String(MAX_VIDEO_INPUT_IMAGE_BYTES)} byte local limit. Use fewer or smaller images.`)
  }
  const content: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }]
  for (const [index, image] of images.entries()) {
    if (!image.mediaType.startsWith('image/')) {
      throw new Error(`Video input image ${String(index + 1)} has an unsupported media type ${JSON.stringify(image.mediaType)}.`)
    }
    content.push({
      type: 'image_url',
      image_url: { url: `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}` },
      role: imageRole(input.mode, index),
    })
  }

  return {
    model: input.model,
    content,
    ratio: input.ratio,
    resolution: input.resolution,
    duration: input.durationSeconds,
    generate_audio: input.generateAudio,
    watermark: input.watermark,
  }
}

function imageRole(mode: VideoMode, index: number): string {
  if (mode === 'first_frame') return 'first_frame'
  if (mode === 'first_last') return index === 0 ? 'first_frame' : 'last_frame'
  if (mode === 'reference') return 'reference_image'
  throw new Error(`Mode ${mode} has no image roles.`)
}

/**
 * Submit one Seedance-model task through Token Plan, poll it to completion, and
 * stream the result into `save`.
 */
export async function generateEcloudSeedanceVideo(options: SeedanceVideoOptions): Promise<SeedanceVideoResult> {
  const body = buildSeedanceVideoTaskBody(options)
  const baseURL = options.baseURL.replace(/\/+$/, '')
  const headers = {
    authorization: `Bearer ${options.apiKey}`,
    'content-type': 'application/json',
  }
  return runAsyncVideo({
    timeoutMs: options.timeoutMs,
    ...(options.pollIntervalMs === undefined ? {} : { pollIntervalMs: options.pollIntervalMs }),
    signal: options.signal,
    create: async () => ({ taskId: await createTask(baseURL, headers, options.apiKey, body, options.signal) }),
    query: taskId => queryTask(baseURL, headers, options, taskId),
    cancel: taskId => { cancelTaskBestEffort(baseURL, headers, taskId) },
    save: options.save,
  })
}

async function createTask(
  baseURL: string,
  headers: Record<string, string>,
  apiKey: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
): Promise<string> {
  const url = `${baseURL}/${TASK_PATH}`
  const payload = await requestVideoJson({ method: 'POST', url, headers, apiKey, signal, body }) as SeedanceTaskPayload
  const taskId = typeof payload.id === 'string' ? payload.id : ''
  if (taskId.length === 0) {
    throw new Error('Mobile-cloud Seedance video task creation returned no task id: ' + redactSecrets(errorText(payload), apiKey))
  }
  return taskId
}

async function queryTask(
  baseURL: string,
  headers: Record<string, string>,
  options: SeedanceVideoOptions,
  taskId: string,
): Promise<VideoTaskState> {
  const payload = await requestVideoJson({
    method: 'GET',
    url: `${baseURL}/${TASK_PATH}/${encodeURIComponent(taskId)}`,
    headers,
    apiKey: options.apiKey,
    signal: options.signal,
  }) as SeedanceTaskPayload
  const status = typeof payload.status === 'string' ? payload.status : 'unknown'
  if (status === 'succeeded') {
    const videoUrl = extractVideoUrl(payload)
    if (videoUrl === undefined) {
      throw new VideoTaskTerminalError(`Video task ${taskId} succeeded but returned no video URL: ${redactSecrets(errorText(payload), options.apiKey)}`)
    }
    return { state: 'succeeded', status, videoUrl }
  }
  if (status === 'failed' || status === 'cancelled' || status === 'expired') {
    const detail = redactSecrets(errorText(payload), options.apiKey)
    return { state: 'failed', message: `Video task ${taskId} ${status}${detail.length > 0 ? `: ${detail}` : ''}` }
  }
  return { state: 'running', status }
}

function extractVideoUrl(payload: SeedanceTaskPayload): string | undefined {
  const raw = payload.content?.video_url
  if (typeof raw === 'string' && raw.length > 0) return raw
  if (raw !== null && typeof raw === 'object') {
    const nested = (raw as { url?: unknown }).url
    if (typeof nested === 'string' && nested.length > 0) return nested
  }
  return undefined
}

/** Cancel only queued work; the gateway rejects DELETE for running tasks. */
function cancelTaskBestEffort(
  baseURL: string,
  headers: Record<string, string>,
  taskId: string,
): void {
  void fetch(`${baseURL}/${TASK_PATH}/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    headers: { authorization: headers.authorization ?? '' },
    signal: AbortSignal.timeout(CANCEL_TIMEOUT_MS),
  }).catch(() => {})
}
