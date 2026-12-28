/** Settings card for Mobile Cloud Token Plan video generation. */
import { useEffect, useState } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  DEFAULT_VIDEO_ASPECT_RATIO,
  DEFAULT_VIDEO_AUTO_RULE,
  DEFAULT_VIDEO_DURATION_SECONDS,
  DEFAULT_VIDEO_GENERATE_AUDIO,
  DEFAULT_VIDEO_MODEL,
  DEFAULT_VIDEO_RESOLUTION,
  DEFAULT_VIDEO_TIMEOUT_MS,
  DEFAULT_VIDEO_WATERMARK,
  DEFAULT_VIDEO_WORKSPACE_FOLDER,
  ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV,
  VIDEO_ASPECT_RATIOS,
  VIDEO_AUTO_RULES,
  VIDEO_MODELS,
  VIDEO_MODEL_SPECS,
  VIDEO_RESOLUTIONS,
  isVideoAutoRule,
  isVideoModel,
  type VideoAspectRatio,
  type VideoAutoRule,
  type VideoModel,
  type VideoResolution,
} from '../video-shared.js'
import type { LocaleService } from './locale.js'

interface VideoSettings {
  videoModel?: string
  videoAutoRule?: string
  videoAspectRatio?: string
  videoResolution?: string
  videoDurationSeconds?: number
  videoGenerateAudio?: boolean
  videoWatermark?: boolean
  videoTimeoutMs?: number
  videoWorkspaceFolder?: string
}

interface Snapshot {
  value: VideoSettings | undefined
  writable: boolean
}

interface SettingsScope {
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<void>
  setMany?(entries: ReadonlyArray<readonly [string, unknown]>): Promise<void>
}

interface CredentialInfo {
  configured?: boolean
  source?: string
  writable?: boolean
}

interface CredentialsRemote {
  describe(refs: string[]): Promise<{ ok: boolean; value?: Readonly<Record<string, CredentialInfo>> }>
  set(ref: string, value: string): Promise<{ ok: boolean; error?: { message?: string } }>
  unset?: (ref: string) => Promise<{ ok: boolean; error?: { message?: string } }>
}

interface SettingsFace {
  scope: SettingsScope
  credentials: CredentialsRemote
  credentialsAvailable: () => boolean
  locale?: LocaleService | undefined
  credentialEvents?: { listen(callback: () => void): () => void } | undefined
}

type SettingsCardProps = PropsRuntime<'settings.section'> & InjectFace<SettingsFace>
type Lang = 'zh' | 'en'
type KeyStatus = 'checking' | 'configured' | 'missing' | 'unknown' | 'unavailable'

const VIDEO_SETTINGS_SECTION_ID = 'video-generation'

