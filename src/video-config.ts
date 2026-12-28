/** Resolve the Token Plan video-generation profile for one tool call. */
import type { Config } from './config.js'
import {
  DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL,
  DEFAULT_VIDEO_ASPECT_RATIO,
  DEFAULT_VIDEO_AUTO_RULE,
  DEFAULT_VIDEO_DURATION_SECONDS,
  DEFAULT_VIDEO_GENERATE_AUDIO,
  DEFAULT_VIDEO_MODEL,
  DEFAULT_VIDEO_RESOLUTION,
  DEFAULT_VIDEO_TIMEOUT_MS,
  DEFAULT_VIDEO_WATERMARK,
  DEFAULT_VIDEO_WORKSPACE_FOLDER,
  ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV,
  ECLOUD_TOKEN_PLAN_VIDEO_MODEL,
  VIDEO_ASPECT_RATIOS,
  VIDEO_AUTO_RULES,
  VIDEO_MODELS,
  VIDEO_MODEL_SPECS,
  VIDEO_PROVIDER_DISPLAY_NAME,
  VIDEO_PROVIDER_ID,
  VIDEO_RESOLUTIONS,
  isVideoAutoRule,
  isVideoModel,
  type VideoApiKind,
  type VideoAspectRatio,
  type VideoAutoRule,
  type VideoModel,
  type VideoResolution,
} from './video-shared.js'

/** Fully resolved settings for one video call. */
export interface ResolvedVideoProfile {
  provider: typeof VIDEO_PROVIDER_ID
  displayName: string
  apiKeyRef: string
  baseURL: string
  model: VideoModel
  /** Which Token Plan video API the selected model uses. */
  apiKind: VideoApiKind
  /** `video-auto` routing rule; absent for Seedance model-specific routes. */
  routeRule?: VideoAutoRule
  /** Text-to-video default. Image-conditioned calls always use `adaptive`. */
  aspectRatio: VideoAspectRatio
  resolution: VideoResolution
  durationSeconds: number
  generateAudio: boolean
  watermark: boolean
  timeoutMs: number
  workspaceFolder: string
  /** Selected model's explicit duration range; `-1` is always accepted. */
  minDurationSeconds: number
  maxDurationSeconds: number
  /** Local reference-image ceiling for the selected model. */
  maxReferenceImages: number
}

/** True when a persisted/default value is one of the supported ratios. */
export function isVideoAspectRatio(value: unknown): value is VideoAspectRatio {
  return typeof value === 'string' && (VIDEO_ASPECT_RATIOS as readonly string[]).includes(value)
}

/** True when a persisted/default value is one of the supported resolutions. */
export function isVideoResolution(value: unknown): value is VideoResolution {
  return typeof value === 'string' && (VIDEO_RESOLUTIONS as readonly string[]).includes(value)
}

/** Validate a duration against the selected model's range. */
export function parseVideoDuration(
  value: unknown,
  label = 'video duration',
  minSeconds = 2,
  maxSeconds = 30,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || !(value === -1 || (value >= minSeconds && value <= maxSeconds))) {
    throw new Error(`${label} must be -1 (automatic) or an integer from ${String(minSeconds)} to ${String(maxSeconds)} seconds.`)
  }
  return value
}

/** Resolve the Token Plan video settings and the selected model's route. */
export function resolveVideoProvider(
  config: Config,
  modelOverride?: string,
  routeRuleOverride?: string,
): ResolvedVideoProfile {
  const override = typeof modelOverride === 'string' ? modelOverride.trim() : ''
  const model = override.length > 0 ? override : config.videoModel ?? DEFAULT_VIDEO_MODEL
  if (!isVideoModel(model)) {
    throw new Error(`Unsupported video model ${JSON.stringify(model)}. Use one of ${VIDEO_MODELS.join(', ')}.`)
  }
  const spec = VIDEO_MODEL_SPECS[model]
  const ruleOverride = typeof routeRuleOverride === 'string' ? routeRuleOverride.trim() : ''
  if (ruleOverride.length > 0 && !isVideoAutoRule(ruleOverride)) {
    throw new Error(`Unsupported video-auto routing rule ${JSON.stringify(ruleOverride)}. Use one of ${VIDEO_AUTO_RULES.join(', ')}.`)
  }
  if (ruleOverride.length > 0 && model !== ECLOUD_TOKEN_PLAN_VIDEO_MODEL) {
    throw new Error(`route_rule only applies to the ${ECLOUD_TOKEN_PLAN_VIDEO_MODEL} model; omit it when using ${model}.`)
  }
  const configuredRule = config.videoAutoRule ?? DEFAULT_VIDEO_AUTO_RULE
  if (!isVideoAutoRule(configuredRule)) {
    throw new Error(`Invalid video-auto routing rule ${JSON.stringify(configuredRule)}. Use one of ${VIDEO_AUTO_RULES.join(', ')}.`)
  }
  const routeRule = model === ECLOUD_TOKEN_PLAN_VIDEO_MODEL
    ? (ruleOverride.length > 0 ? ruleOverride as VideoAutoRule : configuredRule)
    : undefined
  const baseURL = DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL
  const aspectRatio = config.videoAspectRatio ?? DEFAULT_VIDEO_ASPECT_RATIO
  if (!isVideoAspectRatio(aspectRatio)) {
    throw new Error(`Invalid video aspect ratio ${JSON.stringify(aspectRatio)}. Use one of ${VIDEO_ASPECT_RATIOS.join(', ')}.`)
  }
  const resolution = config.videoResolution ?? DEFAULT_VIDEO_RESOLUTION
  if (!isVideoResolution(resolution)) {
    throw new Error(`Invalid video resolution ${JSON.stringify(resolution)}. Use one of ${VIDEO_RESOLUTIONS.join(', ')}.`)
  }
  const durationSeconds = parseVideoDuration(
    config.videoDurationSeconds ?? DEFAULT_VIDEO_DURATION_SECONDS,
    'Configured video duration',
    spec.minDurationSeconds,
    spec.maxDurationSeconds,
  )
  const timeoutMs = config.videoTimeoutMs ?? DEFAULT_VIDEO_TIMEOUT_MS
  if (!Number.isFinite(timeoutMs) || timeoutMs < 60_000 || timeoutMs > 3_600_000) {
    throw new Error('Configured video timeout must be between 60000 and 3600000 milliseconds.')
  }

  return {
    provider: VIDEO_PROVIDER_ID,
    displayName: VIDEO_PROVIDER_DISPLAY_NAME,
    apiKeyRef: ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV,
    baseURL,
    model,
    apiKind: spec.kind,
    ...(routeRule === undefined ? {} : { routeRule }),
    aspectRatio,
    resolution,
    durationSeconds,
    generateAudio: config.videoGenerateAudio ?? DEFAULT_VIDEO_GENERATE_AUDIO,
    watermark: config.videoWatermark ?? DEFAULT_VIDEO_WATERMARK,
    timeoutMs,
    workspaceFolder: (config.videoWorkspaceFolder ?? DEFAULT_VIDEO_WORKSPACE_FOLDER).trim(),
    minDurationSeconds: spec.minDurationSeconds,
    maxDurationSeconds: spec.maxDurationSeconds,
    maxReferenceImages: spec.maxReferenceImages,
  }
}

export type { VideoAspectRatio, VideoAutoRule, VideoModel, VideoResolution }
