/** Agent-facing video generation tools. */
import type { Context } from '@deepseek-ai/cordis'
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Config } from './config.js'
import { resolveCredentialValue } from './credentials.js'
import { generateEcloudSeedanceVideo } from './ecloud-seedance-video.js'
import { generateEcloudTokenPlanVideo } from './ecloud-token-plan-video.js'
import { resolveReferenceImages } from './reference-image.js'
import {
  DEFAULT_VIDEO_AUTO_RULE,
  VIDEO_ASPECT_RATIOS,
  VIDEO_AUTO_RULES,
  VIDEO_IMAGE_MODES,
  VIDEO_MODELS,
  VIDEO_RESOLUTIONS,
  type VideoImageMode,
  type VideoMode,
} from './video-shared.js'
import {
  isVideoAspectRatio,
  isVideoResolution,
  parseVideoDuration,
  resolveVideoProvider,
  type ResolvedVideoProfile,
} from './video-config.js'
import type { AsyncVideoResult } from './video-task.js'
import { assertVideoWorkspace, saveVideoStreamToWorkspace } from './video-workspace.js'

/** Result value shared by both video tools. */
interface GeneratedVideoValue {
  taskId: string
  provider: string
  model: string
  mode: VideoMode
  output: string
  savedTo: string
  mediaType: 'video/mp4'
  bytes: number
}

const MODE_LABELS: Record<VideoMode, string> = {
  text: 'text-to-video',
  first_frame: 'first-frame image-to-video',
  first_last: 'first/last-frame image-to-video',
  reference: 'reference-image video',
}

/**
 * Register both video tools with the live config reader supplied by the
 * bundle. `options.pollIntervalMs` is an internal test seam; production uses
 * the provider's polling cadence.
 */