const DICT = {
  zh: {
    title: '视频生成',
    description: '接入移动云 Token Plan 视频接口，可选 video-auto 自动路由或 Seedance 2.0 / 2.5 具体型号。生成的视频始终保存到当前会话工作区，不会内嵌在对话中。',
    readOnly: '设置由配置文件提供，当前只读；如需修改请编辑对应的配置来源。',
    connectionTitle: '接入与凭据',
    provider: '视频服务',
    providerValue: '移动云 Token Plan',
    apiKey: '移动云 Token Plan API Key',
    apiKeyPlaceholder: '已配置；留空则保持不变',
    apiKeyHint: '使用 Token Plan 的 Key（ref：{key}），与“移动”聊天 Provider 共用；在此处修改会同时影响聊天。',
    keyUnavailable: '凭据服务不可用；Key 暂时无法读取或保存，其余设置仍可保存。',
    keyReadOnly: 'Key 由 {source} 提供且只读，请在该来源中修改。',
    keyConfigured: 'Key 已配置',
    keyMissing: 'Key 未配置',
    keyUnknown: 'Key 状态未知',
    keyChecking: '正在检查 Key…',
    keyCleared: '已清除 API Key',
    saveKeyFailed: '保存 API Key 失败',
    clearKeyFailed: '清除 API Key 失败',
    clearKeyUnsupported: '当前宿主不支持清除凭据',
    model: '视频模型',
    modelAuto: 'video-auto（自动路由）',
    modelHint: 'video-auto 使用自动路由（2–30 秒、参考图最多 10 张）；doubao-seedance-2.0 为 4–15 秒、参考图最多 9 张；doubao-seedance-2.5 为 4–30 秒、参考图最多 30 张。工具调用时可按次覆盖模型。',
    routeRule: 'video-auto 路由策略',
    routeBalance: '均衡（默认）',
    routeQuality: '效果优先',
    defaultsTitle: '默认输出',
    aspectRatio: '文生视频默认画幅',
    aspectRatioHint: '图生视频固定跟随源图片画幅（adaptive）；此默认值只用于文生视频。',
    resolution: '默认分辨率',
    resolutionHint: '部分分辨率仅新模型支持，不支持的组合会由服务端报错。',
    duration: '默认时长（秒）',
    durationHint: '填 -1 由模型自动决定；当前模型支持 {min}–{max} 秒。',
    generateAudio: '生成音频',
    watermark: '添加水印',
    timeout: '任务等待超时（秒）',
    timeoutHint: '生成较慢时可调高；超时后视频任务可能仍在移动云侧继续执行。',
    workspaceTitle: '视频保存',
    folder: '工作区子目录',
    folderHint: '留空表示会话工作区根目录。视频文件始终保存，不受图片保存开关影响。',
    save: '保存视频设置',
    saving: '保存中…',
    saved: '视频设置已保存',
    clearKey: '清除 API Key',
    invalidDuration: '默认时长必须是 -1，或 {min}–{max} 之间的整数。',
    invalidTimeout: '等待超时必须是 60–3600 之间的整数秒。',
  },
  en: {
    title: 'Video generation',
    description: 'Connect Mobile Cloud Token Plan video APIs: video-auto for automatic routing, or a concrete Seedance 2.0 / 2.5 model. Generated videos are always saved into the session workspace and are not embedded in the chat.',
    readOnly: 'Settings are supplied by the profile and are read-only here; edit the configuration source instead.',
    connectionTitle: 'Connection and credentials',
    provider: 'Video service',
    providerValue: 'Mobile Cloud Token Plan',
    apiKey: 'Mobile Cloud Token Plan API key',
    apiKeyPlaceholder: 'Configured; leave blank to keep it',
    apiKeyHint: 'Uses the Token Plan key (ref: {key}), shared with the Mobile chat provider; changing it here also changes chat.',
    keyUnavailable: 'Credentials are unavailable; the key cannot be read or saved, but the other settings can still be saved.',
    keyReadOnly: 'The key is supplied read-only by {source}; update it there.',
    keyConfigured: 'Key configured',
    keyMissing: 'Key missing',
    keyUnknown: 'Key status unknown',
    keyChecking: 'Checking key…',
    keyCleared: 'API key cleared',
    saveKeyFailed: 'Failed to save the API key',
    clearKeyFailed: 'Failed to clear the API key',
    clearKeyUnsupported: 'This host cannot clear credentials',
    model: 'Video model',
    modelAuto: 'video-auto (auto router)',
    modelHint: 'video-auto uses automatic routing (2–30 seconds, up to 10 reference images); doubao-seedance-2.0 is 4–15 seconds with up to 9 images; doubao-seedance-2.5 is 4–30 seconds with up to 30 images. A tool call can override the model once.',
    routeRule: 'video-auto routing rule',
    routeBalance: 'Balance (default)',
    routeQuality: 'Quality',
    defaultsTitle: 'Output defaults',
    aspectRatio: 'Default text-to-video ratio',
    aspectRatioHint: 'Image-to-video always follows the source framing (adaptive); this default applies only to text-to-video.',
    resolution: 'Default resolution',
    resolutionHint: 'Some resolutions need a newer model; the provider reports unsupported combinations.',
    duration: 'Default duration (seconds)',
    durationHint: 'Use -1 to let the model choose. The selected model supports {min}–{max} seconds.',
    generateAudio: 'Generate audio',
    watermark: 'Add watermark',
    timeout: 'Task wait timeout (seconds)',
    timeoutHint: 'Raise it for slow generations. After a timeout the remote task may still be running at Mobile Cloud.',
    workspaceTitle: 'Video storage',
    folder: 'Workspace subfolder',
    folderHint: 'Empty means the session workspace root. Videos are always saved, independently of the image save toggle.',
    save: 'Save video settings',
    saving: 'Saving…',
    saved: 'Video settings saved',
    clearKey: 'Clear API key',
    invalidDuration: 'The default duration must be -1 or an integer from {min} to {max}.',
    invalidTimeout: 'The timeout must be an integer number of seconds from 60 to 3600.',
  },
} as const

type DictKey = keyof typeof DICT.zh

interface VideoForm {
  videoModel: VideoModel
  videoAutoRule: VideoAutoRule
  aspectRatio: VideoAspectRatio
  resolution: VideoResolution
  duration: string
  generateAudio: boolean
  watermark: boolean
  timeoutSeconds: string
  folder: string
}

