import type { Context } from '@deepseek-ai/cordis';
export interface SettingsScopeSnapshot<T> {
    value: T | undefined;
    writable: boolean;
}
export interface SettingsScope<T> {
    getSnapshot(): SettingsScopeSnapshot<T>;
    subscribe(listener: () => void): () => void;
    set(field: string, value: unknown): Promise<void>;
    /** Apply several fields as one atomic Host write. */
    setMany?(entries: ReadonlyArray<readonly [string, unknown]>): Promise<void>;
}
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import { type ComfyUIWorkflowEntry, type ImageProvider } from '../shared.js';
import type { LocaleService } from './locale.js';
type Provider = ImageProvider;
interface ImageSettings {
    provider?: Provider;
    googleModel?: string;
    googleEndpoint?: string;
    openaiBaseURL?: string;
    openaiModel?: string;
    openaiCompatBaseURL?: string;
    openaiCompatModel?: string;
    /** Edit-request shape for the openai-compat relay (#41); see src/config.ts. */
    openaiCompatEditFormat?: 'multipart' | 'jsonImageUrlArray';
    /** Extra JSON fields merged into the JSON edit body; ignored in multipart mode. */
    openaiCompatEditExtra?: Record<string, unknown>;
    seedreamBaseURL?: string;
    seedreamModel?: string;
    /** Ark `output_format`; `png` is lossless and keeps an alpha channel. */
    seedreamOutputFormat?: 'png' | 'jpeg';
    /** Ark `watermark`; off removes the baked-in "AI generated" mark. */
    seedreamWatermark?: boolean;
    /** Ark `background`; `transparent` needs an alpha-bearing edit reference. */
    seedreamBackground?: 'opaque' | 'transparent';
    dashscopeEndpoint?: string;
    dashscopeModel?: string;
    qwenTokenPlanEndpoint?: string;
    qwenTokenPlanModel?: string;
    xaiBaseURL?: string;
    xaiModel?: string;
    zhipuBaseURL?: string;
    zhipuModel?: string;
    comfyuiBaseURL?: string;
    comfyuiWorkflows?: ComfyUIWorkflowEntry[];
    comfyuiActiveWorkflow?: string;
    comfyuiWorkflowJson?: string;
    comfyuiWorkflowName?: string;
    comfyuiTimeoutMs?: number;
    saveToWorkspace?: boolean;
    workspaceFolder?: string;
    showProviderPill?: boolean;
}
interface CredentialInfo {
    configured?: boolean;
    source?: string;
    writable?: boolean;
}
interface CredentialResult {
    ok: boolean;
    value?: Readonly<Record<string, CredentialInfo>>;
}
interface CredentialMutationResult {
    ok: boolean;
    error?: {
        message?: string;
    };
}
interface CredentialsRemote {
    describe(refs: string[]): Promise<CredentialResult>;
    set(ref: string, value: string): Promise<CredentialMutationResult>;
    /** Present only on modern hosts; feature-detected before use; undefined while degraded. */
    unset?: ((ref: string) => Promise<CredentialMutationResult>) | undefined;
}
/** Notifies the settings card whenever any credential reference changes on the host. */
interface CredentialEvents {
    listen(callback: () => void): () => void;
}
interface SettingsFace {
    scope: SettingsScope<ImageSettings>;
    credentials: CredentialsRemote;
    /** False while the host core exposes no credentials service; the key UI degrades but the card stays mounted. */
    credentialsAvailable: () => boolean;
    locale?: LocaleService | undefined;
    credentialEvents?: CredentialEvents | undefined;
}
type SettingsCardProps = PropsRuntime<'settings.section'> & InjectFace<SettingsFace>;
/**
 * Resolve a Host route against the page's document base.
 *
 * DSH resolves its own logical channels the same way (`new URL(path.slice(1),
 * document.baseURI)`), which is what keeps a deployment behind a path-prefixed
 * reverse proxy working. Requesting a bare `/plugins/...` would escape that
 * prefix and reach the proxy root instead of this Host.
 */
export declare function routeUrl(path: string): string;
/** Required browser services. */
export declare const inject: string[];
/** Mount the image and video settings sections. */
export declare function apply(ctx: Context): void;
/** Edit each provider independently, pick an explicit default, and verify keys inline. */
export declare function ImageGenerationSettingsCard(props: SettingsCardProps): import("react").JSX.Element;
export {};
