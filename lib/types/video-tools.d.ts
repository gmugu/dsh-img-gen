/** Agent-facing video generation tools. */
import type { Context } from '@deepseek-ai/cordis';
import type { Config } from './config.js';
/**
 * Register both video tools with the live config reader supplied by the
 * bundle. `options.pollIntervalMs` is an internal test seam; production uses
 * the provider's polling cadence.
 */
export declare function registerVideoTools(ctx: Context, currentConfig: () => Config, options?: {
    pollIntervalMs?: number;
}): void;
