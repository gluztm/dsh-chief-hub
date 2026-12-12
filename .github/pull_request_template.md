<!-- 感谢投稿！只新增/修改 1 个内容 JSON 文件就是全部投稿，绝不要手改 registry/index.json 或 registry/stats.json -->

## 投稿类型 / Category
- [ ] `themes/*.json` (`custom-skin-v1` 主题色板)
- [ ] `wallpapers/*.json` (`wallpaper/v1` 真实图/GIF/视频壁纸)
- [ ] `prompts/*.json` (`PROMPTS.json` 提示词包)
- [ ] `walls/*.json` (`guard-wall/v1` 安全拦截墙)
- [ ] `registry/*.json` (`dsh-chief.extension/v1` 卫星插件 / `dsh-chief.provider/v1` 外接记忆桥接)

## 提交前自查 / Checklist
- [ ] **仅新增 1 个 JSON 文件**（这就是全部投稿；`registry/index.json` 与 `registry/stats.json` 会在合入 `main` 后由 CI 自动重建，请勿手改）
- [ ] 文件名符合 `^[a-z0-9][a-z0-9_-]{1,47}\.json$`，单文件体积 `<= 64 KB`，同目录 `id` 唯一
- [ ] 描述只说真实功能，不含 API Key / Token / 私钥或 `<script>` / `@import` 等危险片段
- [ ] （可选）已本地运行 `node scripts/validate-submissions.mjs` 通过
