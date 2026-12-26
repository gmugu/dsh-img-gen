/** Shared async-task, HTTP, and download plumbing for video providers. */
import { redactSecrets } from './redact.js'
import { MAX_VIDEO_DOWNLOAD_BYTES } from './video-shared.js'

const REQUEST_TIMEOUT_MS = 60_000
const DOWNLOAD_TIMEOUT_MS = 15 * 60_000
const DEFAULT_POLL_INTERVAL_MS = 5_000
const MAX_POLL_INTERVAL_MS = 30_000
const MAX_ERROR_CHARS = 4_000

/** A provider HTTP failure; retryable marks 429/5xx/network/timeout cases. */
export class VideoHttpError extends Error {
  readonly status: number
  readonly retryable: boolean

  constructor(status: number, message: string, retryable: boolean) {
    super(message)
    this.name = 'VideoHttpError'
    this.status = status
    this.retryable = retryable
  }
}

/** The remote task reached a terminal failure state; do not cancel it again. */
export class VideoTaskTerminalError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VideoTaskTerminalError'
  }
}

/** The local wait budget expired while the remote task was still active. */
class VideoTaskTimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VideoTaskTimeoutError'
  }
}

/** One normalized poll answer returned by a provider query. */
export type VideoTaskState =
  | { state: 'running'; status: string }
  | { state: 'succeeded'; status: string; videoUrl: string }
  | { state: 'failed'; message: string }

/** Streamed result handed to the caller's durable storage. */
export interface VideoSaveSinkInput {
  taskId: string
  mediaType: 'video/mp4'
  videoUrl: string
  chunks: AsyncIterable<Uint8Array>
}

export interface VideoSaveResult {
  savedTo: string
  bytes: number
}

export type VideoSave = (input: VideoSaveSinkInput) => Promise<VideoSaveResult>

/** One complete create → poll → save operation. */
export interface AsyncVideoRun {
  timeoutMs: number
  pollIntervalMs?: number
  signal: AbortSignal
  create: () => Promise<{ taskId: string }>
  query: (taskId: string) => Promise<VideoTaskState>
  /** Best-effort cancellation for queued work; running work may reject. */
  cancel?: (taskId: string) => void
  save: VideoSave
}

export interface AsyncVideoResult {
  taskId: string
  mediaType: 'video/mp4'
  savedTo: string
  bytes: number
}

/**
 * Run one provider task. Task creation is attempted once: a timed-out POST
 * may already have created a billable task, so retrying it could double-charge.
 */
export async function runAsyncVideo(run: AsyncVideoRun): Promise<AsyncVideoResult> {
  const { taskId } = await run.create()
  let videoUrl: string
  try {
    videoUrl = await waitForVideoTask({
      taskId,
      timeoutMs: run.timeoutMs,
      signal: run.signal,
      ...(run.pollIntervalMs === undefined ? {} : { pollIntervalMs: run.pollIntervalMs }),
      query: run.query,
    })
  } catch (error) {
    if (run.signal.aborted) {
      run.cancel?.(taskId)
      throw abortReason(run.signal)
    }
    const terminal = error instanceof VideoTaskTerminalError
    if (!terminal) run.cancel?.(taskId)
    if (error instanceof VideoHttpError) {
      throw new Error(`Video task ${taskId} could not be checked: ${error.message}`)
    }
    throw error
  }
  const saved = await saveVideoFromUrl({ taskId, videoUrl, signal: run.signal, save: run.save })
  return { taskId, mediaType: 'video/mp4', savedTo: saved.savedTo, bytes: saved.bytes }
}

