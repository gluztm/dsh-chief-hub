# 投稿指南 / Contributing Guide

欢迎向 `dsh-chief-hub` 投稿主题色板、提示词包、安全拦截墙规则与伴侣插件/STT 模板！

## 1. 基本规范

1. **文件名**：仅允许小写字母、数字、连字符 `-`、下划线 `_`，长度 `2~48`，以 `.json` 结尾，匹配 `^[a-z0-9][a-z0-9_-]{1,47}\.json$`。
2. **单文件大小**：每个投稿 JSON 文件不得超过 **64 KB**。
3. **ID 唯一性**：同一分类目录下每个文件的 `id` 必须唯一。
4. **禁止手改索引**：`registry/index.json` 由 `.github/workflows/build-index.yml` 自动生成，外部 PR 不得手动修改。
5. **路径隔离**：外部贡献者的 PR 仅允许修改以下 4 个内容目录之一：
   - `themes/`
   - `prompts/`
   - `walls/`
   - `registry/`（除 `registry/index.json`）

## 2. 各类别 Schema 要点

- **`themes/*.json` (`custom-skin-v1`)**：色值须为合法 `#rgb` / `#rrggbb`，`radius` 为 `round` / `medium` / `sharp`。
- **`prompts/*.json` (`PROMPTS.json`)**：所有 `{{var}}` 变量必须在白名单内（`conversation`, `current_date`, `existing_memories`, `user_profile`, `memory_count`）。
- **`walls/*.json` (`guard-wall/v1`)**：须包含非空 `title`、`ruleType`（`forbid_cmd` / `forbid_path` / `forbid_tool`）、非空 `patterns` 数组（最多 20 条）及 `scope`（`global` / `workspace`）。
- **`registry/*.json` (`dsh-chief.extension/v1` / `stt-provider/v1`)**：严禁携带非空 `apiKey`、`secret`、`token`、`webhookUrl`、`password` 等凭据。