export function registerVideoTools(
  ctx: Context,
  currentConfig: () => Config,
  options?: { pollIntervalMs?: number },
): void {
  const pollIntervalMs = options?.pollIntervalMs
  ctx.tools.register(defineTool({
    name: 'generate_video',
    description: 'Generate a video from text with Mobile Cloud Token Plan. The optional model argument selects video-auto (automatic router) or a concrete Seedance model available in the plan; without it the configured default is used. When model is video-auto, the optional route_rule selects balance (default) or quality; concrete Seedance models do not accept route_rule. Use this for text-to-video; use image_to_video instead when an existing image should be the first frame, the first and last frames, or a reference. Give a complete visual prompt describing subject, shot, camera movement, action, lighting, and style. The finished MP4 is saved to the session workspace and cannot be attached inline; tell the user its saved path and use the present tool on that file when available.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Complete description of the video to generate, including shot and motion.' },
      model: { type: 'string', enum: [...VIDEO_MODELS], description: 'Optional model for this call only: video-auto (automatic router), doubao-seedance-2.0, or doubao-seedance-2.5. Omit to use the configured default.' },
      route_rule: { type: 'string', enum: [...VIDEO_AUTO_RULES], description: 'Optional video-auto routing rule: balance (default) or quality. Only allowed when the effective model is video-auto; Seedance model-specific routes do not use it.' },
      aspect_ratio: { type: 'string', enum: [...VIDEO_ASPECT_RATIOS], description: 'Optional output aspect ratio for text-to-video; omit to use the configured default.' },
      resolution: { type: 'string', enum: [...VIDEO_RESOLUTIONS], description: 'Optional output resolution; omit to use the configured default. Some values are model-dependent.' },
      duration: { type: 'integer', description: 'Optional duration in seconds: -1 for automatic. video-auto accepts 2–30; Seedance 2.0 accepts 4–15; Seedance 2.5 accepts 4–30. Omit to use the configured default.' },
      generate_audio: { type: 'boolean', description: 'Optional whether to generate audio; omit to use the configured default.' },
      watermark: { type: 'boolean', description: 'Optional whether to add the provider watermark; omit to use the configured default.' },
    },
    output: videoOutput(),
    async execute(args, exec): Promise<GeneratedVideoValue> {
      const profile = resolveVideoProvider(currentConfig(), args.model, args.route_rule)
      const prompt = requirePrompt(args.prompt)
      const ratio = resolveAspectRatio(args.aspect_ratio, profile.aspectRatio)
      const resolution = resolveResolution(args.resolution, profile)
      const durationSeconds = resolveDuration(args.duration, profile)
      const generateAudio = args.generate_audio ?? profile.generateAudio
      const watermark = args.watermark ?? profile.watermark
      const workspaceRoot = requireWorkspaceRoot(exec)
      await assertVideoWorkspace(workspaceRoot, profile.workspaceFolder)
      const apiKey = await requireVideoKey(ctx, profile, 'generate_video')
      const result = await runVideo({
        profile,
        apiKey,
        mode: 'text',
        prompt,
        images: [],
        ratio,
        resolution,
        durationSeconds,
        generateAudio,
        watermark,
        workspaceRoot,
        signal: exec.signal,
        ...(pollIntervalMs === undefined ? {} : { pollIntervalMs }),
      })
      return {
        taskId: result.taskId,
        provider: profile.provider,
        model: profile.model,
        mode: 'text',
        output: outputSummary(ratio, resolution, durationSeconds, generateAudio, watermark),
        savedTo: result.savedTo,
        mediaType: result.mediaType,
        bytes: result.bytes,
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'image_to_video',
    description: 'Generate a video from one or more images with Mobile Cloud Token Plan. The optional model argument selects video-auto (automatic router) or a concrete Seedance model available in the plan; without it the configured default is used. When model is video-auto, the optional route_rule selects balance (default) or quality; concrete Seedance models do not accept route_rule. Choose exactly one mode: first_frame (exactly 1 image), first_last (exactly 2 images, first then last), or reference (up to 10 images for video-auto, 9 for Seedance 2.0, or 30 for Seedance 2.5). Images attached inline to the latest human message are already readable DSH attachments even when no workspace file exists. In that case call image_to_video immediately with prompt, mode, and no selector; NEVER call read_image, glob, or shell to locate them, and NEVER invent @ paths. All inline images are used in upload order. For specific older conversation images use source_attachment_id or source_attachment_ids; both canonical sha256: IDs and full bare SHA-256 digests are accepted. For files the user explicitly names in the workspace use source_path or source_paths. Provide at most one selector field. Without a selector, images from the latest human message take priority; only when that message has no images does it fall back to the newest conversation image. The output framing follows the source images. The finished MP4 is saved to the session workspace and cannot be attached inline; tell the user its saved path and use the present tool on that file when available.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Describe the motion and what should happen while preserving the source images.' },
      mode: { type: 'string', enum: [...VIDEO_IMAGE_MODES], required: true, description: 'first_frame uses exactly one image; first_last uses two images in first,last order; reference uses all selected images as references.' },
      model: { type: 'string', enum: [...VIDEO_MODELS], description: 'Optional model for this call only: video-auto (automatic router), doubao-seedance-2.0, or doubao-seedance-2.5. Omit to use the configured default.' },
      route_rule: { type: 'string', enum: [...VIDEO_AUTO_RULES], description: 'Optional video-auto routing rule: balance (default) or quality. Only allowed when the effective model is video-auto; Seedance model-specific routes do not use it.' },
      source_attachment_id: { type: 'string', description: 'Optional attachment id of a specific image already present in the current conversation.' },
      source_attachment_ids: { type: 'array', items: { type: 'string' }, description: 'Optional ordered attachment ids of images already present in the current conversation.' },
      source_path: { type: 'string', description: 'Optional absolute or workspace-relative path of a specific image file inside the active session workspace.' },
      source_paths: { type: 'array', items: { type: 'string' }, description: 'Optional ordered absolute or workspace-relative paths of image files inside the active session workspace.' },
      resolution: { type: 'string', enum: [...VIDEO_RESOLUTIONS], description: 'Optional output resolution; omit to use the configured default. Some values are model-dependent.' },
      duration: { type: 'integer', description: 'Optional duration in seconds: -1 for automatic. video-auto accepts 2–30; Seedance 2.0 accepts 4–15; Seedance 2.5 accepts 4–30. Omit to use the configured default.' },
      generate_audio: { type: 'boolean', description: 'Optional whether to generate audio; omit to use the configured default.' },
      watermark: { type: 'boolean', description: 'Optional whether to add the provider watermark; omit to use the configured default.' },
    },
    output: videoOutput(),
    async execute(args, exec): Promise<GeneratedVideoValue> {
      const profile = resolveVideoProvider(currentConfig(), args.model, args.route_rule)
      const prompt = requirePrompt(args.prompt)
      const mode = requireImageMode(args.mode)
      const resolution = resolveResolution(args.resolution, profile)
      const durationSeconds = resolveDuration(args.duration, profile)
      const generateAudio = args.generate_audio ?? profile.generateAudio
      const watermark = args.watermark ?? profile.watermark
      const workspaceRoot = requireWorkspaceRoot(exec)
      await assertVideoWorkspace(workspaceRoot, profile.workspaceFolder)
      const apiKey = await requireVideoKey(ctx, profile, 'image_to_video')

      const images = await resolveReferenceImages({
        ...(exec.agent === undefined ? {} : { agent: exec.agent }),
        attachments: ctx.attachments,
        ...(typeof args.source_attachment_id === 'string' ? { sourceAttachmentId: args.source_attachment_id } : {}),
        ...(Array.isArray(args.source_attachment_ids) ? { sourceAttachmentIds: args.source_attachment_ids } : {}),
        ...(typeof args.source_path === 'string' ? { sourcePath: args.source_path } : {}),
        ...(Array.isArray(args.source_paths) ? { sourcePaths: args.source_paths } : {}),
        maxBytes: ctx.attachments.imageLimits.maxImageBytes,
        signal: exec.signal,
        operation: 'image_to_video',
      })
      validateImageCount(mode, images.length, profile)

      const result = await runVideo({
        profile,
        apiKey,
        mode,
        prompt,
        images: images.map(image => ({ data: image.data, mediaType: image.mediaType })),
        ratio: 'adaptive',
        resolution,
        durationSeconds,
        generateAudio,
        watermark,
        workspaceRoot,
        signal: exec.signal,
        ...(pollIntervalMs === undefined ? {} : { pollIntervalMs }),
      })
      return {
        taskId: result.taskId,
        provider: profile.provider,
        model: profile.model,
        mode,
        output: outputSummary('adaptive', resolution, durationSeconds, generateAudio, watermark),
        savedTo: result.savedTo,
        mediaType: result.mediaType,
        bytes: result.bytes,
      }
    },
  }))
}

