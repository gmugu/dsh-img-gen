import { mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  assertVideoWorkspace,
  saveVideoStreamToWorkspace,
  videoWorkspaceDir,
  videoWorkspaceName,
} from '../src/video-workspace.js'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dsh-video-workspace-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function* chunks(...values: number[][]): AsyncIterable<Uint8Array> {
  for (const value of values) yield new Uint8Array(value)
}

describe('video workspace safety', () => {
  it('uses a task-id digest instead of raw provider identifiers in file names', () => {
    const name = videoWorkspaceName('cgt-2026^^vendor/model^^0')
    expect(name).toMatch(/^video-[0-9a-f]{16}\.mp4$/)
    expect(name).not.toContain('vendor')
    expect(videoWorkspaceName('cgt-2026^^vendor/model^^0')).toBe(name)
  })

  it('rejects folders outside the workspace and accepts empty or nested folders', () => {
    expect(videoWorkspaceDir('/workspace', '')).toBe('/workspace')
    expect(videoWorkspaceDir('/workspace', 'clips/day')).toBe('/workspace/clips/day')
    expect(() => videoWorkspaceDir('/workspace', '../outside')).toThrow('must stay inside')
    expect(() => videoWorkspaceDir('/workspace', '/outside')).toThrow('must stay inside')
  })

  it('rejects a symlinked video folder that resolves outside the workspace', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'dsh-video-outside-'))
    try {
      await symlink(outside, join(root, 'escape'))
      await expect(assertVideoWorkspace(root, 'escape')).rejects.toThrow('resolves outside the session workspace')
      await expect(saveVideoStreamToWorkspace({
        workspaceRoot: root,
        folder: 'escape',
        taskId: 'task-escape',
        chunks: chunks([1]),
      })).rejects.toThrow('resolves outside the session workspace')
      expect(await readdir(outside)).toEqual([])
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  })
})

describe('saveVideoStreamToWorkspace', () => {
  it('streams the video to a content-addressed file and reports exact bytes', async () => {
    const result = await saveVideoStreamToWorkspace({
      workspaceRoot: root,
      folder: 'clips',
      taskId: 'cgt-stream-1',
      chunks: chunks([1, 2], [3, 4, 5]),
    })

    expect(result.bytes).toBe(5)
    expect(basename(result.savedTo)).toMatch(/^video-[0-9a-f]{16}\.mp4$/)
    expect(await readFile(result.savedTo)).toEqual(Buffer.from([1, 2, 3, 4, 5]))
    expect(await readdir(join(root, 'clips'))).toEqual([basename(result.savedTo)])
  })

  it('enforces the byte limit and removes the partial staging file', async () => {
    await expect(saveVideoStreamToWorkspace({
      workspaceRoot: root,
      folder: 'clips',
      taskId: 'cgt-over-limit',
      chunks: chunks([1, 2], [3, 4, 5]),
      maxBytes: 4,
    })).rejects.toThrow('above the 4 byte limit')
    expect(await readdir(join(root, 'clips'))).toEqual([])
  })

  it('removes the partial file when the caller aborts mid-download', async () => {
    const controller = new AbortController()
    async function* aborting(): AsyncIterable<Uint8Array> {
      yield new Uint8Array([1, 2])
      controller.abort(new Error('stop'))
      yield new Uint8Array([3, 4])
    }

    await expect(saveVideoStreamToWorkspace({
      workspaceRoot: root,
      folder: 'clips',
      taskId: 'cgt-abort',
      chunks: aborting(),
      signal: controller.signal,
    })).rejects.toThrow('stop')
    expect(await readdir(join(root, 'clips'))).toEqual([])
  })
})
