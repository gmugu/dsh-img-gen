/** Mobile-cloud Token Plan Seedance model-specific video route. */
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment';
import { type VideoMode } from './video-shared.js';
import { type AsyncVideoResult } from './video-task.js';
export interface SeedanceVideoInputImage {
    data: Uint8Array;
    mediaType: ImageMediaType;
}
export interface SeedanceVideoOptions {
    apiKey: string;
    /** Token Plan gateway base URL, for example `https://moma.cmecloud.cn/tokenplan`. */
    baseURL: string;
    /** Concrete Seedance model id from the Token Plan address list. */
    model: string;
    mode: VideoMode;
    prompt: string;
    images: readonly SeedanceVideoInputImage[];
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
    /** Test seam; production uses the provider's recommended polling cadence. */
    pollIntervalMs?: number;
}
export type SeedanceVideoResult = AsyncVideoResult;
/** Build the Seedance create-task body used by the Token Plan `/api/v3` route. */
export declare function buildSeedanceVideoTaskBody(input: {
    model: string;
    mode: VideoMode;
    prompt: string;
    images: readonly SeedanceVideoInputImage[];
    ratio: string;
    resolution: string;
    durationSeconds: number;
    generateAudio: boolean;
    watermark: boolean;
}): Record<string, unknown>;
/**
 * Submit one Seedance-model task through Token Plan, poll it to completion, and
 * stream the result into `save`.
 */
export declare function generateEcloudSeedanceVideo(options: SeedanceVideoOptions): Promise<SeedanceVideoResult>;
