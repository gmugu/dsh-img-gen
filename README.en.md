<div align="center">

# 🎨 dsh-image-gen (trimmed fork)

### Conversation image generation/editing, video generation, and the settings cards — no canvas, no workbench

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-f5c542?style=flat-square" alt="License: Apache-2.0" /></a>
  <a href="https://github.com/shanliuling/dsh-image-gen"><img src="https://img.shields.io/badge/upstream-v0.6.10-4f6ef7?style=flat-square" alt="Upstream v0.6.10" /></a>
</p>

<p><a href="README.md">简体中文</a></p>

</div>

> **What this is**: a trimmed fork of [shanliuling/dsh-image-gen](https://github.com/shanliuling/dsh-image-gen)
> **v0.6.10** (Apache-2.0). Upstream ships both in-chat generation and a full creative workbench
> (infinite canvas, Studio, inspiration library, gallery); this fork keeps **only the former**.
>
> **Kept**: `generate_image` / `edit_image`, all image cloud providers plus local ComfyUI, the subscription
> (no-API-key) channels, DSH Credentials (BYOK), multi-reference editing, the settings configuration
> pages, and automatic saving of generated images into the session workspace. This fork also adds
> **mobile-cloud Token Plan video generation**: select `video-auto` (automatic router) or a concrete
> Seedance 2.0 / 2.5 model per settings or per call, covering text-to-video and first-frame,
> first/last-frame, and reference-image image-to-video through `generate_video` and `image_to_video`.
>
> **Removed**: the infinite canvas (and the `canvas_state` / `view_canvas` tools), Studio, the
> inspiration library, the gallery view, the in-chat image cards/version switcher, and the composer
> provider pill.
>
> For the canvas / Studio / inspiration / multi-model-compare documentation and screenshots, see the
> [upstream README](https://github.com/shanliuling/dsh-image-gen#readme).
>
> **Minimum version**: since 0.6.11-local.3 this fork requires **DSH ≥ 0.2.2-rc.1** (the 0.2.2 API
> generation and Node `^24.22.3 || >=26.13.1`). The range is declared as `engines.dsh`, so the plugin manager reports
> an incompatibility instead of degrading silently. On older DSH hosts the client plugin does not
> load and reference-image lookup is incomplete.

## Install

Build artifacts (`lib/index.js`, `lib/client.js`, the `.d.ts` types) are committed, so installing
needs **no build step**:

```sh
dsh plugin --profile <your profile> add github:gmugu/dsh-img-gen
```

Then **fully quit and restart DSH** (not a page refresh). The configuration pages appear at
**Settings → Image generation** and **Settings → Video generation**. As DSH documents it, the same
cards also appear on the Plugins page under the `dsh-image-gen` bundle.

> DSH 0.2.3-alpha.2 removed the Settings → Built-in plugins section, its
> `@deepseek-ai/dsh-client-ui-settings-plugins` package, and the `settings.plugins.tab` seat. Since
> 0.6.11-local.3 this fork registers `settings.section`, so the old
> "Settings → Plugins → Plugin configuration → Image generation" entry no longer exists.

## Configure

| Item | Notes |
| :-- | :-- |
| Provider | Pick it on the provider row; some providers need a Base URL / model name |
| API key | Entered per provider row and stored in DSH Credentials. The **Qwen Token Plan row resolves `QWEN_TOKEN_PLAN_CN_API_KEY`** (the same credential the `llm-pi-ai` chat route uses). A reference already supplied by an environment variable makes that row **read-only**; change it at that source |
| Test connection / Fetch models | Probes the endpoint with the stored key and lists usable models; pulled models become a dropdown |
| Output size | Generation always sends an explicit `1024*1024` on both Alibaba rows. Editing resolves one value in the order `size` > `aspect_ratio` > reference image size: a known reference image inside `512*512 … 2048*2048` keeps its own `W*H` (and its original resolution); when none applies, no `size` is sent at all and the service keeps the reference aspect ratio at roughly 1024×1024 pixels |
| Aspect ratio | `aspect_ratio` (e.g. `16:9`) is forwarded as-is on the Google row and translated into the service's documented resolution on both Alibaba rows (`16:9 → 1280*720`, `9:16 → 720*1280`, `4:3 → 1280*960`, `3:4 → 960*1280`, `3:2 → 1152*768`, `2:3 → 768*1152`, `1:1 → 1024*1024`) — that native route only accepts `WIDTH*HEIGHT`, so it cannot carry a ratio. Other providers ignore `aspect_ratio`; pass `size` instead |
| Size check | Whenever a concrete `WIDTH*HEIGHT` was requested, the returned image is checked against the pixel size the attachment store recorded. Beyond the slack the service needs for rounding to a multiple of 16, the result text carries a `WARNING` instead of silently handing back a differently-shaped image |
| Save to workspace | With `saveToWorkspace` on, generated images are written to `dsh-image-gen/` in the session workspace |
| Per-call override | `provider` / `model` tool arguments switch upstream for one call without touching the default |

## Provider support

| Provider | Generate | Edit | Notes |
| :-- | :--: | :--: | :-- |
| Google Gemini | ✅ | ✅ | `aspect_ratio` / `image_size` |
| OpenAI | ✅ | ✅ | `gpt-image` family |
| OpenAI-compatible relay | ✅ | ✅ | Needs a Base URL; multipart or `jsonImageUrlArray` edit bodies |
| Volcengine Seedream (Ark) | ✅ | ✅ | Output format / watermark / background controls |
| Alibaba DashScope (Qwen-Image / Wan) | ✅ | ✅ | DashScope native image route; **editing accepts at most 3 reference images** |
| Qwen Token Plan (Alibaba MaaS gateway) | ✅ | ✅ | Same native route, its own endpoint and credential (`QWEN_TOKEN_PLAN_CN_API_KEY`); default model `qwen-image-2.0`, also serves `wan2.7-image` (editing sends no `size` for it, since that route publishes no size window) |
| xAI Grok | ✅ | ✅ | OpenAI-compatible protocol |
| Zhipu GLM-Image | ✅ | — | Upstream model does not support editing |
| Local ComfyUI | ✅ | ✅ (one) | Needs a reachable base URL and an API-format workflow containing `{{prompt}}` |
| Subscription (ChatGPT / Grok / Google) | ✅ | ✅ | Sign in from the settings page; no API key; up to 5 reference images for editing |

## Video generation (Mobile Cloud Token Plan: video-auto / Seedance 2.0 / 2.5)

This fork adds two video tools; the image tools and image providers are unchanged.

| Tool | Purpose | Input |
| :-- | :-- | :-- |
| `generate_video` | Text-to-video | `prompt` plus optional `model`, `route_rule`, `aspect_ratio`, `resolution`, `duration`, `generate_audio`, `watermark` |
| `image_to_video` | Image-to-video | `prompt`, `mode`, image selectors, and the same output controls |

The `image_to_video` modes are mutually exclusive: `first_frame` takes exactly one image; `first_last` takes exactly two images in first,last order; `reference` uses every selected image as a reference (up to 10 for `video-auto`, 9 for Seedance 2.0, or 30 for Seedance 2.5). Selectors match `edit_image`: inline images from the current message, `source_attachment_id(s)`, or workspace `source_path(s)`. Without a selector the newest image-bearing human message is used. Image-conditioned calls always send `ratio: "adaptive"`, so the framing follows the source images. Selected local images are submitted inline as Base64 data URIs; no public image host is needed.

Configure it under **Settings → Video generation**:

- Uses the fixed gateway `https://moma.cmecloud.cn/tokenplan`, so there is no gateway field in the settings card. The **video model is selectable**: the settings card sets the default, and a tool call can override it with `model`:
  - `video-auto`: automatic routing through `POST /api/v1/services/aigc/video-generation/video-synthesis` and `GET /api/v1/tasks/{id}`; 2–30 seconds or `-1`, up to 10 reference images.
  - `doubao-seedance-2.0`: the Seedance 2.0 model route through `POST|GET /api/v3/contents/generations/tasks`; 4–15 seconds or `-1`, up to 9 reference images.
  - `doubao-seedance-2.5`: the Seedance 2.5 model route through the same `/api/v3/contents/generations/tasks`; 4–30 seconds or `-1`, up to 30 reference images.
- `video-auto` also takes a routing rule: `balance` (default) or `quality`; the settings card sets the default and a tool call can override it with `route_rule`. It applies only to `video-auto`; Seedance 2.0/2.5 reject this argument. The official quality rate is about 1.875x the balance rate.
- All three routes live under the Token Plan gateway and use a dedicated video credential, `YIDONG_VIDEO_API_KEY`, separate from the chat provider's `YIDONG_API_KEY`: changing the video key does not affect chat, and vice versa. Usage is still billed to the Token Plan instance that owns the key; if both keys belong to the same instance, they share its quota. The removed AICC direct mode used a non-Token-Plan `/api/v3` route and separate AICC quota; these Seedance 2.0 / 2.5 models use `/tokenplan/api/v3` and are covered by Token Plan.
- `video-auto` requests carry `X-DashScope-Async: enable`; concrete Seedance models use the standard asynchronous task create/query protocol. Defaults cover the model, text-to-video aspect ratio, resolution, duration, audio, watermark, task wait timeout, and video workspace folder.

Task creation is never retried automatically, so a timeout cannot double-charge. `video-auto` publishes no cancel call; the Seedance model routes best-effort cancel a still-queued task on a local timeout or abort. **Videos are always saved into the session workspace** (default `dsh-video-gen/`, independent of the image save toggle). DSH currently has no video content block, so videos are not embedded in the chat like images: the result tells the agent the saved path, and the agent can present the file with `present` or tell the user where it is. Failures retain the task id; a succeeded task whose download fails also retains the temporary video URL so the result can be recovered manually.

Reference videos/audio, video editing, batch generation, and other video providers are out of scope for this iteration. The video settings card also has no connection-test or model-pull action.

API basis: [Token Plan team access addresses](https://ecloud.10086.cn/op-help-center/doc/article/100418), [video-auto video generation API](https://ecloud.10086.cn/op-help-center/doc/article/103009), [Seedance 2.0/2.5 non-encrypted calls](https://ecloud.10086.cn/op-help-center/doc/article/100962), and [Token Plan team edition](https://ecloud.10086.cn/op-help-center/doc/article/102360).

## Differences from upstream

1. **UI**: only the settings card remains (`settings.section` seat; DSH 0.2.3-alpha.2 removed
   `settings.plugins.tab` together with its host package); the canvas/workbench/inspiration/gallery/in-chat cards and
   the composer pill — and all their UI-only HTTP routes — are gone.
2. **Tools**: `generate_image` and `edit_image` are kept, and `generate_video` / `image_to_video` (mobile-cloud Token Plan) are added.
3. **Dependencies**: no tldraw / lucide-react.
4. **Two behavioural additions** not present upstream: the connection probe and model pull fall back to
   the OpenAI-style catalog (`<origin>/compatible-mode/v1/models`) when an endpoint serves no native
   `/models` route, and pulled models are offered through a real `<select>` instead of a `<datalist>`
   (Chrome filters datalist suggestions by the current value, so a stored model that is not in the list
   opens an empty dropdown).
5. Inherited from upstream v0.6.9/0.6.10: the official settings seat, the "save the key before probing"
   prompt, the Seedream Ark output controls, and the DashScope editing limit guard.

See [`trim/CHECKS.md`](trim/CHECKS.md) for the trim inventory and upstream-sync steps, and
[`VENDOR.md`](VENDOR.md) for the baseline, license and fork-only changes.

## License and credits

Based on [shanliuling/dsh-image-gen](https://github.com/shanliuling/dsh-image-gen) **v0.6.10**
(commit `93528e0`), modified, under its **Apache-2.0** license (see [`LICENSE`](LICENSE)).
Upstream author: [@shanliuling](https://github.com/shanliuling) — please star upstream; this repository
only provides the trimmed build.
