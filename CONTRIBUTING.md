# 投稿指南 / Contributing Guide

欢迎向 `dsh-chief-hub` 投稿主题色板、提示词包、桌宠清单、酒馆人设包与伴侣插件登记！

## 1. 基本规范

1. **文件名**：仅允许小写字母、数字、连字符 `-`、下划线 `_`，长度 `2~48`，以 `.json` 结尾，匹配 `^[a-z0-9][a-z0-9_-]{1,47}\.json$`。
2. **单文件大小**：每个投稿 JSON 文件不得超过 **64 KB**（仅存配置与清单，禁止提交大体积二进制或内联 base64 资源）。
3. **ID 唯一性**：同一分类目录下每个文件的 `id` 必须唯一（未提供 `id` 时默认使用文件名 slug）。
4. **禁止手改索引**：`registry/index.json` 由 `.github/workflows/build-index.yml` 在合入 `main` 后自动生成，外部 PR 不得手动修改。
5. **路径隔离**：外部贡献者的 PR 仅允许修改以下 5 个内容目录之一：
   - `themes/`
   - `prompts/`
   - `pet-packs/`
   - `tavern-packs/`
   - `registry/`（除 `registry/index.json`）

## 2. 各类别 Schema 要点

### `themes/*.json`（`custom-skin-v1`）
兼容 `dsh-chief`「外接 DIY 工坊」一键导入格式：
```json
{
  "schema": "custom-skin-v1",
  "id": "my-theme-id",
  "name": "主题中文名",
  "nameEn": "English Name",
  "author": "@your-github",
  "tags": ["护眼", "夜色"],
  "accentHex": "#7aaaf0",
  "secondaryHex": "#35c98b",
  "warmHex": "#f2bc68",
  "bgTintHex": "#0b1420",
  "ambientGlow": true,
  "radius": "round",
  "serifTitle": false,
  "moodNote": "一句话氛围说明"
}
```
> 也兼容包含 `tokens: { accent, secondary, warm, surface, radius }` 的 `custom-skin-v1` 变体；所有色值须为合法 `#rgb` 或 `#rrggbb`。

### `prompts/*.json`（`PROMPTS.json`）
支持 `prompts`（`memory_extract` / `diary_write` / `profile_update` / `recall_inject`）与/或 `overrides`；所有 `{{var}}` 模板变量必须在白名单内：
`conversation`、`current_date`、`existing_memories`、`user_profile`、`memory_count`。

### `pet-packs/*.json`（`chief-pet-pack/v1`）
所有贴图/立绘路径仅允许相对路径（例如 `./sprites/idle.png`），严禁 `..` 路径穿越或 `http:` / `file:` / `javascript:`。

### `tavern-packs/*.json`（`chief-tavern-pack/v1`）
用于声明酒馆角色卡、立绘差分相对路径与语音风格偏好；严禁携带 `apiKey`、`token`、`secret` 等任何凭据字段。

### `registry/*.json`（`dsh-chief.extension/v1` / `stt-provider/v1` / `chief-tavern-pack/v1`）
须声明合法 `schema`、可选 `repo`（须为 `https://...`）与可选 `npm` 包名（符合 npm 命名规范）。

## 3. 安全红线（CI 自动拦截）

- **零密钥泄露**：严禁包含 `sk-`、`ghp_`、`github_pat_`、`AIza`、`xoxb-`、私钥头或非空 `apiKey`/`wakeApiKey`/`secret`/`token`/`webhookUrl`/`password`/`cookie` 字段；
- **零 XSS / CSS 注入**：严禁 `<script`、`javascript:`、`vbscript:`、`data:text/html`、`onerror=`、`onload=`、`onclick=`、`expression(`、`@import`、`behavior:`、`eval(`、`new Function`；
- **零越权指令**：禁止在提示词或字段中注入绕过安全审批/读取主进程敏感文件的越权声明。
