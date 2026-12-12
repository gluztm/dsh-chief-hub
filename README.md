# dsh-chief-hub

[English](#english) | [中文](#中文)

<a id="中文"></a>

`dsh-chief-hub` 是 [`dsh-chief`](https://github.com/gluztm/dsh-chief)（DSH 助手面板）的**官方独立社区 DIY 仓库与自动审核索引中心**。

本仓库收口管理四类社区可投稿资产（另加酒馆角色卡包目录），所有投稿均经过自动 Schema 校验、XSS/CSS 注入拦截与密钥脱敏检查，合入 `main` 后由 GitHub Actions 自动生成只读总索引 [`registry/index.json`](./registry/index.json)。

## 目录结构

| 目录 | 契约 Schema | 用途 | 命名规范 |
| :--- | :--- | :--- | :--- |
| `themes/*.json` | `custom-skin-v1` | 自定义面板主题色板（4 槽 + 圆角/光晕/衬线），可直接在 `dsh-chief`「外接 DIY 工坊」导入使用 | `^[a-z0-9][a-z0-9_-]{1,47}\.json$` |
| `prompts/*.json` | `PROMPTS.json` | 助手外部记忆整理与召回提示词覆盖包（严格 `@lead` 0 字节隔离） | `^[a-z0-9][a-z0-9_-]{1,47}\.json$` |
| `pet-packs/*.json` | `chief-pet-pack/v1` | 桌面伴侣 / 精灵动作帧包清单 | `^[a-z0-9][a-z0-9_-]{1,47}\.json$` |
| `tavern-packs/*.json` | `chief-tavern-pack/v1` | 酒馆人设与差分立绘包清单 | `^[a-z0-9][a-z0-9_-]{1,47}\.json$` |
| `registry/*.json` | `dsh-chief.extension/v1` / `stt-provider/v1` / `chief-tavern-pack/v1` | 伴侣插件、开放 STT 引擎与外部扩展登记清单（`registry/index.json` 为 CI 自动生成，禁止手改） | `^[a-z0-9][a-z0-9_-]{1,47}\.json$` |

## 两种投稿方式

### 方式 A：在 `dsh-chief` 面板内一键投稿（Issue 自动初审 + `/publish` 转 PR）

1. 在 `dsh-chief` 打开「外接 DIY 工坊 → 插件与社区（或 皮肤 DIY）」；
2. 点击 **「去社区上传 ↗」**，面板会自动复制标准脱敏 JSON 并跳转到本仓库 Issue 创建页；
3. 提交 Issue 后，`Issue Auto-Triage` 工作流会在数秒内提取 JSON、校验 Schema 与安全红线，并自动回复体检结果与分类标签；
4. 维护者确认无误后，在 Issue 下回复 `/publish`，`Issue Publish` 工作流会自动建分支落盘 JSON 并创建 PR，合入后自动更新总索引。

### 方式 B：直接发起 Pull Request

1. Fork 本仓库并在对应目录新增 `<slug>.json`（请勿修改 `registry/index.json`）；
2. 本地可运行零依赖校验脚本自检：
   ```bash
   node scripts/validate-submissions.mjs
   node scripts/build-index.mjs --check
   ```
3. 提交 PR 后，`PR Auto-Review` 会自动执行路径隔离检查、Schema 校验与安全扫描，并给出审核报告（纯色板通过自动贴 `ready-to-merge`）。

## 消费统一索引

`registry/index.json` Raw 地址：

```text
https://raw.githubusercontent.com/gluztm/dsh-chief-hub/main/registry/index.json
```

---

<a id="english"></a>

`dsh-chief-hub` is the official community DIY repository and automated review registry for [`dsh-chief`](https://github.com/gluztm/dsh-chief).

## Directories

- `themes/*.json` (`custom-skin-v1`)
- `prompts/*.json` (`PROMPTS.json`)
- `pet-packs/*.json` (`chief-pet-pack/v1`)
- `tavern-packs/*.json` (`chief-tavern-pack/v1`)
- `registry/*.json` (`dsh-chief.extension/v1` / `stt-provider/v1` / `chief-tavern-pack/v1`; `registry/index.json` is CI-generated)

## Local Checks

```bash
node scripts/validate-submissions.mjs
node scripts/build-index.mjs --check
node scripts/test-validator.mjs
```
