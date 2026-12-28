/** Video-generation values shared by the Host and browser Bundle faces. */
/** The only video API this bundle calls: Mobile Cloud Token Plan video-auto. */
export declare const VIDEO_PROVIDER_ID = "ecloud-token-plan";
export declare const VIDEO_PROVIDER_DISPLAY_NAME = "\u79FB\u52A8\u4E91 Token Plan";
/**
 * Dedicated video-generation credential, independent from the chat provider's
 * `YIDONG_API_KEY`. Editing one never changes the other.
 */
export declare const ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV = "YIDONG_VIDEO_API_KEY";
/** Token Plan gateway and the auto-router model id. */
export declare const DEFAULT_ECLOUD_TOKEN_PLAN_BASE_URL = "https://moma.cmecloud.cn/tokenplan";
export declare const ECLOUD_TOKEN_PLAN_VIDEO_MODEL = "video-auto";
/** Routing rules accepted by the video-auto gateway (`X-Video-Auto-Rule`). */
export declare const VIDEO_AUTO_RULES: readonly ["balance", "quality"];
export type VideoAutoRule = typeof VIDEO_AUTO_RULES[number];
export declare const DEFAULT_VIDEO_AUTO_RULE: VideoAutoRule;
/** True when a value is a video-auto routing rule. */
export declare function isVideoAutoRule(value: unknown): value is VideoAutoRule;
/**
 * Selectable Token Plan video models. `video-auto` uses the video-synthesis
 * router; the Seedance ids use the Token Plan Seedance `/api/v3` route.
 */
export declare const VIDEO_MODELS: readonly ["video-auto", "doubao-seedance-2.0", "doubao-seedance-2.5"];
export type VideoModel = typeof VIDEO_MODELS[number];
export declare const DEFAULT_VIDEO_MODEL: VideoModel;
export type VideoApiKind = 'video-auto' | 'seedance';
/** Per-model API route and locally enforced duration/reference limits. */
export interface VideoModelSpec {
    kind: VideoApiKind;
    minDurationSeconds: number;
    maxDurationSeconds: number;
    maxReferenceImages: number;
}
export declare const VIDEO_MODEL_SPECS: Record<VideoModel, VideoModelSpec>;
/** True when a model id is one of the supported Token Plan video models. */
export declare function isVideoModel(value: unknown): value is VideoModel;
/** Output aspect ratios accepted by the Token Plan video-auto API. */
export declare const VIDEO_ASPECT_RATIOS: readonly ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"];
export type VideoAspectRatio = typeof VIDEO_ASPECT_RATIOS[number];
/** Output resolutions exposed by the settings card and tools. */
export declare const VIDEO_RESOLUTIONS: readonly ["480p", "720p", "1080p"];
export type VideoResolution = typeof VIDEO_RESOLUTIONS[number];
/** Image-conditioned video modes. The provider treats these as mutually exclusive. */
export declare const VIDEO_IMAGE_MODES: readonly ["first_frame", "first_last", "reference"];
export type VideoImageMode = typeof VIDEO_IMAGE_MODES[number];
/** Every video task shape: plain text or one of the image-conditioned modes. */
export type VideoMode = 'text' | VideoImageMode;
/** Defaults used by the config schema and the settings card. */
export declare const DEFAULT_VIDEO_ASPECT_RATIO: VideoAspectRatio;
export declare const DEFAULT_VIDEO_RESOLUTION: VideoResolution;
export declare const DEFAULT_VIDEO_DURATION_SECONDS = 5;
export declare const DEFAULT_VIDEO_GENERATE_AUDIO = true;
export declare const DEFAULT_VIDEO_WATERMARK = false;
export declare const DEFAULT_VIDEO_TIMEOUT_MS: number;
export declare const DEFAULT_VIDEO_WORKSPACE_FOLDER = "dsh-video-gen";
/**
 * Hard limits applied locally before a paid video task is created. The API
 * caps the JSON request body at 64 MB; 40 MiB of raw images stays below that
 * after Base64 expansion and JSON overhead.
 */
export declare const MAX_VIDEO_INPUT_IMAGE_BYTES: number;
export declare const MAX_VIDEO_DOWNLOAD_BYTES: number;