/** Poll until success/failure or the local timeout, backing off on transient errors. */
async function waitForVideoTask(input: {
  taskId: string
  timeoutMs: number
  pollIntervalMs?: number
  signal: AbortSignal
  query: (taskId: string) => Promise<VideoTaskState>
}): Promise<string> {
  const deadline = Date.now() + input.timeoutMs
  const baseInterval = input.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  let interval = baseInterval
  let lastStatus = 'unknown'
  let lastError: string | undefined
  for (;;) {
    const beforeSleep = deadline - Date.now()
    if (beforeSleep <= 0) throw timeoutError(input, lastStatus, lastError)
    await sleep(Math.min(interval, beforeSleep), input.signal)
    if (Date.now() >= deadline) throw timeoutError(input, lastStatus, lastError)

    let state: VideoTaskState
    try {
      state = await input.query(input.taskId)
    } catch (error) {
      if (error instanceof VideoHttpError && error.retryable) {
        lastError = error.message
        interval = Math.min(interval * 2, MAX_POLL_INTERVAL_MS)
        continue
      }
      throw error
    }

    interval = baseInterval
    lastError = undefined
    if (state.state === 'succeeded') {
      if (state.videoUrl.length === 0) {
        throw new VideoTaskTerminalError(`Video task ${input.taskId} succeeded but returned no video URL.`)
      }
      return state.videoUrl
    }
    if (state.state === 'failed') throw new VideoTaskTerminalError(state.message)
    lastStatus = state.status
  }
}

function timeoutError(
  input: { taskId: string; timeoutMs: number },
  lastStatus: string,
  lastError?: string,
): VideoTaskTimeoutError {
  const seconds = Math.round(input.timeoutMs / 1000)
  const queryError = lastError === undefined ? '' : ` Last query error: ${lastError}`
  return new VideoTaskTimeoutError(`Video task ${input.taskId} was still ${lastStatus} after ${String(seconds)} seconds.${queryError} Increase the video timeout in Settings > Video generation or check the task in the mobile-cloud console.`)
}

/**
 * Read a JSON response from a provider gateway. The API key is only used for
 * redaction here; callers put it in the request headers themselves.
 */
