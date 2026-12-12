# 投稿指南 / Contributing Guide

欢迎向 `dsh-chief-hub` 投稿主题色板、壁纸、提示词包、安全拦截墙规则，以及卫星插件 / 外接记忆桥接！

> **小白免写代码通道**：在 `dsh-chief`「外接 DIY 工坊 → 社区 → 投稿」里点一下即可自动预填 GitHub Issue 表单；机器人会在数秒内完成校验，维护者评论 `/publish` 自动转 PR 合并。

---

## 给帮忙投稿的 AI（TL;DR）

如果你正在替用户生成 PR，只需严格遵守这 6 条即可一次过 CI：

1. **只新增 1 个文件**：放在 `themes/`、`wallpapers/`、`prompts/`、`walls/` 或 `registry/` 之一，文件名匹配 `^[a-z0-9][a-z0-9_-]{1,47}\.json$`。
2. **绝不手改自动生成文件**：不要修改 `registry/index.json`、`registry/stats.json` 或他人已有条目（合并后由 CI 自动重建索引）。
3. **单文件 `<= 64 KB`**，合法 UTF-8 JSON，无注释、无尾逗号，同目录 `id` 唯一。
4. **零凭据**：严禁出现非空 `apiKey`、`secret`、`token`、`webhookUrl`、`password` 等真实凭据。
5. **壁纸必须给真实媒体链接**：`wallpapers/*.json` 必须提供 GitHub 托管的图片/GIF/视频 URL（`github.com/user-attachments/assets/...` 或本仓 `raw.githubusercontent.com`），不收纯色渐变充当壁纸。
6. **提交前跑本地校验**：`node scripts/validate-submissions.mjs`。

---

## 哪些由 CI 自动判定，哪些由维护者人工看

提前说清边界，避免你在没人检查的细节上反复折腾：

**CI 自动检查（不通过直接红叉，无需等人工）：**
- **路径守卫**：外部 PR 只允许改动 5 个内容目录（`themes/`、`wallpapers/`、`prompts/`、`walls/`、`registry/`），禁止改动 `registry/index.json`、`registry/stats.json`、工作流或删除已有条目。
- **文件名与体积**：匹配 `^[a-z0-9][a-z0-9_-]{1,47}\.json$`，单文件 `<= 64 KB`，同目录 `id` 不重复。
- **Schema 与安全扫描**：必填字段完整、色值/URL/变量白名单合法、不含 `<script>` / `@import` / 真实密钥凭据。

**由维护者人工审核：**
- 标题与简介是否简洁准确（只说真实功能，不写夸张营销词）；
- 卫星插件 / 外接记忆 / 拦截墙规则的实际安全性与实用性（主题色板通过 CI 后标记 `ready-to-merge` 快速合入，其余类别标记 `needs-review`）。

---

## 5 类内容 Schema 速查

- **`themes/*.json` (`custom-skin-v1`)**：色值须为合法 `#rgb` / `#rrggbb`，`radius` 为 `round` / `medium` / `sharp`。
- **`wallpapers/*.json` (`wallpaper/v1`)**：必填 `name` 与真实媒体 `bgImageUrl`（`mediaType` 为 `image` 或 `video`），可选 `bgImageOpacity` / `bgImageBlur` / `bgImageDim` / `bgImageFit`。
- **`prompts/*.json` (`PROMPTS.json`)**：所有 `{{var}}` 变量必须在白名单内（`conversation`、`current_date`、`existing_memories`、`user_profile`、`memory_count`）。
- **`walls/*.json` (`guard-wall/v1`)**：须包含非空 `title`、`ruleType`（`forbid_cmd` / `forbid_path` / `forbid_tool`）、非空 `patterns` 数组（最多 20 条）及 `scope`（`global` / `workspace`）。
- **`registry/*.json` (`dsh-chief.extension/v1` / `dsh-chief.provider/v1`)**：
  - 卫星插件只需填基础元数据（`id` / `name` / `repo` / `npm` / `description`），后续发版与截图留在你自己的仓库维护，无需重复提 PR；
  - 外接记忆桥接（`dsh-chief.provider/v1`）可只挂载给参谋长，保持主对话 `@lead` 严格 0 字节隔离。
