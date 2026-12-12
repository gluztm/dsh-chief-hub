#!/usr/bin/env node
/**
 * build-index.mjs — Deterministically builds registry/index.json from validated submission folders.
 *
 * Usage:
 *   node scripts/build-index.mjs          # Write registry/index.json
 *   node scripts/build-index.mjs --check  # Verify registry/index.json is up-to-date
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  CATEGORY_DIRS,
  HUB_ROOT,
  listAllSubmissionFiles,
  validateRepository,
} from './validate-submissions.mjs'

const REPO_SLUG = 'gluztm/dsh-chief-hub'
const RAW_BASE = `https://raw.githubusercontent.com/${REPO_SLUG}/main`

function readJson(absPath) {
  return JSON.parse(fs.readFileSync(absPath, 'utf8'))
}

function readHubStats(hubRoot) {
  const statsPath = path.join(hubRoot, 'registry', 'stats.json')
  if (!fs.existsSync(statsPath)) return {}
  try {
    const parsed = readJson(statsPath)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function resolveFileUpdatedAtMs(hubRoot, relPath) {
  try {
    const out = execFileSync(
      'git',
      ['log', '-1', '--format=%ct', '--', relPath],
      { cwd: hubRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim()
    const sec = Number(out)
    if (Number.isFinite(sec) && sec > 0) return sec * 1000
  } catch {
    // Fall back to filesystem mtime when git metadata is unavailable
  }
  const abs = path.join(hubRoot, relPath)
  const stat = fs.statSync(abs)
  return Math.floor(stat.mtimeMs / 1000) * 1000
}

export function generateRegistryIndex(hubRoot = HUB_ROOT) {
  const validation = validateRepository({ hubRoot })
  if (!validation.ok) {
    const firstErr = validation.results.find(r => !r.ok)
    throw new Error(`Validation failed before index build: ${firstErr?.relPath} -> ${firstErr?.errors.join('; ')}`)
  }

  const allFiles = listAllSubmissionFiles(hubRoot)
  const stats = readHubStats(hubRoot)
  const itemsMap = stats.items && typeof stats.items === 'object' ? stats.items : {}
  const likesMap = stats.likes && typeof stats.likes === 'object' ? stats.likes : {}
  const buckets = {
    themes: [],
    wallpapers: [],
    prompts: [],
    walls: [],
    plugins: [],
  }

  for (const rel of allFiles) {
    const [dir, file] = rel.split('/')
    const slug = file.replace(/\.json$/, '')
    const data = readJson(path.join(hubRoot, rel))
    const itemStats = itemsMap[rel] && typeof itemsMap[rel] === 'object' ? itemsMap[rel] : null
    const rawLikes = itemStats?.likes ?? likesMap[rel] ?? likesMap[slug] ?? likesMap[data.id] ?? data.likes ?? 0
    const likes = Math.max(0, Math.floor(Number(rawLikes) || 0))
    const comments = Math.max(0, Math.floor(Number(itemStats?.comments ?? data.comments ?? 0) || 0))
    const discussionNumber = Number(itemStats?.discussionNumber || 0)
    const discussionUrl = String(itemStats?.discussionUrl || '')
    const updatedAt = resolveFileUpdatedAtMs(hubRoot, rel)
    const baseEntry = {
      id: String(data.id || slug),
      slug,
      name: String(data.name || data.title || slug),
      ...(data.nameEn ? { nameEn: String(data.nameEn) } : {}),
      official: Boolean(data.official),
      ...(data.author ? { author: String(data.author) } : {}),
      schema: String(data.schema || (dir === CATEGORY_DIRS.theme ? 'custom-skin-v1' : '')),
      likes,
      comments,
      ...(discussionNumber > 0 ? { discussionNumber } : {}),
      ...(discussionUrl ? { discussionUrl } : {}),
      updatedAt,
      path: rel,
      rawUrl: `${RAW_BASE}/${rel}`,
    }

    if (dir === CATEGORY_DIRS.theme) {
      buckets.themes.push({
        ...baseEntry,
        tags: Array.isArray(data.tags) ? data.tags.slice(0, 6) : [],
        accentHex: data.accentHex || (data.tokens && data.tokens.accent) || '',
        secondaryHex: data.secondaryHex || (data.tokens && data.tokens.secondary) || '',
        warmHex: data.warmHex || (data.tokens && data.tokens.warm) || '',
        bgTintHex: data.bgTintHex || (data.tokens && data.tokens.surface) || '',
        ambientGlow: Boolean(data.ambientGlow),
        radius: data.radius || 'round',
        serifTitle: Boolean(data.serifTitle),
        moodNote: String(data.moodNote || ''),
      })
    } else if (dir === CATEGORY_DIRS.wallpaper) {
      buckets.wallpapers.push({
        ...baseEntry,
        mediaType: String(data.mediaType || (/\.(?:mp4|webm|mov)$/i.test(String(data.bgImageUrl || '')) ? 'video' : 'image')),
        bgImageUrl: String(data.bgImageUrl || ''),
        bgImageOpacity: Number(data.bgImageOpacity ?? 0.30),
        bgImageBlur: Number(data.bgImageBlur ?? 0),
        bgImageDim: Number(data.bgImageDim ?? 0.08),
        bgImageFit: String(data.bgImageFit || 'cover'),
        moodNote: String(data.moodNote || ''),
      })
    } else if (dir === CATEGORY_DIRS.prompt) {
      buckets.prompts.push({
        ...baseEntry,
        description: String(data.description || ''),
        slots: data.prompts && typeof data.prompts === 'object' ? Object.keys(data.prompts).sort() : [],
        ...(data.prompts && typeof data.prompts === 'object' ? { prompts: data.prompts } : {}),
      })
    } else if (dir === CATEGORY_DIRS.wall) {
      buckets.walls.push({
        ...baseEntry,
        title: String(data.title || data.name || slug),
        ruleType: String(data.ruleType || 'forbid_cmd'),
        patterns: Array.isArray(data.patterns) ? data.patterns.slice(0, 20) : [],
        scope: String(data.scope || 'global'),
        reason: String(data.reason || ''),
      })
    } else if (dir === CATEGORY_DIRS.plugin) {
      buckets.plugins.push({
        ...baseEntry,
        version: String(data.version || '1.0.0'),
        ...(data.repo ? { repo: String(data.repo) } : {}),
        ...(data.npm ? { npm: String(data.npm) } : {}),
        ...(data.provider ? { provider: String(data.provider) } : {}),
        ...(data.endpoint ? { endpoint: String(data.endpoint) } : {}),
        ...(data.model ? { model: String(data.model) } : {}),
        ...(data.payloadMode ? { payloadMode: String(data.payloadMode) } : {}),
        ...(data.fieldName ? { fieldName: String(data.fieldName) } : {}),
        ...(data.localHttpTextPath ? { localHttpTextPath: String(data.localHttpTextPath) } : {}),
        description: String(data.description || ''),
      })
    }
  }

  for (const key of Object.keys(buckets)) {
    buckets[key].sort((a, b) => a.id.localeCompare(b.id))
  }

  return {
    version: 2,
    repo: REPO_SLUG,
    counts: {
      themes: buckets.themes.length,
      wallpapers: buckets.wallpapers.length,
      prompts: buckets.prompts.length,
      walls: buckets.walls.length,
      plugins: buckets.plugins.length,
    },
    ...buckets,
  }
}

function main() {
  const checkOnly = process.argv.includes('--check')
  const indexObj = generateRegistryIndex(HUB_ROOT)
  const serialized = `${JSON.stringify(indexObj, null, 2)}\n`
  const outPath = path.join(HUB_ROOT, 'registry', 'index.json')

  if (checkOnly) {
    if (!fs.existsSync(outPath)) {
      console.error('BUILD_INDEX CHECK FAILED: registry/index.json does not exist')
      process.exit(1)
    }
    const existing = fs.readFileSync(outPath, 'utf8').replace(/\r\n/g, '\n')
    if (existing !== serialized) {
      console.error('BUILD_INDEX CHECK FAILED: registry/index.json is out of sync; run `node scripts/build-index.mjs`')
      process.exit(1)
    }
    console.log(`BUILD_INDEX_CHECK OK (themes=${indexObj.counts.themes}, prompts=${indexObj.counts.prompts}, walls=${indexObj.counts.walls}, plugins=${indexObj.counts.plugins})`)
    return
  }

  fs.writeFileSync(outPath, serialized, 'utf8')
  console.log(`BUILD_INDEX OK -> registry/index.json (themes=${indexObj.counts.themes}, prompts=${indexObj.counts.prompts}, walls=${indexObj.counts.walls}, plugins=${indexObj.counts.plugins})`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
