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

export function generateRegistryIndex(hubRoot = HUB_ROOT) {
  const validation = validateRepository({ hubRoot })
  if (!validation.ok) {
    const firstErr = validation.results.find(r => !r.ok)
    throw new Error(`Validation failed before index build: ${firstErr?.relPath} -> ${firstErr?.errors.join('; ')}`)
  }

  const allFiles = listAllSubmissionFiles(hubRoot)
  const buckets = {
    themes: [],
    prompts: [],
    petPacks: [],
    tavernPacks: [],
    plugins: [],
  }

  for (const rel of allFiles) {
    const [dir, file] = rel.split('/')
    const slug = file.replace(/\.json$/, '')
    const data = readJson(path.join(hubRoot, rel))
    const baseEntry = {
      id: String(data.id || slug),
      slug,
      name: String(data.name || slug),
      ...(data.nameEn ? { nameEn: String(data.nameEn) } : {}),
      ...(data.author ? { author: String(data.author) } : {}),
      schema: String(data.schema || (dir === CATEGORY_DIRS.theme ? 'custom-skin-v1' : '')),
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
        radius: data.radius || 'round',
        serifTitle: Boolean(data.serifTitle),
        moodNote: String(data.moodNote || ''),
      })
    } else if (dir === CATEGORY_DIRS.prompt) {
      buckets.prompts.push({
        ...baseEntry,
        description: String(data.description || ''),
        slots: data.prompts && typeof data.prompts === 'object' ? Object.keys(data.prompts).sort() : [],
      })
    } else if (dir === CATEGORY_DIRS.pet) {
      buckets.petPacks.push({
        ...baseEntry,
        version: String(data.version || '1.0.0'),
        format: String(data.format || 'spritesheet'),
        states: Array.isArray(data.states) ? data.states : Object.keys(data.states || {}),
      })
    } else if (dir === CATEGORY_DIRS.tavern) {
      buckets.tavernPacks.push({
        ...baseEntry,
        version: String(data.version || '1.0.0'),
        expressions: data.expressions && typeof data.expressions === 'object' ? Object.keys(data.expressions).sort() : [],
      })
    } else if (dir === CATEGORY_DIRS.plugin) {
      buckets.plugins.push({
        ...baseEntry,
        version: String(data.version || '1.0.0'),
        ...(data.repo ? { repo: String(data.repo) } : {}),
        ...(data.npm ? { npm: String(data.npm) } : {}),
        ...(data.provider ? { provider: String(data.provider) } : {}),
        description: String(data.description || ''),
      })
    }
  }

  for (const key of Object.keys(buckets)) {
    buckets[key].sort((a, b) => a.id.localeCompare(b.id))
  }

  return {
    version: 1,
    repo: REPO_SLUG,
    counts: {
      themes: buckets.themes.length,
      prompts: buckets.prompts.length,
      petPacks: buckets.petPacks.length,
      tavernPacks: buckets.tavernPacks.length,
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
    console.log(`BUILD_INDEX_CHECK OK (themes=${indexObj.counts.themes}, prompts=${indexObj.counts.prompts}, pets=${indexObj.counts.petPacks}, tavern=${indexObj.counts.tavernPacks}, plugins=${indexObj.counts.plugins})`)
    return
  }

  fs.writeFileSync(outPath, serialized, 'utf8')
  console.log(`BUILD_INDEX OK -> registry/index.json (themes=${indexObj.counts.themes}, prompts=${indexObj.counts.prompts}, pets=${indexObj.counts.petPacks}, tavern=${indexObj.counts.tavernPacks}, plugins=${indexObj.counts.plugins})`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
