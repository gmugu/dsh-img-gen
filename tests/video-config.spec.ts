import { describe, expect, it } from 'vitest'

import { Config } from '../src/config.js'
import {
  parseVideoDuration,
  resolveVideoProvider,
} from '../src/video-config.js'
import {
  DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL,
  ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV,
} from '../src/video-shared.js'

describe('video provider resolution', () => {
  it('resolves the Token Plan video-auto profile by default', () => {
    expect(resolveVideoProvider({})).toEqual({
      provider: 'ecloud-token-plan',
      displayName: '移动云 Token Plan',
      apiKeyRef: ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV,
      baseURL: DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL,
      model: 'video-auto',
      apiKind: 'video-auto',
      routeRule: 'balance',
      aspectRatio: '16:9',
      resolution: '720p',
      durationSeconds: 5,
      generateAudio: true,
      watermark: false,
      timeoutMs: 15 * 60 * 1000,
      workspaceFolder: 'dsh-video-gen',
      minDurationSeconds: 2,
      maxDurationSeconds: 30,
      maxReferenceImages: 10,
    })
  })

  it('uses configured output defaults and the fixed Mobile Cloud gateway', () => {
    const resolved = resolveVideoProvider({
      videoAspectRatio: '9:16',
      videoResolution: '1080p',
      videoDurationSeconds: -1,
      videoGenerateAudio: false,
      videoWatermark: true,
      videoTimeoutMs: 120_000,
      videoWorkspaceFolder: 'clips',
    })

    expect(resolved).toMatchObject({
      baseURL: DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL,
      model: 'video-auto',
      aspectRatio: '9:16',
      resolution: '1080p',
      durationSeconds: -1,
      generateAudio: false,
      watermark: true,
      timeoutMs: 120_000,
      workspaceFolder: 'clips',
    })
  })

  it('validates the 2–30 second duration range', () => {
    expect(parseVideoDuration(-1)).toBe(-1)
    expect(parseVideoDuration(2)).toBe(2)
    expect(parseVideoDuration(30)).toBe(30)
    for (const value of [1, 31, 4.5, '5', null]) {
      expect(() => parseVideoDuration(value)).toThrow('must be -1')
    }
  })

  it('selects Seedance models with their own route, duration, and reference limits', () => {
    const configured = resolveVideoProvider({ videoModel: 'doubao-seedance-2.5', videoDurationSeconds: 20 })
    expect(configured).toMatchObject({
      model: 'doubao-seedance-2.5',
      apiKind: 'seedance',
      apiKeyRef: ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV,
      minDurationSeconds: 4,
      maxDurationSeconds: 30,
      maxReferenceImages: 30,
    })

    const overridden = resolveVideoProvider({ videoModel: 'doubao-seedance-2.5', videoDurationSeconds: 5 }, 'doubao-seedance-2.0')
    expect(overridden).toMatchObject({
      model: 'doubao-seedance-2.0',
      apiKind: 'seedance',
      minDurationSeconds: 4,
      maxDurationSeconds: 15,
      maxReferenceImages: 9,
    })

    expect(() => resolveVideoProvider({ videoModel: 'doubao-seedance-2.0', videoDurationSeconds: 20 }))
      .toThrow('Configured video duration must be -1 (automatic) or an integer from 4 to 15 seconds')
    expect(() => resolveVideoProvider({ videoModel: 'doubao-seedance-2.0' }, 'doubao-seedance-9'))
      .toThrow('Unsupported video model')
  })

  it('limits Seedance 2.0 model-specific duration to 15 seconds', () => {
    expect(parseVideoDuration(15, 'video duration', 4, 15)).toBe(15)
    expect(() => parseVideoDuration(16, 'video duration', 4, 15)).toThrow('from 4 to 15 seconds')
  })

  it('selects and validates the video-auto routing rule', () => {
    expect(resolveVideoProvider({ videoAutoRule: 'quality' })).toMatchObject({ routeRule: 'quality' })
    expect(resolveVideoProvider({ videoAutoRule: 'quality' }, 'video-auto', 'balance')).toMatchObject({ routeRule: 'balance' })
    expect(resolveVideoProvider({ videoAutoRule: 'quality' }, 'doubao-seedance-2.5').routeRule).toBeUndefined()

    expect(() => resolveVideoProvider({}, 'video-auto', 'fast')).toThrow('Unsupported video-auto routing rule')
    expect(() => resolveVideoProvider({}, 'doubao-seedance-2.0', 'quality')).toThrow('route_rule only applies to the video-auto model')
    expect(() => resolveVideoProvider({ videoAutoRule: 'quality' }, 'doubao-seedance-2.0', 'balance')).toThrow('route_rule only applies')
  })

  it('fills every video default through the volatile config schema', () => {
    const cell = Config({}) as unknown as { get: () => Record<string, unknown> }
    const config = cell.get()
    expect(config.videoProvider).toBeUndefined()
    expect(config.ecloudVideoBaseURL).toBeUndefined()
    expect(config.ecloudVideoModel).toBeUndefined()
    expect(config.ecloudTokenPlanBaseURL).toBeUndefined()
    expect(config.videoModel).toBe('video-auto')
    expect(config.videoAutoRule).toBe('balance')
    expect(config.videoAspectRatio).toBe('16:9')
    expect(config.videoResolution).toBe('720p')
    expect(config.videoDurationSeconds).toBe(5)
    expect(config.videoGenerateAudio).toBe(true)
    expect(config.videoWatermark).toBe(false)
    expect(config.videoTimeoutMs).toBe(15 * 60 * 1000)
    expect(config.videoWorkspaceFolder).toBe('dsh-video-gen')
  })
})
