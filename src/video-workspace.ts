/** Stream one generated video into the session workspace, safely and atomically. */
import { createHash, randomUUID } from 'node:crypto'
import type { FileHandle } from 'node:fs/promises'
import { mkdir, open, realpath, rename, unlink } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { nearestExistingRealPath } from './workspace-save.js'
import { MAX_VIDEO_DOWNLOAD_BYTES } from './video-shared.js'

/** Resolve a configured video folder, rejecting lexical escapes. */
export function videoWorkspaceDir(workspaceRoot: string, folder: string | undefined): string {
  const trimmed = (folder ?? '').trim()
  const root = resolve(workspaceRoot)
  const dir = trimmed === '' ? root : resolve(root, trimmed)
  if (!contains(root, dir)) {
    throw new Error(`video workspace folder '${folder ?? ''}' must stay inside the session workspace`)
  }
  return dir
}

/** Stable, filesystem-safe file name derived from an untrusted task id. */
export function videoWorkspaceName(taskId: string): string {
  const digest = createHash('sha256').update(taskId, 'utf8').digest('hex').slice(0, 16)
  return `video-${digest}.mp4`
}

/**
 * Validate the video destination before a billable task is created. This
 * walks symlinks to reject a configured folder that escapes the workspace.
 */
export async function assertVideoWorkspace(workspaceRoot: string, folder: string | undefined): Promise<string> {
  const dir = videoWorkspaceDir(workspaceRoot, folder)
  let realRoot: string
  try {
    realRoot = await realpath(resolve(workspaceRoot))
  } catch {
    throw new Error('The active session workspace is not accessible from this DSH host.')
  }
  const nearby = await nearestExistingRealPath(dir)
  if (!contains(realRoot, nearby)) {
    throw new Error(`video workspace folder '${folder ?? ''}' resolves outside the session workspace`)
  }
  return dir
}

function contains(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

/**
 * Write a downloaded video stream under the session workspace.
 *
 * Bytes go to a same-directory staging file and are renamed only after the
 * stream and all checks succeed. A cancellation or size failure removes both
 * the staging file and any just-renamed target, so a failed call never leaves
 * a half-written video behind.
 */
export async function saveVideoStreamToWorkspace(options: {
  workspaceRoot: string
  folder?: string | undefined
  taskId: string
  chunks: AsyncIterable<Uint8Array>
  signal?: AbortSignal
  maxBytes?: number
}): Promise<{ savedTo: string; bytes: number }> {
  const maxBytes = options.maxBytes ?? MAX_VIDEO_DOWNLOAD_BYTES
  const dir = videoWorkspaceDir(options.workspaceRoot, options.folder)
  options.signal?.throwIfAborted()
  const realRoot = await realpath(resolve(options.workspaceRoot))
  const nearby = await nearestExistingRealPath(dir)
  if (!contains(realRoot, nearby)) {
    throw new Error(`video workspace folder '${options.folder ?? ''}' resolves outside the session workspace`)
  }
  const name = videoWorkspaceName(options.taskId)
  const target = join(dir, name)
  const staging = join(dir, `.${name}.${String(process.pid)}-${randomUUID()}.tmp`)
  await mkdir(dir, { recursive: true })
  if (!contains(realRoot, await realpath(dir))) {
    throw new Error(`video workspace folder '${options.folder ?? ''}' resolves outside the session workspace`)
  }

  let bytes = 0
  let handle: FileHandle | undefined
  try {
    handle = await open(staging, 'wx')
    for await (const chunk of options.chunks) {
      options.signal?.throwIfAborted()
      bytes += chunk.byteLength
      if (bytes > maxBytes) {
        throw new Error(`video is ${String(bytes)} bytes, above the ${String(maxBytes)} byte limit`)
      }
      let offset = 0
      while (offset < chunk.byteLength) {
        const written = await handle.write(chunk, offset, chunk.byteLength - offset)
        if (written.bytesWritten <= 0) throw new Error('failed to write the video to the workspace')
        offset += written.bytesWritten
      }
    }
    await handle.close()
    handle = undefined
    options.signal?.throwIfAborted()
    await rename(staging, target)
  } catch (error) {
    if (handle !== undefined) await handle.close().catch(() => {})
    await unlink(staging).catch(() => {})
    throw error
  }
  try {
    options.signal?.throwIfAborted()
  } catch (error) {
    await unlink(target).catch(() => {})
    throw error
  }
  return { savedTo: resolve(target), bytes }
}