export async function requestVideoJson(options: {
  method: 'GET' | 'POST'
  url: string
  headers: Record<string, string>
  apiKey: string
  signal: AbortSignal
  body?: unknown
}): Promise<unknown> {
  if (options.signal.aborted) throw abortReason(options.signal)
  const requestSignal = AbortSignal.any([options.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
  let response: Response
  try {
    response = await fetch(options.url, {
      method: options.method,
      headers: options.headers,
      signal: requestSignal,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    })
  } catch (error) {
    if (options.signal.aborted) throw abortReason(options.signal)
    if (requestSignal.aborted) throw new VideoHttpError(0, `Mobile-cloud video request timed out after ${String(Math.round(REQUEST_TIMEOUT_MS / 1000))} seconds.`, true)
    throw new VideoHttpError(0, `Mobile-cloud video request failed: ${errorMessage(error)}`, true)
  }

  let text: string
  try {
    text = await response.text()
  } catch (error) {
    if (options.signal.aborted) throw abortReason(options.signal)
    if (requestSignal.aborted) throw new VideoHttpError(0, 'Mobile-cloud video response timed out while being read.', true)
    throw new VideoHttpError(response.status, `Mobile-cloud video response could not be read: ${errorMessage(error)}`, true)
  }
  let parsed: unknown
  try {
    parsed = text.length === 0 ? undefined : JSON.parse(text)
  } catch {
    parsed = text
  }
  if (!response.ok) {
    throw new VideoHttpError(
      response.status,
      `Mobile-cloud video request failed (${String(response.status)}): ${redactSecrets(errorText(parsed), options.apiKey)}`,
      isRetryableStatus(response.status),
    )
  }
  if (parsed === undefined) throw new VideoHttpError(response.status, 'Mobile-cloud video response was empty.', true)
  return parsed
}

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Pull the most useful provider error message from either gateway's JSON
 * shape: `{error:{code,message}}`, `{code,message}`, or `{output:{code,message}}`.
 */
export function errorText(parsed: unknown): string {
  if (typeof parsed === 'string') return clipErrorText(parsed.trim() || 'no error details')
  if (parsed === null || typeof parsed !== 'object') return 'no error details'
  const record = parsed as Record<string, unknown>
  const parts: string[] = []
  const add = (value: unknown): void => {
    if (typeof value === 'string' && value.trim().length > 0) parts.push(value.trim())
  }
  const error = record.error
  if (typeof error === 'string') {
    add(error)
  } else if (error !== null && typeof error === 'object' && !Array.isArray(error)) {
    const detail = error as Record<string, unknown>
    add(detail.code)
    if (parts.length === 0) add(detail.type)
    add(detail.message)
  }
  if (parts.length === 0) {
    add(record.code)
    add(record.type)
    add(record.message)
  }
  const output = record.output
  if (parts.length === 0 && output !== null && typeof output === 'object' && !Array.isArray(output)) {
    const detail = output as Record<string, unknown>
    add(detail.code)
    add(detail.message)
  }
  if (parts.length > 0) return clipErrorText(parts.join(': '))
  try {
    return clipErrorText(JSON.stringify(parsed))
  } catch {
    return 'no error details'
  }
}

function clipErrorText(text: string): string {
  return text.length > MAX_ERROR_CHARS ? `${text.slice(0, MAX_ERROR_CHARS)}…` : text
}

/** Download the finished MP4 and stream it into the caller's save callback. */
export async function saveVideoFromUrl(options: {
  taskId: string
  videoUrl: string
  signal: AbortSignal
  save: VideoSave
}): Promise<VideoSaveResult> {
  let url: URL
  try {
    url = new URL(options.videoUrl)
  } catch {
    throw new Error(`Video task ${options.taskId} returned an invalid video URL.`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Video task ${options.taskId} returned a non-HTTP video URL.`)
  }
  if (options.signal.aborted) throw abortReason(options.signal)

  // The signed download URL needs no provider credential; never forward the
  // API key to the storage host.
  const downloadSignal = AbortSignal.any([options.signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
  let response: Response
  try {
    response = await fetch(url.href, { signal: downloadSignal, redirect: 'follow' })
  } catch (error) {
    if (options.signal.aborted) throw abortReason(options.signal)
    throw downloadFailure(options, `download failed: ${errorMessage(error)}`)
  }
  if (!response.ok) throw downloadFailure(options, `download failed (${String(response.status)})`)
  if (!acceptsMp4(response.headers.get('content-type'), url)) {
    void response.body?.cancel().catch(() => {})
    throw downloadFailure(options, `download returned an unsupported content type ${JSON.stringify(response.headers.get('content-type'))}`)
  }
  const length = Number(response.headers.get('content-length') ?? '')
  if (Number.isFinite(length) && length > MAX_VIDEO_DOWNLOAD_BYTES) {
    void response.body?.cancel().catch(() => {})
    throw downloadFailure(options, `download is ${String(length)} bytes, above the ${String(MAX_VIDEO_DOWNLOAD_BYTES)} byte limit`)
  }
  if (response.body === null) throw downloadFailure(options, 'download returned no body')

  try {
    const chunks = readBody(response.body)
    const saved = await options.save({
      taskId: options.taskId,
      mediaType: 'video/mp4',
      videoUrl: options.videoUrl,
      chunks,
    })
    if (saved.bytes > MAX_VIDEO_DOWNLOAD_BYTES) {
      throw new Error(`video is ${String(saved.bytes)} bytes, above the ${String(MAX_VIDEO_DOWNLOAD_BYTES)} byte limit`)
    }
    return saved
  } catch (error) {
    if (options.signal.aborted) throw abortReason(options.signal)
    throw downloadFailure(options, errorMessage(error))
  }
}

function acceptsMp4(contentType: string | null, url: URL): boolean {
  const type = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  if (type === 'video/mp4') return true
  if (type === '' || type === 'application/octet-stream' || type === 'binary/octet-stream') {
    return /\.mp4$/i.test(url.pathname)
  }
  return false
}

function downloadFailure(
  options: { taskId: string; videoUrl: string },
  reason: string,
): Error {
  return new Error(`Video task ${options.taskId} finished but was not saved: ${clipErrorText(reason)}. The remote video URL (temporary) is ${options.videoUrl}`)
}

/** Yield downloaded chunks and cancel the stream if the sink stops early. */
async function* readBody(body: ReadableStream<Uint8Array>): AsyncIterable<Uint8Array> {
  const reader = body.getReader()
  let finished = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        finished = true
        return
      }
      if (value !== undefined && value.byteLength > 0) yield value
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** Abortable delay used between task queries. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortReason(signal))
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, Math.max(0, ms))
    const onAbort = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      reject(abortReason(signal))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function abortReason(signal: AbortSignal): Error {
  const reason: unknown = signal.reason
  if (reason instanceof Error) return reason
  const error = new Error('Video generation was cancelled.')
  error.name = 'AbortError'
  return error
}