async function runVideo(input: {
  profile: ResolvedVideoProfile
  apiKey: string
  mode: VideoMode
  prompt: string
  images: Array<{ data: Uint8Array; mediaType: ImageMediaType }>
  ratio: string
  resolution: string
  durationSeconds: number
  generateAudio: boolean
  watermark: boolean
  workspaceRoot: string
  signal: AbortSignal
  pollIntervalMs?: number
}): Promise<AsyncVideoResult> {
  const save = async ({ taskId, chunks }: { taskId: string; chunks: AsyncIterable<Uint8Array> }) => saveVideoStreamToWorkspace({
    workspaceRoot: input.workspaceRoot,
    folder: input.profile.workspaceFolder,
    taskId,
    chunks,
    signal: input.signal,
  })
  const common = {
    apiKey: input.apiKey,
    baseURL: input.profile.baseURL,
    mode: input.mode,
    prompt: input.prompt,
    images: input.images,
    ratio: input.ratio,
    resolution: input.resolution,
    durationSeconds: input.durationSeconds,
    generateAudio: input.generateAudio,
    watermark: input.watermark,
    timeoutMs: input.profile.timeoutMs,
    signal: input.signal,
    ...(input.pollIntervalMs === undefined ? {} : { pollIntervalMs: input.pollIntervalMs }),
    save,
  }
  if (input.profile.apiKind === 'video-auto') {
    return generateEcloudTokenPlanVideo({
      ...common,
      routeRule: input.profile.routeRule ?? DEFAULT_VIDEO_AUTO_RULE,
    })
  }
  return generateEcloudSeedanceVideo({ ...common, model: input.profile.model })
}

function requirePrompt(value: string): string {
  const prompt = value.trim()
  if (prompt.length === 0) throw new Error('Video generation requires a non-empty prompt.')
  return prompt
}

