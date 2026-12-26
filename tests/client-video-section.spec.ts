import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { apply } from '../src/client/index.js'
import { VideoGenerationSettingsCard } from '../src/client/video-settings.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('client settings sections', () => {
  it('registers a separate video section and batches Scope writes atomically', async () => {
    vi.stubGlobal('document', {
      createElement: () => ({ dataset: {}, textContent: '', remove: () => {} }),
      head: { appendChild: () => {} },
    })
    const registrations: Array<{ options: Record<string, unknown>; component: unknown }> = []
    const form = {
      getSnapshot: () => ({ writable: true, value: {} }),
      subscribe: () => () => {},
      set: async () => true,
      mutate: vi.fn(async () => true),
    }
    const ctx = {
      configForms: { get: () => form },
      get: () => undefined,
      effect: (setup: () => unknown) => setup(),
      inject: () => {},
      slots: {
        inject: (_key: string, factory: () => () => void) => factory(),
        register: (options: Record<string, unknown>, component: unknown) => {
          registrations.push({ options, component })
          return () => {}
        },
      },
    } as unknown as Context

    apply(ctx)

    expect(registrations.map(entry => entry.options.id)).toEqual(['image-generation', 'video-generation'])
    expect(registrations.map(entry => entry.options.order)).toEqual([30, 31])
    expect(registrations[1]?.component).toBe(VideoGenerationSettingsCard)
    const label = registrations[1]?.options.label as () => string
    expect(label()).toBe('视频生成')

    const inject = registrations[1]?.options.inject as (() => {
      scope: { setMany?: (entries: ReadonlyArray<readonly [string, unknown]>) => Promise<void> }
    }) | undefined
    const scope = inject?.().scope
    expect(typeof scope?.setMany).toBe('function')
    await scope?.setMany?.([['videoModel', 'doubao-seedance-2.5'], ['videoDurationSeconds', 20]])
    expect(form.mutate).toHaveBeenCalledWith([
      { op: 'set', path: ['videoModel'], value: 'doubao-seedance-2.5' },
      { op: 'set', path: ['videoDurationSeconds'], value: 20 },
    ])
  })
})