function formFrom(value: VideoSettings | undefined): VideoForm {
  return {
    videoModel: modelOf(value?.videoModel),
    videoAutoRule: autoRuleOf(value?.videoAutoRule),
    aspectRatio: aspectRatioOf(value?.videoAspectRatio),
    resolution: resolutionOf(value?.videoResolution),
    duration: String(value?.videoDurationSeconds ?? DEFAULT_VIDEO_DURATION_SECONDS),
    generateAudio: value?.videoGenerateAudio ?? DEFAULT_VIDEO_GENERATE_AUDIO,
    watermark: value?.videoWatermark ?? DEFAULT_VIDEO_WATERMARK,
    timeoutSeconds: String(Math.round((value?.videoTimeoutMs ?? DEFAULT_VIDEO_TIMEOUT_MS) / 1000)),
    folder: value?.videoWorkspaceFolder ?? DEFAULT_VIDEO_WORKSPACE_FOLDER,
  }
}

function modelOf(value: string | undefined): VideoModel {
  return isVideoModel(value) ? value : DEFAULT_VIDEO_MODEL
}

function autoRuleOf(value: string | undefined): VideoAutoRule {
  return isVideoAutoRule(value) ? value : DEFAULT_VIDEO_AUTO_RULE
}

function aspectRatioOf(value: string | undefined): VideoAspectRatio {
  return (VIDEO_ASPECT_RATIOS as readonly string[]).includes(value ?? '')
    ? value as VideoAspectRatio
    : DEFAULT_VIDEO_ASPECT_RATIO
}

function resolutionOf(value: string | undefined): VideoResolution {
  return (VIDEO_RESOLUTIONS as readonly string[]).includes(value ?? '')
    ? value as VideoResolution
    : DEFAULT_VIDEO_RESOLUTION
}

function useLanguage(locale: LocaleService | undefined): Lang {
  const [lang, setLang] = useState<Lang>(() => locale?.getSnapshot?.()?.active?.startsWith('en') ? 'en' : 'zh')
  useEffect(() => locale?.subscribe?.(() => {
    setLang(locale.getSnapshot?.()?.active?.startsWith('en') ? 'en' : 'zh')
  }), [locale])
  return lang
}

