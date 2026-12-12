#!/usr/bin/env node
/**
 * sync-discussions.mjs — Ensure every validated dsh-chief-hub item has a GitHub Discussion
 * and aggregate public upvotes/reactions/comments into registry/stats.json.
 *
 * Usage:
 *   GITHUB_TOKEN=... node scripts/sync-discussions.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { HUB_ROOT, listAllSubmissionFiles } from './validate-submissions.mjs'

const REPO_OWNER = 'gluztm'
const REPO_NAME = 'dsh-chief-hub'
const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql'
const RAW_BASE = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`

const DIR_LABELS = {
  themes: { zh: '色板', en: 'Theme' },
  prompts: { zh: '提示词', en: 'Prompts' },
  walls: { zh: '拦截墙', en: 'Guard Wall' },
  registry: { zh: '语音·插件', en: 'Plugin / STT' },
}

async function ghGraphql(token, query, variables = {}) {
  const res = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'dsh-chief-hub-discussions-sync',
    },
    body: JSON.stringify({ query, variables }),
  })
  const text = await res.text()
  let payload = null
  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error(`GitHub GraphQL returned non-JSON (${res.status}): ${text.slice(0, 240)}`)
  }
  if (!res.ok || (Array.isArray(payload.errors) && payload.errors.length > 0)) {
    const msg = Array.isArray(payload.errors)
      ? payload.errors.map(e => e.message).join('; ')
      : `HTTP ${res.status}`
    throw new Error(`GitHub GraphQL error: ${msg}`)
  }
  return payload.data
}

function readJson(absPath) {
  return JSON.parse(fs.readFileSync(absPath, 'utf8'))
}

function extractMarkerRel(body) {
  const m = /<!--\s*dsh-hub-key:([^\s>]+)\s*-->/.exec(String(body || ''))
  if (m && m[1]) return m[1].trim()
  const p = /path:\s*`([^`]+)`/i.exec(String(body || ''))
  return p && p[1] ? p[1].trim() : ''
}

function buildDiscussionBody(relPath, data) {
  const [dir, file] = relPath.split('/')
  const slug = file.replace(/\.json$/, '')
  const cat = DIR_LABELS[dir] || { zh: dir, en: dir }
  const id = String(data.id || slug)
  const title = String(data.name || data.title || id)
  const author = String(data.author || '@gluztm')
  const desc = String(data.description || data.moodNote || data.reason || '')
  const schema = String(data.schema || (dir === 'themes' ? 'custom-skin-v1' : ''))
  const rawUrl = `${RAW_BASE}/${relPath}`

  const lines = [
    `<!-- dsh-hub-key:${relPath} -->`,
    `### [${cat.zh} / ${cat.en}] ${title}`,
    '',
    `- **ID**: \`${id}\``,
    `- **路径 path**: \`${relPath}\``,
    `- **作者 Author**: ${author}`,
    schema ? `- **Schema**: \`${schema}\`` : '',
    `- **JSON 文件**: [查看源码 / Raw JSON](${rawUrl})`,
    desc ? `\n> ${desc.replace(/\r?\n/g, ' ')}` : '',
    '',
    '---',
    '👍 欢迎点上方 **Upvote** 或在本楼下使用 **👍 / ❤️ Reaction** 为作品点赞，也可以直接回复讨论或反馈体验。',
    '*(工坊仓库会定期同步这里的点赞数与评论数到 `registry/index.json`。)*',
  ]
  return lines.filter(l => l !== null && l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n')
}

function buildDiscussionTitle(relPath, data) {
  const [dir, file] = relPath.split('/')
  const slug = file.replace(/\.json$/, '')
  const cat = DIR_LABELS[dir] || { zh: dir, en: dir }
  const name = String(data.name || data.title || data.id || slug)
  return `[${cat.zh}] ${name}`
}

function pickCategory(categories) {
  const list = Array.isArray(categories) ? categories : []
  return (
    list.find(c => String(c.slug || '').toLowerCase() === 'show-and-tell')
    || list.find(c => String(c.slug || '').toLowerCase() === 'general')
    || list[0]
    || null
  )
}

async function fetchRepoAndDiscussions(token) {
  let cursor = null
  let repoId = ''
  let category = null
  const byRel = new Map()

  const QUERY = `
    query($owner: String!, $name: String!, $cursor: String) {
      repository(owner: $owner, name: $name) {
        id
        discussionCategories(first: 20) {
          nodes { id name slug }
        }
        discussions(first: 100, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id
            number
            title
            url
            body
            upvoteCount
            reactions { totalCount }
            comments { totalCount }
          }
        }
      }
    }
  `

  while (true) {
    const data = await ghGraphql(token, QUERY, { owner: REPO_OWNER, name: REPO_NAME, cursor })
    const repo = data && data.repository
    if (!repo) throw new Error(`Repository ${REPO_OWNER}/${REPO_NAME} not found`)
    if (!repoId) repoId = repo.id
    if (!category) category = pickCategory(repo.discussionCategories && repo.discussionCategories.nodes)

    const discConn = repo.discussions || {}
    for (const node of discConn.nodes || []) {
      const rel = extractMarkerRel(node.body)
      if (rel && !byRel.has(rel)) {
        byRel.set(rel, node)
      }
    }

    if (!discConn.pageInfo || !discConn.pageInfo.hasNextPage) break
    cursor = discConn.pageInfo.endCursor
  }

  return { repoId, category, byRel }
}

async function createDiscussionForItem(token, repositoryId, categoryId, relPath, data) {
  const MUTATION = `
    mutation($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
      createDiscussion(input: {
        repositoryId: $repositoryId,
        categoryId: $categoryId,
        title: $title,
        body: $body
      }) {
        discussion {
          id
          number
          title
          url
          upvoteCount
          reactions { totalCount }
          comments { totalCount }
        }
      }
    }
  `
  const title = buildDiscussionTitle(relPath, data)
  const body = buildDiscussionBody(relPath, data)
  const res = await ghGraphql(token, MUTATION, { repositoryId, categoryId, title, body })
  return res && res.createDiscussion && res.createDiscussion.discussion
}

export async function syncDiscussions(hubRoot = HUB_ROOT) {
  const token = String(process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim()
  if (!token) {
    throw new Error('Missing GITHUB_TOKEN or GH_TOKEN environment variable')
  }

  const allFiles = listAllSubmissionFiles(hubRoot)
  const { repoId, category, byRel } = await fetchRepoAndDiscussions(token)
  if (!category || !category.id) {
    throw new Error('No discussion categories enabled on repository')
  }

  let createdCount = 0
  const items = {}

  for (const rel of allFiles.sort()) {
    const data = readJson(path.join(hubRoot, rel))
    let disc = byRel.get(rel)
    if (!disc) {
      disc = await createDiscussionForItem(token, repoId, category.id, rel, data)
      createdCount += 1
      console.log(`CREATED discussion #${disc.number} for ${rel} -> ${disc.url}`)
    }
    const upvotes = Math.max(0, Number(disc.upvoteCount) || 0)
    const reactions = Math.max(0, Number(disc.reactions && disc.reactions.totalCount) || 0)
    const comments = Math.max(0, Number(disc.comments && disc.comments.totalCount) || 0)
    items[rel] = {
      likes: upvotes + reactions,
      upvotes,
      reactions,
      comments,
      discussionNumber: Number(disc.number),
      discussionUrl: String(disc.url || ''),
    }
  }

  const outObj = {
    version: 1,
    source: 'github-discussions',
    category: category.slug || category.name,
    items,
  }
  const outPath = path.join(hubRoot, 'registry', 'stats.json')
  fs.writeFileSync(outPath, `${JSON.stringify(outObj, null, 2)}\n`, 'utf8')
  console.log(`SYNC_DISCUSSIONS OK (items=${Object.keys(items).length}, created=${createdCount}, category=${outObj.category})`)
  return outObj
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncDiscussions().catch(err => {
    console.error(`SYNC_DISCUSSIONS FAILED: ${err && err.message ? err.message : String(err)}`)
    process.exit(1)
  })
}
