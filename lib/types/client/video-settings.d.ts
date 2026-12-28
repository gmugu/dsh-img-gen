import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { LocaleService } from './locale.js';
interface VideoSettings {
    videoModel?: string;
    videoAutoRule?: string;
    videoAspectRatio?: string;
    videoResolution?: string;
    videoDurationSeconds?: number;
    videoGenerateAudio?: boolean;
    videoWatermark?: boolean;
    videoTimeoutMs?: number;
    videoWorkspaceFolder?: string;
}
interface Snapshot {
    value: VideoSettings | undefined;
    writable: boolean;
}
interface SettingsScope {
    getSnapshot(): Snapshot;
    subscribe(listener: () => void): () => void;
    set(field: string, value: unknown): Promise<void>;
    setMany?(entries: ReadonlyArray<readonly [string, unknown]>): Promise<void>;
}
interface CredentialInfo {
    configured?: boolean;
    source?: string;
    writable?: boolean;
}
interface CredentialsRemote {
    describe(refs: string[]): Promise<{
        ok: boolean;
        value?: Readonly<Record<string, CredentialInfo>>;
    }>;
    set(ref: string, value: string): Promise<{
        ok: boolean;
        error?: {
            message?: string;
        };
    }>;
    unset?: (ref: string) => Promise<{
        ok: boolean;
        error?: {
            message?: string;
        };
    }>;
}
interface SettingsFace {
    scope: SettingsScope;
    credentials: CredentialsRemote;
    credentialsAvailable: () => boolean;
    locale?: LocaleService | undefined;
    credentialEvents?: {
        listen(callback: () => void): () => void;
    } | undefined;
}
type SettingsCardProps = PropsRuntime<'settings.section'> & InjectFace<SettingsFace>;
declare const VIDEO_SETTINGS_SECTION_ID = "video-generation";
/** Render settings for the Mobile Cloud Token Plan video-auto provider. */
export declare function VideoGenerationSettingsCard(props: SettingsCardProps): import("react").JSX.Element;
export { VIDEO_SETTINGS_SECTION_ID };
