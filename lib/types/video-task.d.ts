/** A provider HTTP failure; retryable marks 429/5xx/network/timeout cases. */
export declare class VideoHttpError extends Error {
    readonly status: number;
    readonly retryable: boolean;
    constructor(status: number, message: string, retryable: boolean);
}
/** The remote task reached a terminal failure state; do not cancel it again. */
export declare class VideoTaskTerminalError extends Error {
    constructor(message: string);
}
/** One normalized poll answer returned by a provider query. */
export type VideoTaskState = {
    state: 'running';
    status: string;
} | {
    state: 'succeeded';
    status: string;
    videoUrl: string;
} | {
    state: 'failed';
    message: string;
};
/** Streamed result handed to the caller's durable storage. */
export interface VideoSaveSinkInput {
    taskId: string;
    mediaType: 'video/mp4';
    videoUrl: string;
    chunks: AsyncIterable<Uint8Array>;
}
export interface VideoSaveResult {
    savedTo: string;
    bytes: number;
}
export type VideoSave = (input: VideoSaveSinkInput) => Promise<VideoSaveResult>;
/** One complete create → poll → save operation. */
export interface AsyncVideoRun {
    timeoutMs: number;
    pollIntervalMs?: number;
    signal: AbortSignal;
    create: () => Promise<{
        taskId: string;
    }>;
    query: (taskId: string) => Promise<VideoTaskState>;
    /** Best-effort cancellation for queued work; running work may reject. */
    cancel?: (taskId: string) => void;
    save: VideoSave;
}
export interface AsyncVideoResult {
    taskId: string;
    mediaType: 'video/mp4';
    savedTo: string;
    bytes: number;
}
/**
 * Run one provider task. Task creation is attempted once: a timed-out POST
 * may already have created a billable task, so retrying it could double-charge.
 */
export declare function runAsyncVideo(run: AsyncVideoRun): Promise<AsyncVideoResult>;
/**
 * Read a JSON response from a provider gateway. The API key is only used for
 * redaction here; callers put it in the request headers themselves.
 */
export declare function requestVideoJson(options: {
    method: 'GET' | 'POST';
    url: string;
    headers: Record<string, string>;
    apiKey: string;
    signal: AbortSignal;
    body?: unknown;
}): Promise<unknown>;
export declare function isRetryableStatus(status: number): boolean;
/**
 * Pull the most useful provider error message from either gateway's JSON
 * shape: `{error:{code,message}}`, `{code,message}`, or `{output:{code,message}}`.
 */
export declare function errorText(parsed: unknown): string;
/** Download the finished MP4 and stream it into the caller's save callback. */
export declare function saveVideoFromUrl(options: {
    taskId: string;
    videoUrl: string;
    signal: AbortSignal;
    save: VideoSave;
}): Promise<VideoSaveResult>;
/** Abortable delay used between task queries. */
export declare function sleep(ms: number, signal: AbortSignal): Promise<void>;
export declare function abortReason(signal: AbortSignal): Error;
