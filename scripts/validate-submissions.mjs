#!/usr/bin/env node
/**
 * validate-submissions.mjs — Zero-dependency automated submission validator for dsh-chief-hub.
 *
 * Usage:
 *   node scripts/validate-submissions.mjs                      # Validate entire repo
 *   node scripts/validate-submissions.mjs --files a.json ...   # Validate specific repo-relative paths + ID uniqueness
 *   node scripts/validate-submissions.mjs --stdin --category theme
 *   node scripts/validate-submissions.mjs --json
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const HUB_ROOT = path.resolve(__dirname, '..')

export const MAX_FILE_BYTES = 64 * 1024
export const SLUG_FILE_RE = /^[a-z0-9][a-z0-9_-]{1,47}\.json$/
export const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
export const NPM_PKG_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/
export const HTTPS_URL_RE = /^https:\/\/[^\s<>"']+$/i
export const LOCAL_HTTP_RE = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?(?:\/[^\s<>"']*)?$/i

export const CATEGORY_DIRS = {
  theme: 'themes',
  wallpaper: 'wallpapers',
  prompt: 'prompts',
  wall: 'walls',
  plugin: 'registry',
}

export const DIR_TO_CATEGORY = Object.fromEntries(
  Object.entries(CATEGORY_DIRS).map(([cat, dir]) => [dir, cat]),
)

export const PROMPT_VAR_WHITELIST = new Set([
  'conversation',
  'current_date',
  'existing_memories',
  'user_profile',
  'memory_count',
])

const ALLOWED_WALL_RULE_TYPES = new Set(['forbid_cmd', 'forbid_path', 'forbid_tool'])
const ALLOWED_WALL_SCOPES = new Set(['global', 'workspace'])

const SENSITIVE_KEY_RE = /^(?:api[_-]?key|wake[_-]?api[_-]?key|secret|access[_-]?token|auth[_-]?token|bot[_-]?token|telegram[_-]?bot[_-]?token|webhook[_-]?url|password|passwd|cookie|private[_-]?key|extra[_-]?headers[_-]?json)$/i

const SECRET_VALUE_PATTERNS = [
  { name: 'OpenAI/Anthropic/DeepSeek key', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/ },
  { name: 'GitHub PAT', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: 'GitHub fine-grained PAT', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { name: 'Slack token', re: /\bxox[baprs]-[0-9A-Za-z-]{12,}\b/ },
  { name: 'PEM private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'Bearer credential', re: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/i },
]

const XSS_INJECTION_PATTERNS = [
  { name: '<script> tag', re: /<\s*script\b/i },
  { name: 'javascript: URI', re: /javascript\s*:/i },
  { name: 'vbscript: URI', re: /vbscript\s*:/i },
  { name: 'data:text/html URI', re: /data\s*:\s*text\/html/i },
  { name: 'inline HTML event handler', re: /\bon(?:error|load|click|mouseover|focus|input)\s*=/i },
  { name: 'CSS expression()', re: /expression\s*\(/i },
  { name: 'CSS @import', re: /@import\b/i },
  { name: 'CSS behavior:', re: /behavior\s*:/i },
  { name: 'JS eval / Function', re: /\b(?:eval\s*\(|new\s+Function\s*\()/ },
]

export function toPosixRel(relPath) {
  return String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '')
}

export function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

export function categoryFromRelPath(relPath) {
  const norm = toPosixRel(relPath)
  const parts = norm.split('/')
  if (parts.length !== 2) return null
  if (norm === 'registry/index.json') return null
  return DIR_TO_CATEGORY[parts[0]] || null
}

function scanSecurityTree(node, keyPath, errors) {
  if (typeof node === 'string') {
    for (const pat of SECRET_VALUE_PATTERNS) {
      if (pat.re.test(node)) {
        errors.push(`Security: potential ${pat.name} detected at "${keyPath || 'root'}"`)
      }
    }
    for (const pat of XSS_INJECTION_PATTERNS) {
      if (pat.re.test(node)) {
        errors.push(`Security: disallowed ${pat.name} detected at "${keyPath || 'root'}"`)
      }
    }
    return
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) => scanSecurityTree(item, `${keyPath}[${idx}]`, errors))
    return
  }
  if (isPlainObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      const nextPath = keyPath ? `${keyPath}.${k}` : k
      if (SENSITIVE_KEY_RE.test(k) && typeof v === 'string' && v.trim() !== '') {
        errors.push(`Security: non-empty credential field "${nextPath}" is not allowed in public hub submissions`)
      }
      if (SENSITIVE_KEY_RE.test(k) && isPlainObject(v) && Object.keys(v).length > 0) {
        errors.push(`Security: credential object "${nextPath}" must not be submitted`)
      }
      scanSecurityTree(v, nextPath, errors)
    }
  }
}

function validateTheme(obj, slug, errors) {
  if (obj.schema && obj.schema !== 'custom-skin-v1') {
    errors.push(`themes: expected schema "custom-skin-v1", got "${obj.schema}"`)
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    errors.push('themes: "name" must be a non-empty string')
  }
  if (obj.id !== undefined && !/^[a-z0-9][a-z0-9_-]{1,47}$/.test(String(obj.id))) {
    errors.push(`themes: invalid "id" "${obj.id}"`)
  }
  const hasFlatColors = obj.accentHex || obj.secondaryHex || obj.warmHex || obj.bgTintHex
  const hasTokens = isPlainObject(obj.tokens)
  if (!hasFlatColors && !hasTokens) {
    errors.push('themes: must provide flat hex colors (accentHex/bgTintHex...) or "tokens" object')
  }
  for (const field of ['accentHex', 'secondaryHex', 'warmHex', 'bgTintHex']) {
    if (obj[field] !== undefined && !HEX_COLOR_RE.test(String(obj[field]))) {
      errors.push(`themes: "${field}" must be #rgb or #rrggbb (got "${obj[field]}")`)
    }
  }
  if (hasFlatColors && (!obj.accentHex || !obj.bgTintHex)) {
    errors.push('themes: flat color payload requires at least "accentHex" and "bgTintHex"')
  }
  if (hasTokens) {
    for (const [k, v] of Object.entries(obj.tokens)) {
      if (typeof v !== 'string') {
        errors.push(`themes: tokens.${k} must be a string`)
      } else if (k !== 'radius' && !HEX_COLOR_RE.test(v) && !/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(v)) {
        errors.push(`themes: tokens.${k} has disallowed color/CSS value "${v}"`)
      }
    }
  }
  if (obj.radius !== undefined && !['round', 'medium', 'sharp'].includes(String(obj.radius))) {
    errors.push('themes: "radius" must be "round", "medium", or "sharp"')
  }
  if (obj.ambientGlow !== undefined && typeof obj.ambientGlow !== 'boolean') {
    errors.push('themes: "ambientGlow" must be boolean')
  }
  if (obj.serifTitle !== undefined && typeof obj.serifTitle !== 'boolean') {
    errors.push('themes: "serifTitle" must be boolean')
  }
  return String(obj.id || slug)
}

const HUB_WALLPAPER_MEDIA_RE = /^https:\/\/(?:raw\.githubusercontent\.com\/gluztm\/dsh-chief-hub\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp|gif|mp4|webm)|github\.com\/user-attachments\/assets\/[A-Za-z0-9-]+|user-images\.githubusercontent\.com\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp|gif|mp4|webm))$/i

function validateWallpaper(obj, slug, errors) {
  if (obj.schema !== 'wallpaper/v1') {
    errors.push(`wallpapers: expected schema "wallpaper/v1", got "${obj.schema || '(missing)'}"`)
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    errors.push('wallpapers: "name" must be a non-empty string')
  }
  if (obj.mediaType !== undefined && !['image', 'video'].includes(String(obj.mediaType))) {
    errors.push('wallpapers: "mediaType" must be "image" or "video"')
  }
  const hasImg = typeof obj.bgImageUrl === 'string' && obj.bgImageUrl.trim() !== ''
  if (!hasImg) {
    errors.push('wallpapers: must provide real "bgImageUrl" (GitHub user-attachments or dsh-chief-hub raw media URL)')
  } else if (!HUB_WALLPAPER_MEDIA_RE.test(obj.bgImageUrl.trim())) {
    errors.push('wallpapers: "bgImageUrl" must be a GitHub attachment (github.com/user-attachments/assets/...) or raw.githubusercontent.com/gluztm/dsh-chief-hub media URL')
  }
  if (obj.bgImageOpacity !== undefined) {
    const n = Number(obj.bgImageOpacity)
    if (!Number.isFinite(n) || n < 0.06 || n > 0.80) {
      errors.push('wallpapers: "bgImageOpacity" must be between 0.06 and 0.80')
    }
  }
  if (obj.bgImageBlur !== undefined) {
    const n = Number(obj.bgImageBlur)
    if (!Number.isFinite(n) || n < 0 || n > 32) {
      errors.push('wallpapers: "bgImageBlur" must be between 0 and 32')
    }
  }
  if (obj.bgImageDim !== undefined) {
    const n = Number(obj.bgImageDim)
    if (!Number.isFinite(n) || n < 0 || n > 0.65) {
      errors.push('wallpapers: "bgImageDim" must be between 0 and 0.65')
    }
  }
  return String(obj.id || slug)
}

function validatePrompt(obj, slug, errors) {
  if (obj.schema !== 'PROMPTS.json') {
    errors.push(`prompts: expected schema "PROMPTS.json", got "${obj.schema || '(missing)'}"`)
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    errors.push('prompts: "name" must be a non-empty string')
  }
  const hasPrompts = isPlainObject(obj.prompts) && Object.keys(obj.prompts).length > 0
  const hasOverrides = isPlainObject(obj.overrides) && Object.keys(obj.overrides).length > 0
  if (!hasPrompts && !hasOverrides) {
    errors.push('prompts: must contain non-empty "prompts" or "overrides" object')
  }
  const allowedPromptSlots = new Set(['memory_extract', 'diary_write', 'profile_update', 'recall_inject'])
  if (isPlainObject(obj.prompts)) {
    for (const [slot, text] of Object.entries(obj.prompts)) {
      if (!allowedPromptSlots.has(slot)) {
        errors.push(`prompts: unknown slot "prompts.${slot}"`)
        continue
      }
      if (typeof text !== 'string' || !text.trim()) {
        errors.push(`prompts: "prompts.${slot}" must be a non-empty string`)
        continue
      }
      const matches = text.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)
      for (const m of matches) {
        if (!PROMPT_VAR_WHITELIST.has(m[1])) {
          errors.push(`prompts: disallowed template variable "{{${m[1]}}}" in "prompts.${slot}"`)
        }
      }
    }
  }
  if (isPlainObject(obj.overrides)) {
    for (const [k, text] of Object.entries(obj.overrides)) {
      if (typeof text !== 'string' || !text.trim()) {
        errors.push(`prompts: "overrides.${k}" must be a non-empty string`)
      }
    }
  }
  return String(obj.id || slug)
}

function validateGuardWall(obj, slug, errors) {
  if (obj.schema !== 'guard-wall/v1') {
    errors.push(`walls: expected schema "guard-wall/v1", got "${obj.schema || '(missing)'}"`)
  }
  const title = obj.title || obj.name
  if (typeof title !== 'string' || !title.trim()) {
    errors.push('walls: "title" (or "name") must be a non-empty string')
  }
  if (!ALLOWED_WALL_RULE_TYPES.has(obj.ruleType)) {
    errors.push(`walls: "ruleType" must be one of forbid_cmd, forbid_path, forbid_tool (got "${obj.ruleType || '(missing)'}")`)
  }
  if (!Array.isArray(obj.patterns) || obj.patterns.length === 0) {
    errors.push('walls: "patterns" must be a non-empty array of strings')
  } else {
    if (obj.patterns.length > 20) {
      errors.push(`walls: "patterns" cannot exceed 20 entries (got ${obj.patterns.length})`)
    }
    for (let i = 0; i < obj.patterns.length; i += 1) {
      if (typeof obj.patterns[i] !== 'string' || !obj.patterns[i].trim()) {
        errors.push(`walls: patterns[${i}] must be a non-empty string`)
      }
    }
  }
  if (obj.scope !== undefined && !ALLOWED_WALL_SCOPES.has(obj.scope)) {
    errors.push(`walls: "scope" must be "global" or "workspace" (got "${obj.scope}")`)
  }
  return String(obj.id || slug)
}

function validateRegistryEntry(obj, slug, errors) {
  const allowedSchemas = new Set([
    'dsh-chief.extension/v1',
    'dsh-chief.provider/v1',
    'stt-provider/v1',
  ])
  if (!allowedSchemas.has(obj.schema)) {
    errors.push(`registry: unsupported schema "${obj.schema || '(missing)'}"`)
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    errors.push('registry: "name" must be a non-empty string')
  }
  if (obj.repo !== undefined && !HTTPS_URL_RE.test(String(obj.repo))) {
    errors.push(`registry: "repo" must be an https:// URL (got "${obj.repo}")`)
  }
  if (obj.npm !== undefined && !NPM_PKG_RE.test(String(obj.npm))) {
    errors.push(`registry: invalid npm package name "${obj.npm}"`)
  }
  if (obj.endpoint !== undefined) {
    const ep = String(obj.endpoint)
    if (!HTTPS_URL_RE.test(ep) && !LOCAL_HTTP_RE.test(ep)) {
      errors.push(`registry: "endpoint" must be https:// or localhost/127.0.0.1 http:// (got "${ep}")`)
    }
  }
  return String(obj.id || slug)
}

export function validateParsedSubmission(category, obj, slug = 'submission') {
  const errors = []
  if (!isPlainObject(obj)) {
    return { ok: false, id: slug, errors: ['Submission JSON root must be a plain object'] }
  }
  scanSecurityTree(obj, '', errors)

  let id = slug
  if (category === 'theme') id = validateTheme(obj, slug, errors)
  else if (category === 'wallpaper') id = validateWallpaper(obj, slug, errors)
  else if (category === 'prompt') id = validatePrompt(obj, slug, errors)
  else if (category === 'wall') id = validateGuardWall(obj, slug, errors)
  else if (category === 'plugin') id = validateRegistryEntry(obj, slug, errors)
  else errors.push(`Unknown category "${category}"`)

  if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(id)) {
    errors.push(`Normalized id "${id}" must match ^[a-z0-9][a-z0-9_-]{1,47}$`)
  }

  return { ok: errors.length === 0, id, errors }
}

export function validateFileEntry(absPath, relPath) {
  const normRel = toPosixRel(relPath)
  const category = categoryFromRelPath(normRel)
  if (!category) {
    return { ok: false, relPath: normRel, category: null, id: null, errors: [`Path "${normRel}" is outside allowed submission directories`] }
  }
  const fileName = path.posix.basename(normRel)
  if (!SLUG_FILE_RE.test(fileName)) {
    return { ok: false, relPath: normRel, category, id: null, errors: [`Filename "${fileName}" must match ${SLUG_FILE_RE}`] }
  }
  const slug = fileName.replace(/\.json$/, '')
  let rawBuf
  try {
    rawBuf = fs.readFileSync(absPath)
  } catch (err) {
    return { ok: false, relPath: normRel, category, id: slug, errors: [`Cannot read file: ${err.message}`] }
  }
  if (rawBuf.byteLength > MAX_FILE_BYTES) {
    return { ok: false, relPath: normRel, category, id: slug, errors: [`File size ${rawBuf.byteLength} B exceeds ${MAX_FILE_BYTES} B limit`] }
  }
  let parsed
  try {
    parsed = JSON.parse(rawBuf.toString('utf8'))
  } catch (err) {
    return { ok: false, relPath: normRel, category, id: slug, errors: [`Invalid JSON: ${err.message}`] }
  }
  const res = validateParsedSubmission(category, parsed, slug)
  return { ok: res.ok, relPath: normRel, category, id: res.id, errors: res.errors, data: parsed }
}

export function listAllSubmissionFiles(hubRoot = HUB_ROOT) {
  const files = []
  for (const dir of Object.values(CATEGORY_DIRS)) {
    const absDir = path.join(hubRoot, dir)
    if (!fs.existsSync(absDir)) continue
    const entries = fs.readdirSync(absDir, { withFileTypes: true })
    for (const ent of entries) {
      if (!ent.isFile()) continue
      if (ent.name === 'README.md') continue
      if (dir === 'registry' && (ent.name === 'index.json' || ent.name === 'stats.json')) continue
      files.push(`${dir}/${ent.name}`)
    }
  }
  return files.sort()
}

export function validateRepository({ hubRoot = HUB_ROOT, targetRelFiles = null } = {}) {
  const allRelFiles = listAllSubmissionFiles(hubRoot)
  const idMap = new Map()
  const results = []
  const targetsSet = Array.isArray(targetRelFiles) && targetRelFiles.length > 0
    ? new Set(targetRelFiles.map(toPosixRel))
    : null

  for (const rel of allRelFiles) {
    const abs = path.join(hubRoot, rel)
    const r = validateFileEntry(abs, rel)
    if (r.category && r.id) {
      const key = `${r.category}:${r.id}`
      if (!idMap.has(key)) idMap.set(key, [])
      idMap.get(key).push(rel)
    }
    if (!targetsSet || targetsSet.has(rel)) {
      results.push(r)
    }
  }

  if (targetsSet) {
    for (const rel of targetsSet) {
      if (!allRelFiles.includes(rel)) {
        const abs = path.join(hubRoot, rel)
        if (fs.existsSync(abs)) {
          results.push(validateFileEntry(abs, rel))
        }
      }
    }
  }

  for (const r of results) {
    if (r.category && r.id) {
      const owners = idMap.get(`${r.category}:${r.id}`) || []
      if (owners.length > 1) {
        r.errors.push(`Duplicate id "${r.id}" in category "${r.category}": ${owners.join(', ')}`)
        r.ok = false
      }
    }
  }

  const failed = results.filter(r => !r.ok)
  return {
    ok: failed.length === 0,
    checkedCount: results.length,
    passedCount: results.length - failed.length,
    failedCount: failed.length,
    results: results.map(({ data, ...rest }) => rest),
  }
}

function main() {
  const args = process.argv.slice(2)
  const jsonFlag = args.includes('--json')
  const stdinFlag = args.includes('--stdin')

  if (stdinFlag) {
    const catIdx = args.indexOf('--category')
    const category = catIdx >= 0 ? args[catIdx + 1] : 'theme'
    const raw = fs.readFileSync(0, 'utf8')
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch (err) {
      const out = { ok: false, category, id: null, errors: [`Invalid JSON: ${err.message}`] }
      console.log(JSON.stringify(out, null, 2))
      process.exit(1)
    }
    const res = validateParsedSubmission(category, parsed, 'stdin-submission')
    console.log(JSON.stringify({ category, ...res }, null, 2))
    process.exit(res.ok ? 0 : 1)
  }

  let targetRelFiles = null
  const filesIdx = args.indexOf('--files')
  if (filesIdx >= 0) {
    targetRelFiles = args.slice(filesIdx + 1).filter(a => !a.startsWith('--'))
  }

  const report = validateRepository({ hubRoot: HUB_ROOT, targetRelFiles })
  if (jsonFlag) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    for (const r of report.results) {
      if (r.ok) {
        console.log(`PASS  ${r.relPath} (${r.category}:${r.id})`)
      } else {
        console.error(`FAIL  ${r.relPath}:`)
        for (const e of r.errors) console.error(`  - ${e}`)
      }
    }
    console.log(`\nVALIDATE_SUBMISSIONS ${report.ok ? 'OK' : 'FAILED'} (checked=${report.checkedCount}, passed=${report.passedCount}, failed=${report.failedCount})`)
  }
  process.exit(report.ok ? 0 : 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
