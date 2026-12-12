## 投稿类型 / Category
- [ ] `themes/*.json` (`custom-skin-v1`)
- [ ] `prompts/*.json` (`PROMPTS.json`)
- [ ] `pet-packs/*.json` (`chief-pet-pack/v1`)
- [ ] `tavern-packs/*.json` (`chief-tavern-pack/v1`)
- [ ] `registry/*.json` (`dsh-chief.extension/v1` / `stt-provider/v1`)

## 自检清单 / Checklist
- [ ] 文件名符合 `^[a-z0-9][a-z0-9_-]{1,47}\.json$` 且体积 <= 64 KB
- [ ] 未手动修改 `registry/index.json`（合入 `main` 后由 CI 自动重建）
- [ ] 不包含任何 API Key / Token / 私钥或 `<script>` / `@import` 等危险片段
- [ ] 已本地运行 `node scripts/validate-submissions.mjs` 通过
