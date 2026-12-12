#!/usr/bin/env node
/**
 * triage-issue.mjs — Extracts JSON submission from a GitHub Issue title/body,
 * runs schema & security checks, and returns target path + Markdown review summary.
 *
 * Usage:
 *   node scripts/triage-issue.mjs --title "..." --body-file issue.md [--json]
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CATEGORY_DIRS,
  HUB_ROOT,
  MAX_FILE_BYTES,
  listAllSubmissionFiles,
  validateParsedSubmission,
} from './validate-submissions.mjs'

const LABEL_BY_CATEGORY = {
  theme: 'community-theme',
  prompt: 'community-prompt',
  pet: 'community-pet',
  tavern: 'community-tavern',
  plugin: 'community-plugin',
}

export function slugifySubmission(raw, fallback = 'submission') {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44)
  if (/^[a-z0-9][a-z0-9_-]{1,47}$/.test(cleaned)) return cleaned
  return fallback
}

export function extractJsonBlockFromIssue(body = '') {
  const text = String(body || '')
  const re = /```(?:json)?\s*\r?\n([\s\S]*?)```/gi
  const blocks = []
  let m
  while ((m = re.exec(text)) !== null) {
    if (m[1] && m[1].trim()) blocks.push(m[1].trim())
  }
  return blocks
}

export function inferCategoryFromIssue({ title = '', body = '', parsed = null } = {}) {
  const schema = parsed && typeof parsed.schema === 'string' ? parsed.schema : ''
  if (schema === 'custom-skin-v1') return 'theme'
  if (schema === 'PROMPTS.json') return 'prompt'
  if (schema === 'chief-pet-pack/v1') return 'pet'
  if (schema === 'chief-tavern-pack/v1') return 'tavern'
  if (schema === 'dsh-chief.extension/v1' || schema === 'stt-provider/v1') return 'plugin'

  const combined = `${title}\n${body}`
  if (/\[Community Theme\]|themes\/\*\.json|主题色板/i.test(combined)) return 'theme'
  if (/\[Community Prompts?\]|prompts\/\*\.json|提示词包/i.test(combined)) return 'prompt'
  if (/\[Community Pet Pack\]|pet-packs\/|桌宠资产/i.test(combined)) return 'pet'
  if (/\[Community Tavern\]|tavern-packs\/|酒馆/i.test(combined)) return 'tavern'
  if (/\[Community Plugin\]|registry\/\*\.json|伴侣插件/i.test(combined)) return 'plugin'
  return 'theme'
}

export function triageIssueContent({ title = '', body = '', issueNumber = null, hubRoot = HUB_ROOT } = {}) {
  const blocks = extractJsonBlockFromIssue(body)
  if (blocks.length === 0) {
    return {
      ok: false,
      category: inferCategoryFromIssue({ title, body }),
      label: LABEL_BY_CATEGORY[inferCategoryFromIssue({ title, body })],
      targetPath: null,
      errors: ['No ```json ... ``` fenced block found in issue body.'],
      markdown: [
        '<!-- dsh-chief-hub-issue-triage -->',
        '### 自动初审未通过',
        '',
        '- 未在 Issue 正文中检测到 ```` ```json ... ``` ```` 代码块。',
        '- 请使用 `dsh-chief` 面板「外接 DIY 工坊 → 去社区上传 ↗」自动填充，或补充合法 JSON 代码块后重新编辑 Issue。',
      ].join('\n'),
    }
  }

  let parsed = null
  let rawJson = blocks[0]
  let parseErr = null
  for (const blk of blocks) {
    try {
      const candidate = JSON.parse(blk)
      parsed = candidate
      rawJson = blk
      parseErr = null
      break
    } catch (err) {
      parseErr = err.message
    }
  }

  if (!parsed) {
    const cat = inferCategoryFromIssue({ title, body })
    return {
      ok: false,
      category: cat,
      label: LABEL_BY_CATEGORY[cat],
      targetPath: null,
      errors: [`JSON parse failed: ${parseErr}`],
      markdown: [
        '<!-- dsh-chief-hub-issue-triage -->',
        '### 自动初审未通过',
        '',
        `- JSON 解析失败：\`${parseErr}\``,
      ].join('\n'),
    }
  }

  const byteLen = Buffer.byteLength(rawJson, 'utf8')
  const category = inferCategoryFromIssue({ title, body, parsed })
  const dir = CATEGORY_DIRS[category] || 'themes'
  const fallbackSlug = issueNumber ? `issue-${issueNumber}` : 'community-item'
  const slug = slugifySubmission(parsed.id || parsed.nameEn || parsed.name || fallbackSlug, fallbackSlug)
  const targetPath = `${dir}/${slug}.json`

  const res = validateParsedSubmission(category, parsed, slug)
  const errors = [...res.errors]
  if (byteLen > MAX_FILE_BYTES) {
    errors.push(`Submission size ${byteLen} B exceeds ${MAX_FILE_BYTES} B limit`)
  }

  const existingFiles = listAllSubmissionFiles(hubRoot)
  if (existingFiles.includes(targetPath)) {
    errors.push(`Target path "${targetPath}" already exists in repository; please choose a unique "id"`)
  }

  const ok = errors.length === 0
  const normalizedObj = {
    ...(parsed.schema ? {} : (category === 'theme' ? { schema: 'custom-skin-v1' } : {})),
    ...parsed,
    id: res.id || slug,
  }

  const lines = [
    '<!-- dsh-chief-hub-issue-triage -->',
    ok ? '### 自动初审通过' : '### 自动初审未通过',
    '',
    `- **识别类别**：\`${category}\`（标签 \`${LABEL_BY_CATEGORY[category]}\`）`,
    `- **建议落盘路径**：\`${targetPath}\``,
    `- **文件体积**：${byteLen} B`,
    '',
  ]
  if (ok) {
    lines.push('Schema 校验与安全红线扫描（密钥泄露 / XSS / CSS 注入）全部通过。')
    lines.push('')
    lines.push('> 维护者核验无误后，直接在本 Issue 下回复 **`/publish`** 即可自动建分支落盘并生成 PR。')
  } else {
    lines.push('**问题清单**：')
    for (const e of errors) lines.push(`- ${e}`)
  }

  return {
    ok,
    category,
    label: LABEL_BY_CATEGORY[category],
    slug,
    id: normalizedObj.id,
    targetPath,
    normalizedJson: `${JSON.stringify(normalizedObj, null, 2)}\n`,
    errors,
    markdown: lines.join('\n'),
  }
}

function main() {
  const args = process.argv.slice(2)
  const titleIdx = args.indexOf('--title')
  const bodyIdx = args.indexOf('--body-file')
  const issueIdx = args.indexOf('--issue-number')
  const jsonFlag = args.includes('--json')

  const title = titleIdx >= 0 ? args[titleIdx + 1] : (process.env.ISSUE_TITLE || '')
  const body = bodyIdx >= 0
    ? fs.readFileSync(args[bodyIdx + 1], 'utf8')
    : (process.env.ISSUE_BODY || '')
  const issueNumber = issueIdx >= 0 ? Number(args[issueIdx + 1]) : null

  const out = triageIssueContent({ title, body, issueNumber, hubRoot: HUB_ROOT })
  if (jsonFlag) {
    console.log(JSON.stringify(out, null, 2))
  } else {
    console.log(out.markdown)
  }
  process.exit(out.ok ? 0 : 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
