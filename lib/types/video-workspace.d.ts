/** Resolve a configured video folder, rejecting lexical escapes. */
export declare function videoWorkspaceDir(workspaceRoot: string, folder: string | undefined): string;
/** Stable, filesystem-safe file name derived from an untrusted task id. */
export declare function videoWorkspaceName(taskId: string): string;
/**
 * Validate the video destination before a billable task is created. This
 * walks symlinks to reject a configured folder that escapes the workspace.
 */
export declare function assertVideoWorkspace(workspaceRoot: string, folder: string | undefined): Promise<string>;
/**
 * Write a downloaded video stream under the session workspace.
 *
 * Bytes go to a same-directory staging file and are renamed only after the
 * stream and all checks succeed. A cancellation or size failure removes both
 * the staging file and any just-renamed target, so a failed call never leaves
 * a half-written video behind.
 */
export declare function saveVideoStreamToWorkspace(options: {
    workspaceRoot: string;
    folder?: string | undefined;
    taskId: string;
    chunks: AsyncIterable<Uint8Array>;
    signal?: AbortSignal;
    maxBytes?: number;
}): Promise<{
    savedTo: string;
    bytes: number;
}>;