function resolveAspectRatio(value: string | undefined, fallback: string): string {
  const ratio = value ?? fallback
  if (!isVideoAspectRatio(ratio)) {
    throw new Error(`Unsupported aspect_ratio ${JSON.stringify(ratio)}. Use one of ${VIDEO_ASPECT_RATIOS.join(', ')}.`)
  }
  return ratio
}

function resolveResolution(value: string | undefined, profile: ResolvedVideoProfile): string {
  const resolution = value ?? profile.resolution
  if (!isVideoResolution(resolution)) {
    throw new Error(`Unsupported resolution ${JSON.stringify(resolution)}. Use one of ${VIDEO_RESOLUTIONS.join(', ')}.`)
  }
  return resolution
}

function resolveDuration(value: number | undefined, profile: ResolvedVideoProfile): number {
  return parseVideoDuration(value ?? profile.durationSeconds, 'Video duration', profile.minDurationSeconds, profile.maxDurationSeconds)
}

function requireImageMode(value: string): VideoImageMode {
  if (!(VIDEO_IMAGE_MODES as readonly string[]).includes(value)) {
    throw new Error(`Unsupported image_to_video mode ${JSON.stringify(value)}. Use one of ${VIDEO_IMAGE_MODES.join(', ')}.`)
  }
  return value as VideoImageMode
}

function validateImageCount(mode: VideoImageMode, count: number, profile: ResolvedVideoProfile): void {
  if (mode === 'first_frame' && count !== 1) {
    throw new Error(`image_to_video mode first_frame requires exactly one source image; this call resolved ${String(count)}. Select the image that should be the first frame.`)
  }
  if (mode === 'first_last' && count !== 2) {
    throw new Error(`image_to_video mode first_last requires exactly two source images (first, then last); this call resolved ${String(count)}.`)
  }
  const limit = profile.maxReferenceImages
  if (mode === 'reference' && (count < 1 || count > limit)) {
    throw new Error(`image_to_video mode reference requires 1 to ${String(limit)} source images for model ${profile.model}; this call resolved ${String(count)}.`)
  }
}

function requireWorkspaceRoot(exec: { agent?: { session: { header: { cwd?: string } } } }): string {
  const root = exec.agent?.session.header.cwd
  if (root === undefined || root.trim().length === 0) {
    throw new Error('Video generation requires an active DSH session workspace so the MP4 can be saved; open a workspace session and retry.')
  }
  return root
}

async function requireVideoKey(ctx: Context, profile: ResolvedVideoProfile, tool: string): Promise<string> {
  const value = await resolveCredentialValue(ctx, profile.apiKeyRef)
  if (value !== undefined) return value
  throw new Error(`${tool} requires the ${profile.displayName} API key (${profile.apiKeyRef}); configure it in Settings > Video generation.`)
}

function outputSummary(ratio: string, resolution: string, durationSeconds: number, generateAudio: boolean, watermark: boolean): string {
  const duration = durationSeconds === -1 ? 'auto duration' : `${String(durationSeconds)}s`
  return `${ratio}, ${resolution}, ${duration}, ${generateAudio ? 'audio' : 'silent'}, ${watermark ? 'watermark' : 'no watermark'}`
}

function videoOutput() {
  return {
    schema: {
      type: 'object', additionalProperties: false, properties: {
        taskId: { type: 'string', required: true },
        provider: { type: 'string', required: true },
        model: { type: 'string', required: true },
        mode: { type: 'string', required: true },
        output: { type: 'string', required: true },
        savedTo: { type: 'string', required: true },
        mediaType: { type: 'string', required: true },
        bytes: { type: 'integer', required: true },
      },
    },
    render: (_args: unknown, value: GeneratedVideoValue) => [{
      type: 'text' as const,
      text: `Generated one ${MODE_LABELS[value.mode]} video with ${value.provider}/${value.model} (${value.output}). Task ID: ${value.taskId}. It was saved to the workspace as ${value.savedTo}. The MP4 is not embedded in this conversation: tell the user its saved path, and if the present tool is available, call present with that file. Do not call read or other file tools to inspect the video.`,
    }],
  } as const
}
