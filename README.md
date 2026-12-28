<div align="center">

# 🎨 dsh-image-gen（精简 fork）

### 「对话生图 / 图生图 / 视频生成」+ 设置页，去掉画布与工作台

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-f5c542?style=flat-square" alt="License: Apache-2.0" /></a>
  <a href="https://github.com/shanliuling/dsh-image-gen"><img src="https://img.shields.io/badge/upstream-v0.6.10-4f6ef7?style=flat-square" alt="Upstream v0.6.10" /></a>
</p>

<p><a href="README.en.md">English</a></p>

</div>

> **这是什么**：本仓库是 [shanliuling/dsh-image-gen](https://github.com/shanliuling/dsh-image-gen) **v0.6.10** 的精简 fork
> （Apache-2.0）。上游同时提供"对话生图"和"AI 创作画布 / Studio 工作台 / 灵感库 / 图库"两套用法；
> 本 fork **只保留前者**：对话工具（生图、改图、文生视频、图生视频）、全部图片云 Provider、移动云视频 Provider、订阅通道，以及设置配置页。
>
> **保留**：`generate_image` / `edit_image` / `generate_video` / `image_to_video`、图片云 Provider + 本地 ComfyUI、订阅免 Key 通道、
> DSH 凭据（BYOK）、图生图多图参考、设置页配置卡片、生成的图片自动落盘到工作区。
> 本 fork 另外接入了**移动云 Token Plan 视频生成**：可在设置或每次工具调用里选择 `video-auto`（自动路由）或 Seedance 2.0 / 2.5 具体型号，覆盖文生视频以及首帧、首尾帧、参考图图生视频。
>
> **移除**：无限画布（含 `canvas_state` / `view_canvas` 两个工具）、Studio 工作台、灵感库、图库（画廊）、
> 对话内自定义图卡与版本切换、输入栏 provider 快速切换胶囊。
>
> 因此本 README 只描述保留下来的部分；**画布/工作台/灵感库/多模型对比的完整文档与截图请看
> [上游 README](https://github.com/shanliuling/dsh-image-gen#readme)**。
>
> **最低版本**：自 0.6.11-local.3 起，本 fork 需要 **DSH ≥ 0.2.2-rc.1**（0.2.2 代 API + Node `^24.22.3 || >=26.13.1`）。
> 该范围写在 `package.json` 的 `engines.dsh` 里：低于它时插件管理器会判定不兼容并给出提示，而不是
> 静默降级。旧版 DSH 上客户端插件不会加载，参考图识别也不完整。

## 安装

构建产物（`lib/index.js`、`lib/client.js`、类型声明）已随仓库提交，**安装时不需要构建**：

```sh
dsh plugin --profile <你的 profile> add github:gmugu/dsh-img-gen
```

装完**完全退出并重启 DSH**（不是刷新页面），然后确认配置入口出现：
**设置 → 图像生成** 和 **设置 → 视频生成**。按 DSH 的惯例，同一组卡片也会出现在**插件页 → dsh-image-gen**（组合包页面）里，
两处渲染的是同一个 `settings.section` 条目。

> 0.2.3-alpha.2 起 DSH 删除了「设置 → 内置插件」分区、它的 `@deepseek-ai/dsh-client-ui-settings-plugins`
> 包和 `settings.plugins.tab` 座位；本 fork 从 0.6.11-local.3 起改用 `settings.section`，
> 所以在 0.6.11-local.2 及更早版本上看到的「设置 → 插件 → 插件配置 → 图像生成」入口已不存在。

> 若 pnpm 提示该 git 依赖有构建脚本需要放行：本 fork 已移除 `prepare` 脚本，正常情况下不会触发。

## 配置

| 项 | 说明 |
| :-- | :-- |
| Provider | 在配置页的 Provider 行里选定；部分 Provider 需要填 Base URL / 模型名 |
| API Key | 填在对应 Provider 行内，写入 DSH Credentials（不落明文）。**千问 Token Plan 行读取的 ref 是 `QWEN_TOKEN_PLAN_CN_API_KEY`**（与 `llm-pi-ai` 聊天路由同一个凭据）；某 ref 若已由环境变量提供，该行会显示为**只读**，需在环境变量来源处修改 |
| 测试连接 / 拉取模型 | 按当前 Key 探测端点并拉取可用模型；拉取成功后可从新增的下拉中选择 |
| 输出尺寸 | 生成时两条阿里行始终显式发送 `1024*1024`；图生图按 `size` > `aspect_ratio` > 参考图尺寸 的优先级取一个值——参考图尺寸已知且总像素在 `512*512 … 2048*2048` 内就沿用原图 `W*H`（保持原分辨率），都取不到就完全不发送 `size`，由服务端按参考图比例输出总像素≈1024×1024 |
| 比例换算 | `aspect_ratio`（`16:9` 等）在 Google 行原样使用，在两条阿里行换算成官方推荐分辨率（`16:9 → 1280*720`、`9:16 → 720*1280`、`4:3 → 1280*960`、`3:4 → 960*1280`、`3:2 → 1152*768`、`2:3 → 768*1152`、`1:1 → 1024*1024`）——该原生路由只认 `WIDTH*HEIGHT`，不能转发比例。其他 provider 会忽略 `aspect_ratio`，需要尺寸请直接传 `size` |
| 尺寸校验 | 只要请求了具体的 `WIDTH*HEIGHT`，返回后会按附件记录的真实像素尺寸复核；超出"服务端取整到 16 的倍数"的容差，就在结果文本里给出 `WARNING`，不再静默返回比例不对的图 |
| 落盘 | `saveToWorkspace` 打开后，生成的图片会自动写入当前会话工作区的 `dsh-image-gen/` 目录 |
| 单次覆盖 | 调用工具时可传 `provider` / `model` 临时切换上游，不改动默认配置 |

在普通对话里直接说"画一张…"即可生成；"参考这几张图改成…"即走图生图（`source_path(s)` / `source_attachment_id(s)`）。

## Provider 支持

| Provider | 文生图 | 图生图 | 备注 |
| :-- | :--: | :--: | :-- |
| Google Gemini | ✅ | ✅ | 支持 `aspect_ratio` / `image_size` |
| OpenAI 官方 | ✅ | ✅ | `gpt-image` 系列 |
| OpenAI 兼容中转 | ✅ | ✅ | 需自填 Base URL；可切换 multipart / `jsonImageUrlArray` 两种编辑体 |
| 火山 Seedream (Ark) | ✅ | ✅ | 可控制输出格式 / 水印 / 背景 |
| 阿里 DashScope（通义万相 / Qwen-Image） | ✅ | ✅ | 走 DashScope 原生 `services/aigc/multimodal-generation/generation`；**图生图最多 3 张参考图** |
| 千问 Token Plan（阿里云 MaaS 网关） | ✅ | ✅ | 同一条原生路由，独立端点/凭据（`QWEN_TOKEN_PLAN_CN_API_KEY`）；默认模型 `qwen-image-2.0`，也支持 `wan2.7-image`（图生图不发 `size`，因为该路由未公布其尺寸窗口） |
| xAI Grok | ✅ | ✅ | 走 OpenAI 兼容协议 |
| 智谱 GLM-Image | ✅ | — | 上游本身不支持图生图 |
| 本地 ComfyUI | ✅ | ✅（单张） | 需填 Host 可访问地址并导入 API Format 工作流（含 `{{prompt}}`） |
| 订阅通道（ChatGPT / Grok / Google） | ✅ | ✅ | 在配置页点「登录」完成授权，免 API Key；图生图最多 5 张参考图 |

> 各家默认模型、默认端点、以及更细的参数说明见[上游 README 的 Provider 支持情况](https://github.com/shanliuling/dsh-image-gen#provider-支持情况)。

## 视频生成（移动云 Token Plan：video-auto / Seedance 2.0 / 2.5）

本 fork 额外提供两个视频工具，图片工具与图片 Provider 行为不变：

| 工具 | 用途 | 输入 |
| :-- | :-- | :-- |
| `generate_video` | 文生视频 | `prompt`，可选 `model` / `route_rule` / `aspect_ratio` / `resolution` / `duration` / `generate_audio` / `watermark` |
| `image_to_video` | 图生视频 | `prompt`、`mode`、图片选择器，以及同样的输出参数 |

`image_to_video` 的三种模式互斥：`first_frame` 恰好 1 张图；`first_last` 恰好 2 张图（按首帧、尾帧顺序）；`reference` 使用全部选中图片作参考（参考图上限：`video-auto` 10 张、Seedance 2.0 9 张、Seedance 2.5 30 张）。图片选择器与 `edit_image` 一致：可直接使用当前消息里的内联图片、`source_attachment_id(s)`，或工作区内的 `source_path(s)`；不传选择器时优先取最新一条带图的人类消息。图生视频固定发送 `ratio: "adaptive"`，画面比例跟随源图片。选中的本地图片会以 Base64 data URI 内联提交，不需要公网图床。

设置入口是 **设置 → 视频生成**：

- 网关固定为 `https://moma.cmecloud.cn/tokenplan`，不需要在设置里填写。**视频模型可选**，设置页的“视频模型”会写入默认值，工具调用还可用 `model` 按次覆盖：
  - `video-auto`：自动路由，走 `POST /api/v1/services/aigc/video-generation/video-synthesis` 与 `GET /api/v1/tasks/{id}`；时长 2–30 秒或 `-1`，参考图最多 10 张。
  - `doubao-seedance-2.0`：Seedance 2.0 专用接口，走 `POST|GET /api/v3/contents/generations/tasks`；时长 4–15 秒或 `-1`，参考图最多 9 张。
  - `doubao-seedance-2.5`：Seedance 2.5 专用接口，同样走 `/api/v3/contents/generations/tasks`；时长 4–30 秒或 `-1`，参考图最多 30 张。
- `video-auto` 另有路由策略：`balance`（均衡，默认）或 `quality`（效果优先），设置页可设默认值，工具调用可用 `route_rule` 按次覆盖。它只对 `video-auto` 生效，Seedance 2.0/2.5 不接受这个参数。官方费率中效果优先约是均衡的 1.875 倍。
- 三条路由都在 Token Plan 网关下，使用视频专属凭据 `YIDONG_VIDEO_API_KEY`，与聊天 Provider 的 `YIDONG_API_KEY` 分开：视频设置里改 Key 不会影响聊天，反之亦然。额度仍由该 Key 所属的 Token Plan 套餐实例扣；若两把 Key 同属一个实例，则共享该实例额度。之前移除的 AICC 直连是网关外的 `/api/v3`、需要单独的 AICC 额度；现在的 Seedance 2.0/2.5 走 `/tokenplan/api/v3`，属于 Token Plan。
- `video-auto` 请求头带 `X-DashScope-Async: enable`；Seedance 具体型号使用标准的异步任务创建/查询协议。可设默认模型、文生视频默认画幅、默认分辨率/时长/音频/水印、任务等待超时和视频工作区子目录。

任务创建不会自动重试，避免重复扣费；`video-auto` 没有公开的取消调用，Seedance 具体型号在等待超时或本地取消时会尽力取消仍在排队的任务。**视频始终保存到会话工作区**（默认 `dsh-video-gen/`，不受图片保存开关影响）。DSH 当前没有视频内容块，因此视频不会像图片那样内嵌在对话中：结果文本会给出保存路径，Agent 可用 `present` 呈现文件，或你在工作区里打开。图片/视频的失败信息会保留任务 ID；已成功但下载失败时还保留临时视频地址，便于手动取回。

本轮不支持参考视频/参考音频、视频编辑、批量生成或其他视频 Provider；视频设置卡也没有“测试连接 / 拉取模型”。

接口依据：[Token Plan 团队版套餐接入地址](https://ecloud.10086.cn/op-help-center/doc/article/100418)、[video-auto 视频生成 API 调用手册](https://ecloud.10086.cn/op-help-center/doc/article/103009)、[Seedance 2.0/2.5 非加密调用](https://ecloud.10086.cn/op-help-center/doc/article/100962)、[Token Plan 团队版介绍](https://ecloud.10086.cn/op-help-center/doc/article/102360)。

## 本 fork 与上游的差异

1. **界面**：只保留设置配置页（座位 `settings.section`，0.2.3-alpha.2 起 DSH 删除了
   `settings.plugins.tab` 及其宿主包）；
   移除画布/工作台/灵感库/图库/对话图卡/provider pill 及其全部 UI-only HTTP 路由。
2. **工具**：保留 `generate_image` 与 `edit_image`，并新增 `generate_video` 与 `image_to_video`（移动云 Token Plan）。
3. **依赖**：不再需要 tldraw / lucide-react 等界面依赖。
4. **两处行为增强**（上游没有，便于受限网关与更好用的模型下拉）：
   - 「测试连接 / 拉取模型」在端点没有原生 `/models` 路由时（例如 Qwen Token Plan MaaS 网关），
     会自动回落到 OpenAI 兼容目录 `<origin>/compatible-mode/v1/models`，再不行就用原生图像路由做能力探测；
   - 拉取到的模型改用**原生下拉**选择（上游用 `<datalist>`：当已存模型名不在列表里时会弹出空列表）。
5. 沿用上游 v0.6.9/0.6.10 的修复：官方设置页座位、保存 Key 后再探测的提示、Seedream Ark 输出控件、
   **DashScope 图生图 ≤3 张参考图**的守卫。

维护者视角的裁剪清单与上游同步步骤见 [`trim/CHECKS.md`](trim/CHECKS.md)；
基线、许可证与 fork 专有改动见 [`VENDOR.md`](VENDOR.md)。

## 常见问题

- **配置入口找不到**：本 fork 只使用 `settings.section` 座位（**设置 → 图像生成** 和 **设置 → 视频生成**，对应卡片也在插件页的
  dsh-image-gen 组合包页面里），需要 DSH ≥ 0.2.2-rc.1。0.2.3-alpha.2 起 DSH 删除了
  `settings.plugins.tab`（「设置 → 内置插件」分区），0.6.11-local.2 及更早版本注册的就是它，
  在新版上会**静默不显示**——升级到 0.6.11-local.3 并**完全重启** DSH 即可。
- **测试连接/拉取模型报 404**：多数是端点没有 `/models` 目录（见上文第 4 条回落逻辑），不代表生成不可用。
- **401 / InvalidApiKey**：Key 与端点不匹配。例如 DashScope 官方端点（`dashscope.aliyuncs.com/api/v1`）
  只接受百炼 API Key；订阅类（Token Plan）网关的 Key 要用它自己的端点。
- **图生图报"最多 3 张参考图"**：DashScope 上游限制；需要更多参考图请改用订阅通道（≤5 张）或其他 Provider。

## 许可与致谢

- 本 fork 基于 [shanliuling/dsh-image-gen](https://github.com/shanliuling/dsh-image-gen) **v0.6.10**（commit `93528e0`）修改，
  遵循其 **Apache-2.0** 许可（见 [`LICENSE`](LICENSE)）。
- 上游作者：[@shanliuling](https://github.com/shanliuling)。请优先给上游点 Star；本仓库只提供裁剪版本。
