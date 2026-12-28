/** Mobile-cloud MoMA Token Plan video-auto adapter. */
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { redactSecrets } from './redact.js'
import {
  ECLOUD_TOKEN_PLAN_VIDEO_MODEL,
  MAX_VIDEO_INPUT_IMAGE_BYTES,
  type VideoAutoRule,
  type VideoMode,
} from './video-shared.js'
import {
  VideoTaskTerminalError,
  errorText,
  requestVideoJson,
  runAsyncVideo,
  type AsyncVideoResult,
  type VideoTaskState,
} from './video-task.js'

const CREATE_PATH = 'api/v1/services/aigc/video-generation/video-synthesis'
const TASK_PATH = 'api/v1/tasks'
const DEFAULT_POLL_INTERVAL_MS = 10_000

export interface EcloudTokenPlanVideoInputImage {
  data: Uint8Array
  mediaType: ImageMediaType
}

export interface EcloudTokenPlanVideoOptions {
  apiKey: string
  /** Token Plan gateway base URL, for example `https://moma.cmecloud.cn/tokenplan`. */
  baseURL: string
  /** Routing rule for the video-auto gateway (`X-Video-Auto-Rule`). */
  routeRule: VideoAutoRule
  mode: VideoMode
  prompt: string
  images: readonly EcloudTokenPlanVideoInputImage[]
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
  /** Test seam; production uses a slower cadence recommended by the provider. */
  pollIntervalMs?: number
}

export type EcloudTokenPlanVideoResult = AsyncVideoResult

interface TokenPlanPayload {
  request_id?: unknown
  output?: {
    task_id?: unknown
    task_status?: unknown
    video_url?: unknown
    code?: unknown
    message?: unknown
    [key: string]: unknown
  }
  error?: unknown
  message?: unknown
}

/**
 * Build the video-auto request body. Text-to-video sends prompt only;
 * image-conditioned modes send the ordered media list and nothing else.
 */
export function buildEcloudTokenPlanVideoTaskBody(input: {
  mode: VideoMode
  prompt: string
  images: readonly EcloudTokenPlanVideoInputImage[]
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

  const media = images.map((image, index) => {
    if (!image.mediaType.startsWith('image/')) {
      throw new Error(`Video input image ${String(index + 1)} has an unsupported media type ${JSON.stringify(image.mediaType)}.`)
    }
    return {
      type: imageRole(input.mode, index),
      url: `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}`,
    }
  })

  return {
    model: ECLOUD_TOKEN_PLAN_VIDEO_MODEL,
    input: {
      prompt,
      ...(media.length === 0 ? {} : { media }),
    },
    parameters: {
      resolution: input.resolution.toUpperCase(),
      duration: input.durationSeconds,
      ratio: input.ratio,
      audio: input.generateAudio,
      watermark: input.watermark,
    },
  }
}

function imageRole(mode: VideoMode, index: number): string {
  if (mode === 'first_frame') return 'first_frame'
  if (mode === 'first_last') return index === 0 ? 'first_frame' : 'last_frame'
  if (mode === 'reference') return 'reference_image'
  throw new Error(`Mode ${mode} has no image roles.`)
}

/**
 * Submit one Token Plan video-auto task, poll it to completion, and stream the
 * result into `save`.
 */
export async function generateEcloudTokenPlanVideo(
  options: EcloudTokenPlanVideoOptions,
): Promise<EcloudTokenPlanVideoResult> {
  const body = buildEcloudTokenPlanVideoTaskBody(options)
  const baseURL = options.baseURL.replace(/\/+$/, '')
  const headers = {
    authorization: `Bearer ${options.apiKey}`,
    'content-type': 'application/json',
    // video-auto is asynchronous-only; without this header the gateway does
    // not return a task id.
    'x-dashscope-async': 'enable',
    'x-video-auto-rule': options.routeRule,
  }
  return runAsyncVideo({
    timeoutMs: options.timeoutMs,
    pollIntervalMs: options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
    signal: options.signal,
    create: async () => ({ taskId: await createTask(baseURL, headers, options.apiKey, body, options.signal) }),
    query: taskId => queryTask(baseURL, options, taskId),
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
  const payload = await requestVideoJson({
    method: 'POST',
    url: `${baseURL}/${CREATE_PATH}`,
    headers,
    apiKey,
    signal,
    body,
  }) as TokenPlanPayload
  const taskId = typeof payload.output?.task_id === 'string' ? payload.output.task_id : ''
  if (taskId.length === 0) {
    throw new Error('Mobile-cloud Token Plan video task creation returned no task id: ' + redactSecrets(errorText(payload), apiKey))
  }
  return taskId
}

async function queryTask(
  baseURL: string,
  options: EcloudTokenPlanVideoOptions,
  taskId: string,
): Promise<VideoTaskState> {
  const payload = await requestVideoJson({
    method: 'GET',
    url: `${baseURL}/${TASK_PATH}/${encodeURIComponent(taskId)}`,
    headers: { authorization: `Bearer ${options.apiKey}` },
    apiKey: options.apiKey,
    signal: options.signal,
  }) as TokenPlanPayload
  const output = payload.output
  if (output === undefined || output === null || typeof output !== 'object') {
    throw new VideoTaskTerminalError(`Video task ${taskId} returned no output: ${redactSecrets(errorText(payload), options.apiKey)}`)
  }
  const rawStatus = typeof output.task_status === 'string' ? output.task_status.trim().toUpperCase() : ''
  if (rawStatus === 'PENDING' || rawStatus === 'RUNNING') {
    return { state: 'running', status: rawStatus }
  }
  if (rawStatus === 'SUCCEEDED') {
    const videoUrl = typeof output.video_url === 'string' ? output.video_url : ''
    if (videoUrl.length === 0) {
      throw new VideoTaskTerminalError(`Video task ${taskId} succeeded but returned no video URL: ${redactSecrets(errorText(payload), options.apiKey)}`)
    }
    return { state: 'succeeded', status: rawStatus, videoUrl }
  }
  if (rawStatus === 'FAILED' || rawStatus === 'CANCELED' || rawStatus === 'CANCELLED' || rawStatus === 'UNKNOWN') {
    const detail = redactSecrets(errorText(payload), options.apiKey)
    const suffix = rawStatus === 'UNKNOWN'
      ? ' (the task was not found or has expired)'
      : detail.length > 0 ? `: ${detail}` : ''
    return { state: 'failed', message: `Video task ${taskId} ${rawStatus}${suffix}` }
  }
  if (rawStatus.length === 0) {
    throw new VideoTaskTerminalError(`Video task ${taskId} returned no task status: ${redactSecrets(errorText(payload), options.apiKey)}`)
  }
  return { state: 'running', status: rawStatus }
}