/** Render settings for the Mobile Cloud Token Plan video-auto provider. */
export function VideoGenerationSettingsCard(props: SettingsCardProps) {
  const [snapshot, setSnapshot] = useState<Snapshot>(() => props.scope.getSnapshot())
  const [form, setForm] = useState<VideoForm>(() => formFrom(props.scope.getSnapshot().value))
  const [keyInput, setKeyInput] = useState('')
  const [keyStatus, setKeyStatus] = useState<KeyStatus>('checking')
  const [keyInfo, setKeyInfo] = useState<CredentialInfo | undefined>(undefined)
  const [keyTick, setKeyTick] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)
  const lang = useLanguage(props.locale)
  const keyRef = ECLOUD_TOKEN_PLAN_VIDEO_API_KEY_ENV
  const modelSpec = VIDEO_MODEL_SPECS[form.videoModel]
  const t = (key: DictKey, params?: Record<string, string>): string => {
    let text: string = lang === 'en' ? DICT.en[key] : DICT.zh[key]
    for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, value)
    return text
  }

  useEffect(() => {
    setSnapshot(props.scope.getSnapshot())
    return props.scope.subscribe(() => { setSnapshot(props.scope.getSnapshot()) })
  }, [props.scope])

  useEffect(() => {
    setForm(formFrom(snapshot.value))
  }, [snapshot])

  useEffect(() => props.credentialEvents?.listen(() => {
    setKeyTick(tick => tick + 1)
  }), [props.credentialEvents])

  useEffect(() => {
    let active = true
    if (!props.credentialsAvailable()) {
      setKeyStatus('unavailable')
      setKeyInfo(undefined)
      return () => { active = false }
    }
    setKeyStatus('checking')
    void props.credentials.describe([keyRef]).then(response => {
      if (!active) return
      const info = response.ok ? response.value?.[keyRef] : undefined
      setKeyInfo(info)
      setKeyStatus(response.ok ? (info?.configured === true ? 'configured' : 'missing') : 'unknown')
    }).catch(() => {
      if (active) setKeyStatus('unknown')
    })
    return () => { active = false }
  }, [keyTick, props.credentials, keyRef])

  const updateForm = (patch: Partial<VideoForm>): void => {
    setForm(current => ({ ...current, ...patch }))
  }

  const save = async (): Promise<void> => {
    setMessage('')
    setMessageIsError(false)
    if (!snapshot.writable) return
    try {
      const duration = Number(form.duration)
      if (!Number.isInteger(duration) || !(duration === -1 || (duration >= modelSpec.minDurationSeconds && duration <= modelSpec.maxDurationSeconds))) {
        throw new Error(t('invalidDuration', { min: String(modelSpec.minDurationSeconds), max: String(modelSpec.maxDurationSeconds) }))
      }
      const timeoutSeconds = Number(form.timeoutSeconds)
      if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 60 || timeoutSeconds > 3600) throw new Error(t('invalidTimeout'))

      setSaving(true)
      const writes: Array<[string, unknown]> = [
        ['videoModel', form.videoModel],
        ['videoAutoRule', form.videoAutoRule],
        ['videoAspectRatio', form.aspectRatio],
        ['videoResolution', form.resolution],
        ['videoDurationSeconds', duration],
        ['videoGenerateAudio', form.generateAudio],
        ['videoWatermark', form.watermark],
        ['videoTimeoutMs', timeoutSeconds * 1000],
        ['videoWorkspaceFolder', form.folder.trim()],
      ]
      if (typeof props.scope.setMany === 'function') {
        await props.scope.setMany(writes)
      } else {
        for (const [field, value] of writes) await props.scope.set(field, value)
      }
      if (keyInput.trim().length > 0) {
        if (!props.credentialsAvailable()) throw new Error(t('keyUnavailable'))
        const response = await props.credentials.set(keyRef, keyInput.trim())
        if (!response.ok) throw new Error(response.error?.message ?? t('saveKeyFailed'))
        setKeyInput('')
        setKeyInfo({ configured: true })
        setKeyStatus('configured')
      }
      setMessage(t('saved'))
      setMessageIsError(false)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setMessageIsError(true)
    } finally {
      setSaving(false)
    }
  }

  const clearKey = async (): Promise<void> => {
    if (typeof props.credentials.unset !== 'function') {
      setMessage(t('clearKeyUnsupported'))
      setMessageIsError(true)
      return
    }
    setSaving(true)
    setMessage('')
    setMessageIsError(false)
    try {
      const response = await props.credentials.unset(keyRef)
      if (!response.ok) throw new Error(response.error?.message ?? t('clearKeyFailed'))
      setKeyInfo({ configured: false })
      setKeyStatus('missing')
      setKeyInput('')
      setMessage(t('keyCleared'))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setMessageIsError(true)
    } finally {
      setSaving(false)
    }
  }

  const keyReadOnly = keyInfo?.writable === false
  const keyUnavailable = keyStatus === 'unavailable'
  const keyStatusText = keyStatus === 'configured'
    ? t('keyConfigured')
    : keyStatus === 'missing'
      ? t('keyMissing')
      : keyStatus === 'unknown'
        ? t('keyUnknown')
        : keyUnavailable
          ? t('keyUnavailable')
          : t('keyChecking')
  const disabled = !snapshot.writable
  const keyDisabled = disabled || keyReadOnly || keyUnavailable || saving

  return (
    <div className="dsh-ig-card">
      <div className="dsh-ig-head">
        <span className="dsh-ig-head-text">
          <span className="dsh-ig-title">{t('title')}</span>
          <span className="dsh-ig-desc">{t('description')}</span>
        </span>
      </div>
      <div className="dsh-ig-body">
        {!snapshot.writable ? <p className="dsh-ig-status dsh-ig-status-readonly" role="note">{t('readOnly')}</p> : null}
        <form onSubmit={(event) => { event.preventDefault(); void save() }}>
          <div className="dsh-ig-section">
            <span className="dsh-ig-section-title">{t('connectionTitle')}</span>
            <div className="dsh-ig-field">
              <span className="dsh-ig-label">{t('provider')}</span>
              <span className="dsh-ig-hint">{t('providerValue')}</span>
            </div>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('apiKey')}</span>
              <input
                className="dsh-ig-input"
                type="password"
                autoComplete="off"
                value={keyInput}
                onChange={event => { setKeyInput(event.target.value) }}
                placeholder={keyStatus === 'configured' ? t('apiKeyPlaceholder') : ''}
                disabled={keyDisabled}
              />
              <span className="dsh-ig-hint">
                {keyUnavailable ? t('keyUnavailable') : `${keyStatusText}. ${keyReadOnly
                  ? t('keyReadOnly', { source: keyInfo?.source ?? '' })
                  : t('apiKeyHint', { key: keyRef })}`}
              </span>
            </label>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('model')}</span>
              <select
                className="dsh-ig-input"
                value={form.videoModel}
                onChange={event => { updateForm({ videoModel: modelOf(event.target.value) }) }}
                disabled={disabled}
              >
                {VIDEO_MODELS.map(model => (
                  <option key={model} value={model}>{model === 'video-auto' ? t('modelAuto') : model}</option>
                ))}
              </select>
              <span className="dsh-ig-hint">{t('modelHint')}</span>
            </label>
            {form.videoModel === 'video-auto' ? (
              <label className="dsh-ig-field">
                <span className="dsh-ig-label">{t('routeRule')}</span>
                <select
                  className="dsh-ig-input"
                  value={form.videoAutoRule}
                  onChange={event => { updateForm({ videoAutoRule: autoRuleOf(event.target.value) }) }}
                  disabled={disabled}
                >
                  {VIDEO_AUTO_RULES.map(rule => (
                    <option key={rule} value={rule}>{rule === 'balance' ? t('routeBalance') : t('routeQuality')}</option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <div className="dsh-ig-section">
            <span className="dsh-ig-section-title">{t('defaultsTitle')}</span>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('aspectRatio')}</span>
              <select
                className="dsh-ig-input"
                value={form.aspectRatio}
                onChange={event => { updateForm({ aspectRatio: aspectRatioOf(event.target.value) }) }}
                disabled={disabled}
              >
                {VIDEO_ASPECT_RATIOS.map(ratio => <option key={ratio} value={ratio}>{ratio}</option>)}
              </select>
              <span className="dsh-ig-hint">{t('aspectRatioHint')}</span>
            </label>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('resolution')}</span>
              <select
                className="dsh-ig-input"
                value={form.resolution}
                onChange={event => { updateForm({ resolution: resolutionOf(event.target.value) }) }}
                disabled={disabled}
              >
                {VIDEO_RESOLUTIONS.map(resolution => <option key={resolution} value={resolution}>{resolution}</option>)}
              </select>
              <span className="dsh-ig-hint">{t('resolutionHint')}</span>
            </label>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('duration')}</span>
              <input
                className="dsh-ig-input"
                type="number"
                min={-1}
                max={30}
                step={1}
                value={form.duration}
                onChange={event => { updateForm({ duration: event.target.value }) }}
                disabled={disabled}
              />
              <span className="dsh-ig-hint">{t('durationHint', { min: String(modelSpec.minDurationSeconds), max: String(modelSpec.maxDurationSeconds) })}</span>
            </label>
            <label className="dsh-ig-check-row">
              <input type="checkbox" checked={form.generateAudio} onChange={event => { updateForm({ generateAudio: event.target.checked }) }} disabled={disabled} />
              <span className="dsh-ig-label">{t('generateAudio')}</span>
            </label>
            <label className="dsh-ig-check-row">
              <input type="checkbox" checked={form.watermark} onChange={event => { updateForm({ watermark: event.target.checked }) }} disabled={disabled} />
              <span className="dsh-ig-label">{t('watermark')}</span>
            </label>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('timeout')}</span>
              <input
                className="dsh-ig-input"
                type="number"
                min={60}
                max={3600}
                step={1}
                value={form.timeoutSeconds}
                onChange={event => { updateForm({ timeoutSeconds: event.target.value }) }}
                disabled={disabled}
              />
              <span className="dsh-ig-hint">{t('timeoutHint')}</span>
            </label>
          </div>

          <div className="dsh-ig-section">
            <span className="dsh-ig-section-title">{t('workspaceTitle')}</span>
            <label className="dsh-ig-field">
              <span className="dsh-ig-label">{t('folder')}</span>
              <input
                className="dsh-ig-input"
                value={form.folder}
                onChange={event => { updateForm({ folder: event.target.value }) }}
                placeholder={DEFAULT_VIDEO_WORKSPACE_FOLDER}
                disabled={disabled}
              />
              <span className="dsh-ig-hint">{t('folderHint')}</span>
            </label>
          </div>

          <div className="dsh-ig-row-actions">
            <span className="dsh-ig-row-buttons">
              <button type="submit" className="dsh-ig-btn-secondary" disabled={disabled || saving}>
                {saving ? t('saving') : t('save')}
              </button>
              {keyStatus === 'configured' && !keyReadOnly ? (
                <button type="button" className="dsh-ig-btn-secondary dsh-ig-btn-danger" disabled={saving} onClick={() => { void clearKey() }}>
                  {t('clearKey')}
                </button>
              ) : null}
            </span>
          </div>
        </form>
        {message.length > 0 ? <p className={`dsh-ig-status${messageIsError ? ' dsh-ig-status-error' : ''}`} role="status">{message}</p> : null}
      </div>
    </div>
  )
}

export { VIDEO_SETTINGS_SECTION_ID }
