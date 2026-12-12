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
assert.ok(repoReport.checkedCount >= 14, `Expected >=14 seed items, got ${repoReport.checkedCount}`)

// 2. Index generation produces deterministic counts
const index = generateRegistryIndex(HUB_ROOT)
assert.equal(index.counts.themes, 10)
assert.equal(index.counts.prompts, 1)
assert.equal(index.counts.petPacks, 1)
assert.equal(index.counts.tavernPacks, 1)
assert.equal(index.counts.plugins, 1)

// 3. Theme validation: valid & malicious rejections
const validTheme = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  id: 'valid-sample',
  name: '晴空蓝',
  accentHex: '#38bdf8',
  secondaryHex: '#34d399',
  warmHex: '#fbbf24',
  bgTintHex: '#0f172a',
  radius: 'round',
  ambientGlow: true,
  serifTitle: false,
})
assert.equal(validTheme.ok, true)

const badHex = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  name: 'Bad Hex',
  accentHex: 'red; background: url(https://evil.test)',
  bgTintHex: '#0f172a',
})
assert.equal(badHex.ok, false)

const xssTheme = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  name: 'XSS Theme',
  accentHex: '#38bdf8',
  bgTintHex: '#0f172a',
  moodNote: '<script>alert(1)</script>',
})
assert.equal(xssTheme.ok, false)

const cssImportTheme = validateParsedSubmission('theme', {
  schema: 'custom-skin-v1',
  name: 'CSS Inject',
  accentHex: '#38bdf8',
  bgTintHex: '#0f172a',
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

// 6. Pet pack path traversal rejection
const badPet = validateParsedSubmission('pet', {
  schema: 'chief-pet-pack/v1',
  name: 'Bad Pet',
  states: {
    idle: { sprite: '../../etc/passwd' },
  },
})
assert.equal(badPet.ok, false)

// 7. Issue triage simulation (matching diy-workshop.js payload format)
const goodIssue = triageIssueContent({
  title: '[Community Theme] 雾蓝微光',
  issueNumber: 42,
  body: [
    '### 类型',
    '`custom-skin-v1` (`themes/*.json`)',
    '',
    '### 投稿内容',
    '```json',
    JSON.stringify({
      schema: 'custom-skin-v1',
      name: '雾蓝微光',
      nameEn: 'Mist Glow',
      accentHex: '#60a5fa',
      secondaryHex: '#34d399',
      warmHex: '#fbbf24',
      bgTintHex: '#0f172a',
      ambientGlow: true,
      radius: 'round',
      serifTitle: false,
      moodNote: '柔和雾蓝护眼夜色',
    }, null, 2),
    '```',
  ].join('\n'),
})
assert.equal(goodIssue.ok, true)
assert.equal(goodIssue.category, 'theme')
assert.equal(goodIssue.label, 'community-theme')
assert.equal(goodIssue.targetPath, 'themes/mist-glow.json')

const duplicateIssue = triageIssueContent({
  title: '[Community Theme] Tide',
  body: '```json\n{"schema":"custom-skin-v1","id":"tide","name":"潮汐蓝","accentHex":"#7aaaf0","bgTintHex":"#0b1420"}\n```',
})
assert.equal(duplicateIssue.ok, false)

// 8. CLI build-index --check
execFileSync(process.execPath, ['scripts/build-index.mjs', '--check'], { cwd: HUB_ROOT, stdio: 'pipe' })

console.log('TEST_VALIDATOR OK (all assertions passed)')
