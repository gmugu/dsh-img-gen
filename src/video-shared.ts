/** Video-generation values shared by the Host and browser Bundle faces. */

/** The only video API this bundle calls: Mobile Cloud Token Plan video-auto. */
export const VIDEO_PROVIDER_ID = 'ecloud-token-plan'
export const VIDEO_PROVIDER_DISPLAY_NAME = '移动云 Token Plan'

/**
 * Dedicated video-generation credential, independent from the chat provider's
 * `YIDONG_API_KEY`. Editing one never changes the other.
 */
export const ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV = 'YIDONG_VIDEO_API_KEY'

/** Token Plan gateway and the auto-router model id. */
export const DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL = 'https://moma.cmecloud.cn/tokenplan'
export const ECLOUD_TOKEN_PLAN_VIDEO_MODEL = 'video-auto'

/** Routing rules accepted by the video-auto gateway (`X-Video-Auto-Rule`). */
export const VIDEO_AUTO_RULES = ['balance', 'quality'] as const
export type VideoAutoRule = typeof VIDEO_AUTO_RULES[number]
export const DEFAULT_VIDEO_AUTO_RULE: VideoAutoRule = 'balance'

/** True when a value is a video-auto routing rule. */
export function isVideoAutoRule(value: unknown): value is VideoAutoRule {
  return typeof value === 'string' && (VIDEO_AUTO_RULES as readonly string[]).includes(value)
}

/**
 * Selectable Token Plan video models. `video-auto` uses the video-synthesis
 * router; the Seedance ids use the Token Plan Seedance `/api/v3` route.
 */
export const VIDEO_MODELS = ['video-auto', 'doubao-seedance-2.0', 'doubao-seedance-2.5'] as const
export type VideoModel = typeof VIDEO_MODELS[number]
export const DEFAULT_VIDEO_MODEL: VideoModel = 'video-auto'
export type VideoApiKind = 'video-auto' | 'seedance'

/** Per-model API route and locally enforced duration/reference limits. */
export interface VideoModelSpec {
  kind: VideoApiKind
  minDurationSeconds: number
  maxDurationSeconds: number
  maxReferenceImages: number
}

export const VIDEO_MODEL_SPECS: Record<VideoModel, VideoModelSpec> = {
  'video-auto': { kind: 'video-auto', minDurationSeconds: 2, maxDurationSeconds: 30, maxReferenceImages: 10 },
  'doubao-seedance-2.0': { kind: 'seedance', minDurationSeconds: 4, maxDurationSeconds: 15, maxReferenceImages: 9 },
  'doubao-seedance-2.5': { kind: 'seedance', minDurationSeconds: 4, maxDurationSeconds: 30, maxReferenceImages: 30 },
}

/** True when a model id is one of the supported Token Plan video models. */
export function isVideoModel(value: unknown): value is VideoModel {
  return typeof value === 'string' && (VIDEO_MODELS as readonly string[]).includes(value)
}

/** Output aspect ratios accepted by the Token Plan video-auto API. */
export const VIDEO_ASPECT_RATIOS = [
  '16:9',
  '4:3',
  '1:1',
  '3:4',
  '9:16',
  '21:9',
  'adaptive',
] as const
export type VideoAspectRatio = typeof VIDEO_ASPECT_RATIOS[number]

/** Output resolutions exposed by the settings card and tools. */
export const VIDEO_RESOLUTIONS = ['480p', '720p', '1080p'] as const
export type VideoResolution = typeof VIDEO_RESOLUTIONS[number]

/** Image-conditioned video modes. The provider treats these as mutually exclusive. */
export const VIDEO_IMAGE_MODES = ['first_frame', 'first_last', 'reference'] as const
export type VideoImageMode = typeof VIDEO_IMAGE_MODES[number]

/** Every video task shape: plain text or one of the image-conditioned modes. */
export type VideoMode = 'text' | VideoImageMode

/** Defaults used by the config schema and the settings card. */
export const DEFAULT_VIDEO_ASPECT_RATIO: VideoAspectRatio = '16:9'
export const DEFAULT_VIDEO_RESOLUTION: VideoResolution = '720p'
export const DEFAULT_VIDEO_DURATION_SECONDS = 5
export const DEFAULT_VIDEO_GENERATE_AUDIO = true
export const DEFAULT_VIDEO_WATERMARK = false
export const DEFAULT_VIDEO_TIMEOUT_MS = 15 * 60 * 1000
export const DEFAULT_VIDEO_WORKSPACE_FOLDER = 'dsh-video-gen'

/**
 * Hard limits applied locally before a paid video task is created. The API
 * caps the JSON request body at 64 MB; 40 MiB of raw images stays below that
 * after Base64 expansion and JSON overhead.
 */
export const MAX_VIDEO_INPUT_IMAGE_BYTES = 40 * 1024 * 1024
export const MAX_VIDEO_DOWNLOAD_BYTES = 512 * 1024 * 1024
