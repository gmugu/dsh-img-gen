/** Mobile-cloud MoMA Token Plan video-auto adapter. */
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment';
import { type VideoAutoRule, type VideoMode } from './video-shared.js';
import { type AsyncVideoResult } from './video-task.js';
export interface EcloudTokenPlanVideoInputImage {
    data: Uint8Array;
    mediaType: ImageMediaType;
}
export interface EcloudTokenPlanVideoOptions {
    apiKey: string;
    /** Token Plan gateway base URL, for example `https://moma.cmecloud.cn/tokenplan`. */
    baseURL: string;
    /** Routing rule for the video-auto gateway (`X-Video-Auto-Rule`). */
    routeRule: VideoAutoRule;
    mode: VideoMode;
    prompt: string;
    images: readonly EcloudTokenPlanVideoInputImage[];
    /** Provider ratio value. Image-conditioned calls pass `adaptive`. */
    ratio: string;
    resolution: string;
    durationSeconds: number;
    generateAudio: boolean;
    watermark: boolean;
    timeoutMs: number;
    signal: AbortSignal;
    save: (input: {
        taskId: string;
        mediaType: 'video/mp4';
        videoUrl: string;
        chunks: AsyncIterable<Uint8Array>;
    }) => Promise<{
        savedTo: string;
        bytes: number;
    }>;
    /** Test seam; production uses a slower cadence recommended by the provider. */
    pollIntervalMs?: number;
}
export type EcloudTokenPlanVideoResult = AsyncVideoResult;
/**
 * Build the video-auto request body. Text-to-video sends prompt only;
 * image-conditioned modes send the ordered media list and nothing else.
 */
export declare function buildEcloudTokenPlanVideoTaskBody(input: {
    mode: VideoMode;
    prompt: string;
    images: readonly EcloudTokenPlanVideoInputImage[];
    ratio: string;
    resolution: string;
    durationSeconds: number;
    generateAudio: boolean;
    watermark: boolean;
}): Record<string, unknown>;
/**
 * Submit one Token Plan video-auto task, poll it to completion, and stream the
 * result into `save`.
 */
export declare function generateEcloudTokenPlanVideo(options: EcloudTokenPlanVideoOptions): Promise<EcloudTokenPlanVideoResult>;
