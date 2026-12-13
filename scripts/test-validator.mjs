#!/usr/bin/env node
/**
 * test-validator.mjs — Unit & security regression tests for dsh-chief-hub automation.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  HUB_ROOT,
  validateParsedSubmission,
  validateRepository,
} from './validate-submissions.mjs'
import { generateRegistryIndex } from './build-index.mjs'
import { triageIssueContent } from './triage-issue.mjs'

// 1. Full repository seed validation passes
const repoReport = validateRepository({ hubRoot: HUB_ROOT })
assert.equal(repoReport.ok, true, `Expected seed repo to pass: ${JSON.stringify(repoReport)}`)
assert.equal(repoReport.checkedCount, 7)

// 2. Index generation produces deterministic counts
const index = generateRegistryIndex(HUB_ROOT)
assert.equal(index.counts.themes, 1)
assert.equal(index.counts.wallpapers, 0)
assert.equal(index.counts.prompts, 1)
assert.equal(index.counts.walls, 5)
assert.equal(index.counts.plugins, 0)
assert.equal(index.themes[0].id, 'eye-care-green')
assert.equal(index.themes[0].official, true)

// 2b. Wallpaper validation: real GitHub attachment image/video & malicious host rejection
const validWp = validateParsedSubmission('wallpaper', {
  schema: 'wallpaper/v1',
  id: 'sakura-loop',
  name: '樱花雨夜',
  mediaType: 'video',
  bgImageUrl: 'https://github.com/user-attachments/assets/12345678-abcd-ef01-2345-6789abcdef01',
  bgImageOpacity: 0.34,
  bgImageBlur: 2,
  bgImageDim: 0.1,
})
assert.equal(validWp.ok, true)

const badWpCss = validateParsedSubmission('wallpaper', {
  schema: 'wallpaper/v1',
  name: 'Missing URL WP',
  bgGradient: 'linear-gradient(145deg, #0d1a13, #162a1e)',
})
assert.equal(badWpCss.ok, false)

const badWpHost = validateParsedSubmission('wallpaper', {
  schema: 'wallpaper/v1',
  name: 'External Host WP',
  bgImageUrl: 'https://evil.test/bg.png',
})
assert.equal(badWpHost.ok, false)
assert.equal(Number.isInteger(index.themes[0].likes) && index.themes[0].likes >= 0, true)
assert.equal(Number.isInteger(index.themes[0].comments) && index.themes[0].comments >= 0, true)
assert.equal(Number.isFinite(index.themes[0].updatedAt) && index.themes[0].updatedAt > 0, true)
assert.equal(typeof index.themes[0].discussionUrl === 'string' && index.themes[0].discussionUrl.includes('/discussions/'), true)

// 3. Theme validation: valid & malicious rejections
const validTheme = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  id: 'valid-sample',
  name: '晴空绿',
  accentHex: '#4ea874',
  secondaryHex: '#6ec492',
  warmHex: '#d9b85f',
  bgTintHex: '#0f1b14',
  radius: 'round',
  ambientGlow: false,
  serifTitle: false,
})
assert.equal(validTheme.ok, true)

const badHex = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  name: 'Bad Hex',
  accentHex: 'red; background: url(https://evil.test)',
  bgTintHex: '#0f1b14',
})
assert.equal(badHex.ok, false)

const xssTheme = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  name: 'XSS Theme',
  accentHex: '#4ea874',
  bgTintHex: '#0f1b14',
  moodNote: '<script>alert(1)</script>',
})
assert.equal(xssTheme.ok, false)

const cssImportTheme = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  name: 'CSS Inject',
  accentHex: '#4ea874',
  bgTintHex: '#0f1b14',
  moodNote: '@import url(https://evil.test/x.css)',
})
assert.equal(cssImportTheme.ok, false)

// 4. Secret leakage rejection across categories
const secretPlugin = validateParsedSubmission('plugin', {
  schema: 'stt-provider/v1',
  id: 'bad-stt',
  name: 'Leaked Key STT',
  apiKey: 'sk-1234567890abcdef1234567890',
})
assert.equal(secretPlugin.ok, false)
assert.ok(secretPlugin.errors.some(e => e.includes('Security')))

// 5. Prompt variable whitelist enforcement
const badPrompt = validateParsedSubmission('prompt', {
  schema: 'PROMPTS.json',
  name: 'Bad Prompt',
  prompts: {
    recall_inject: 'Inject {{process_env_secret}} now',
  },
})
assert.equal(badPrompt.ok, false)

// 6. Guard Wall validation
const validWall = validateParsedSubmission('wall', {
  schema: 'guard-wall/v1',
  id: 'block-force-push',
  title: '禁止强推',
  ruleType: 'forbid_cmd',
  patterns: ['git push --force'],
  scope: 'global',
  reason: '防止覆盖远程提交历史',
})
assert.equal(validWall.ok, true)

const badWall = validateParsedSubmission('wall', {
  schema: 'guard-wall/v1',
  title: 'Bad Rule',
  ruleType: 'bypass_all',
  patterns: [],
})
assert.equal(badWall.ok, false)

// 7. Issue triage simulation
const goodIssue = triageIssueContent({
  title: '[Community Theme] 竹影护眼绿',
  issueNumber: 42,
  body: [
    '### 类型',
    '`custom-skin-v1` (`themes/*.json`)',
    '',
    '### 投稿内容',
    '```json',
    JSON.stringify({
      schema: 'custom-skin-v1',
      name: '竹影护眼绿',
      nameEn: 'Bamboo Green',
      accentHex: '#4ea874',
      secondaryHex: '#6ec492',
      warmHex: '#d9b85f',
      bgTintHex: '#0f1b14',
      ambientGlow: false,
      radius: 'round',
      serifTitle: false,
      moodNote: '柔和护眼竹绿',
    }, null, 2),
    '```',
  ].join('\n'),
})
assert.equal(goodIssue.ok, true)
assert.equal(goodIssue.category, 'theme')
assert.equal(goodIssue.label, 'community-theme')
assert.equal(goodIssue.targetPath, 'themes/bamboo-green.json')

const wallIssue = triageIssueContent({
  title: '[Community Guard Wall] 禁改主分支',
  issueNumber: 43,
  body: '```json\n{"schema":"guard-wall/v1","id":"no-main-force","title":"禁强推主分支","ruleType":"forbid_cmd","patterns":["git push -f"]}\n```',
})
assert.equal(wallIssue.ok, true)
assert.equal(wallIssue.category, 'wall')
assert.equal(wallIssue.label, 'community-wall')
assert.equal(wallIssue.targetPath, 'walls/no-main-force.json')

const duplicateIssue = triageIssueContent({
  title: '[Community Theme] Eye-Care Green',
  body: '```json\n{"schema":"custom-skin-v1","id":"eye-care-green","name":"护眼柔绿","accentHex":"#4ea874","bgTintHex":"#0f1b14"}\n```',
})
assert.equal(duplicateIssue.ok, false)

// 8. CLI build-index --check
execFileSync(process.execPath, ['scripts/build-index.mjs', '--check'], { cwd: HUB_ROOT, stdio: 'pipe' })

console.log('TEST_VALIDATOR OK (all assertions passed)')
