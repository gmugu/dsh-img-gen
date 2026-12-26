import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { apply } from '../src/client/index.js'
import { VideoGenerationSettingsCard } from '../src/client/video-settings.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('client settings sections', () => {
  it('registers a separate video section alongside the image section', () => {
    vi.stubGlobal('document', {
      createElement: () => ({ dataset: {}, textContent: '', remove: () => {} }),
      head: { appendChild: () => {} },
    })
    const registrations: Array<{ options: Record<string, unknown>; component: unknown }> = []
    const form = {
      getSnapshot: () => ({ writable: true, value: {} }),
      subscribe: () => () => {},
      set: async () => true,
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
  })
})
