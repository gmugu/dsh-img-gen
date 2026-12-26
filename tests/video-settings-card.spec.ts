import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'
import { VideoGenerationSettingsCard } from '../src/client/video-settings.js'

// The form handlers are exercised without a DOM; effects and host
// subscriptions are outside this form-action harness.
const hooks = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0 }))
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useEffect: () => {},
    useState(initial: unknown) {
      const index = hooks.cursor++
      if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial
      return [hooks.values[index], (next: unknown) => {
        hooks.values[index] = typeof next === 'function' ? next(hooks.values[index]) : next
      }]
    },
  }
})

type Element = ReactElement<Record<string, any>>
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (node === null || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}
function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join('')
  if (node === null || typeof node === 'boolean' || node === undefined) return ''
  if (typeof node !== 'object') return String(node)
  return 'props' in node ? text((node as Element).props.children) : ''
}

function harness(options: { writable?: boolean; batch?: boolean } = {}) {
  const setKey = vi.fn(async () => ({ ok: true }))
  const setSetting = vi.fn(async () => {})
  const setMany = vi.fn(async (entries: ReadonlyArray<readonly [string, unknown]>) => {
    for (const [field, value] of entries) await setSetting(field, value)
  })
  const props = {
    scope: {
      getSnapshot: () => ({
        writable: options.writable ?? true,
        value: {
          videoModel: 'video-auto',
          videoAspectRatio: '9:16',
          videoResolution: '1080p',
          videoDurationSeconds: 8,
          videoGenerateAudio: false,
          videoWatermark: true,
          videoTimeoutMs: 120_000,
          videoWorkspaceFolder: 'clips',
        },
      }),
      subscribe: vi.fn(),
      set: setSetting,
      ...(options.batch === false ? {} : { setMany }),
    },
    credentials: { describe: vi.fn(async () => ({ ok: true, value: {} })), set: setKey },
    credentialsAvailable: () => true,
    credentialEvents: { listen: vi.fn(() => () => {}) },
    locale: { getSnapshot: () => ({ active: 'zh' }) },
  } as unknown as Parameters<typeof VideoGenerationSettingsCard>[0]
  const render = () => {
    hooks.cursor = 0
    return VideoGenerationSettingsCard(props)
  }
  const find = (predicate: (element: Element) => boolean) => elements(render()).find(predicate)!
  return {
    setKey,
    setSetting,
    setMany,
    render,
    form: () => find(element => element.type === 'form'),
    keyInput: () => {
      const input = find(element => element.props.type === 'password')
      return { input, type: (value: string) => input.props.onChange({ target: { value } }) }
    },
    durationInput: () => find(element => element.props.type === 'number' && element.props.min === -1),
    modelSelect: () => find(element => element.type === 'select' && elements(element.props.children).some(option => option.props.value === 'video-auto')),
    saveButton: () => find(element => element.type === 'button' && text(element) === '保存视频设置'),
    submit: () => find(element => element.type === 'form').props.onSubmit({ preventDefault() {} }),
    message: () => elements(render()).map(element => element.props.role === 'status' ? text(element) : '').join(''),
  }
}

beforeEach(() => {
  hooks.values = []
  hooks.cursor = 0
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('video settings card', () => {
  it('saves configuration fields and a newly entered API key together', async () => {
    const form = harness()
    const key = form.keyInput()
    key.type('  sk-video-test  ')
    form.submit()

    await vi.waitFor(() => expect(form.setKey).toHaveBeenCalledWith('YIDONG_API_KEY', 'sk-video-test'))
    expect(form.setMany).toHaveBeenCalledTimes(1)
    expect(form.setMany.mock.calls[0]?.[0]).toEqual([
      ['videoModel', 'video-auto'],
      ['videoAspectRatio', '9:16'],
      ['videoResolution', '1080p'],
      ['videoDurationSeconds', 8],
      ['videoGenerateAudio', false],
      ['videoWatermark', true],
      ['videoTimeoutMs', 120_000],
      ['videoWorkspaceFolder', 'clips'],
    ])
    expect(form.setSetting).toHaveBeenCalledWith('videoModel', 'video-auto')
    expect(form.setSetting).toHaveBeenCalledWith('videoAspectRatio', '9:16')
    expect(form.setSetting).toHaveBeenCalledWith('videoResolution', '1080p')
    expect(form.setSetting).toHaveBeenCalledWith('videoDurationSeconds', 8)
    expect(form.setSetting).toHaveBeenCalledWith('videoGenerateAudio', false)
    expect(form.setSetting).toHaveBeenCalledWith('videoWatermark', true)
    expect(form.setSetting).toHaveBeenCalledWith('videoTimeoutMs', 120_000)
    expect(form.setSetting).toHaveBeenCalledWith('videoWorkspaceFolder', 'clips')
    expect(form.message()).toContain('视频设置已保存')
    expect(form.keyInput().input.props.value).toBe('')
  })

  it('rejects an out-of-range default duration without writing settings or the key', async () => {
    const form = harness()
    form.durationInput().props.onChange({ target: { value: '1' } })
    form.keyInput().type('sk-video-test')
    form.submit()

    await vi.waitFor(() => expect(form.message()).toContain('默认时长必须是 -1，或 2–30'))
    expect(form.setSetting).not.toHaveBeenCalled()
    expect(form.setKey).not.toHaveBeenCalled()
  })

  it('uses the selected Seedance model duration range', async () => {
    const form = harness()
    form.modelSelect().props.onChange({ target: { value: 'doubao-seedance-2.0' } })
    form.durationInput().props.onChange({ target: { value: '20' } })
    form.submit()

    await vi.waitFor(() => expect(form.message()).toContain('默认时长必须是 -1，或 4–15'))
    expect(form.setSetting).not.toHaveBeenCalled()
  })

  it('saves a selected Seedance model with a compatible duration', async () => {
    const form = harness()
    form.modelSelect().props.onChange({ target: { value: 'doubao-seedance-2.5' } })
    form.durationInput().props.onChange({ target: { value: '20' } })
    form.submit()

    await vi.waitFor(() => expect(form.message()).toContain('视频设置已保存'))
    expect(form.setSetting).toHaveBeenCalledWith('videoModel', 'doubao-seedance-2.5')
    expect(form.setSetting).toHaveBeenCalledWith('videoDurationSeconds', 20)
  })

  it('disables the save button when the profile is read-only', () => {
    const form = harness({ writable: false })
    expect(form.saveButton().props.disabled).toBe(true)
  })

  it('does not render a gateway address field', () => {
    const form = harness()
    expect(elements(form.render()).some(element => element.type === 'input' && element.props.type === 'url')).toBe(false)
  })

  it('falls back to per-field writes when no batch writer is provided', async () => {
    const form = harness({ batch: false })
    form.submit()

    await vi.waitFor(() => expect(form.message()).toContain('视频设置已保存'))
    expect(form.setMany).not.toHaveBeenCalled()
    expect(form.setSetting).toHaveBeenCalledTimes(8)
  })
})
