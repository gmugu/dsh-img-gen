/** Resolve the Token Plan video-generation profile for one tool call. */
import type { Config } from './config.js';
import { VIDEO_PROVIDER_ID, type VideoApiKind, type VideoAspectRatio, type VideoAutoRule, type VideoModel, type VideoResolution } from './video-shared.js';
/** Fully resolved settings for one video call. */
export interface ResolvedVideoProfile {
    provider: typeof VIDEO_PROVIDER_ID;
    displayName: string;
    apiKeyRef: string;
    baseURL: string;
    model: VideoModel;
    /** Which Token Plan video API the selected model uses. */
    apiKind: VideoApiKind;
    /** `video-auto` routing rule; absent for Seedance model-specific routes. */
    routeRule?: VideoAutoRule;
    /** Text-to-video default. Image-conditioned calls always use `adaptive`. */
    aspectRatio: VideoAspectRatio;
    resolution: VideoResolution;
    durationSeconds: number;
    generateAudio: boolean;
    watermark: boolean;
    timeoutMs: number;
    workspaceFolder: string;
    /** Selected model's explicit duration range; `-1` is always accepted. */
    minDurationSeconds: number;
    maxDurationSeconds: number;
    /** Local reference-image ceiling for the selected model. */
    maxReferenceImages: number;
}
/** True when a persisted/default value is one of the supported ratios. */
export declare function isVideoAspectRatio(value: unknown): value is VideoAspectRatio;
/** True when a persisted/default value is one of the supported resolutions. */
export declare function isVideoResolution(value: unknown): value is VideoResolution;
/** Validate a duration against the selected model's range. */
export declare function parseVideoDuration(value: unknown, label?: string, minSeconds?: number, maxSeconds?: number): number;
/** Resolve the Token Plan video settings and the selected model's route. */
export declare function resolveVideoProvider(config: Config, modelOverride?: string, routeRuleOverride?: string): ResolvedVideoProfile;
export type { VideoAspectRatio, VideoAutoRule, VideoModel, VideoResolution };
