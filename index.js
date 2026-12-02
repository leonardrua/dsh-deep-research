/**
 * Deep research Host half.
 *
 * Registers three model-facing tools that implement a bounded, citation-first
 * research workflow over the deployment's web capability seam:
 *
 *   research_start   — create a run directory and return a depth budget/plan
 *   research_gather  — search, fetch, extract passages, and number sources
 *   research_save    — validate citations/volume and write the final report
 *
 * The tools persist their run state as plain JSON in the session workspace so
 * a later call (or a later session) can continue and audit the run. No package
 * imports are required: every service is reached through Cordis injection.
 *
 * @module @local/dsh-deep-research
 */

import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

/** Loader plugin name. */
export const name = 'deep-research'

/** Services required by the research engine. */
export const inject = ['tools', 'web', 'systemPrompt']

/** Upper bound on one dossier's model-facing text. */
const DOSSIER_MAX_CHARS = 48_000

/** Depth presets: budgets, suggested angles, and report expectations. */
const DEPTHS = {
  quick: {
    label: 'Quick',
    minutes: '3–5 minutes',
    gatherRounds: '1–2',
    targetSources: 8,
    minSources: 5,
    minWords: 550,
    maxPagesPerCall: 4,
    perPageChars: 1_400,
    angles: [
      'definition and current state',
      'the two or three most authoritative overview sources',
      'recent developments or news',
    ],
  },
  standard: {
    label: 'Standard',
    minutes: '8–12 minutes',
    gatherRounds: '2–3',
    targetSources: 15,
    minSources: 8,
    minWords: 1_000,
    maxPagesPerCall: 5,
    perPageChars: 1_800,
    angles: [
      'technical or scientific fundamentals',
      'market, policy, or organizational context',
      'competitive or comparative landscape',
      'primary data: filings, official statistics, documentation, papers',
      'critical or dissenting analysis',
      'recent news and announcements',
    ],
  },
  deep: {
    label: 'Deep',
    minutes: '15–25 minutes',
    gatherRounds: '3–5',
    targetSources: 25,
    minSources: 12,
    minWords: 1_600,
    maxPagesPerCall: 6,
    perPageChars: 2_000,
    angles: [
      'technical or scientific fundamentals and mechanisms',
      'market structure, economics, and incentives',
      'policy, regulation, and standards',
      'competitive landscape and named players',
      'primary data, datasets, filings, and official statistics',
      'history and how the situation changed over time',
      'critical or dissenting analysis and known failures',
      'recent news, announcements, and forward-looking signals',
      'quantitative estimates and their uncertainty',
    ],
  },
}

/** English stop words ignored when scoring passages against a topic. */
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'what',
  'when', 'where', 'which', 'while', 'their', 'there', 'these', 'those', 'have',
  'has', 'had', 'are', 'was', 'were', 'will', 'would', 'could', 'should', 'can',
  'may', 'might', 'must', 'not', 'but', 'you', 'your', 'our', 'its', 'they',
  'them', 'his', 'her', 'she', 'him', 'how', 'why', 'all', 'any', 'each', 'more',
  'most', 'other', 'some', 'such', 'than', 'then', 'also', 'over', 'under', 'between',
  'through', 'during', 'before', 'after', 'above', 'below', 'does', 'did', 'doing',
  'been', 'being', 'because', 'against', 'further', 'once', 'here', 'both', 'very',
  'just', 'only', 'own', 'same', 'too', 'now', '一篇', '关于', '我们', '他们', '这个',
])

/** File extensions whose fetch result cannot be read as an article. */
const BINARY_EXTENSIONS = /\.(?:pdf|zip|tar|gz|tgz|rar|7z|png|jpe?g|gif|svg|webp|bmp|tiff?|ico|mp4|webm|mov|avi|mkv|mp3|wav|ogg|flac|m4a|docx?|pptx?|xlsx?|ods|epub|apk|exe|dmg)$/i

/** Domains that usually rank lower because they are aggregators or login walls. */
const LOW_SIGNAL_HOSTS = new Set([
  'facebook.com', 'x.com', 'twitter.com', 'instagram.com', 'pinterest.com',
  'tiktok.com', 'linkedin.com', 'reddit.com', 'quora.com',
])

/** Domains that usually reward a fetch with primary or high-quality content. */
const HIGH_SIGNAL_HOSTS = [
  '.gov', '.edu', '.mil', 'arxiv.org', 'wikipedia.org', 'nature.com', 'science.org',
  'reuters.com', 'apnews.com', 'ft.com', 'wsj.com', 'bloomberg.com', 'oecd.org',
  'worldbank.org', 'imf.org', 'who.int', 'un.org', 'ieee.org', 'acm.org',
]

/** Clamp a number into a closed interval. */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** Parse a positive integer with a fallback. */
function positiveInteger(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

/** Validate and normalize plugin configuration. */
function resolveSettings(config) {
  const source = config !== null && typeof config === 'object' ? config : {}
  const reportDir = typeof source.reportDir === 'string' && source.reportDir.trim().length > 0
    ? source.reportDir.trim()
    : 'research'
  return {
    reportDir,
    searchMaxResults: clamp(positiveInteger(source.searchMaxResults, 8), 1, 10),
    maxQueriesPerCall: clamp(positiveInteger(source.maxQueriesPerCall, 6), 1, 10),
    maxPagesPerCall: clamp(positiveInteger(source.maxPagesPerCall, 6), 1, 10),
    perPageChars: clamp(positiveInteger(source.perPageChars, 1_800), 400, 8_000),
    fetchConcurrency: clamp(positiveInteger(source.fetchConcurrency, 4), 1, 6),
    gatherTimeoutMs: clamp(positiveInteger(source.gatherTimeoutMs, 180_000), 15_000, 600_000),
    fullTextMaxChars: clamp(positiveInteger(source.fullTextMaxChars, 200_000), 10_000, 1_000_000),
    reportIndex: source.reportIndex !== false,
  }
}

/** The effective working directory of the calling agent's session. */
function sessionDirectory(ctx, exec) {
  const session = exec?.agent?.session
  const workingDirectory = ctx.get('workingDirectory')
  if (workingDirectory !== undefined && session !== undefined) {
    try {
      const value = workingDirectory.get(session)
      if (typeof value === 'string' && value.length > 0) return value
    } catch {
      // Fall through to the header or process directory.
    }
  }
  const headerCwd = session?.header?.cwd
  if (typeof headerCwd === 'string' && headerCwd.length > 0) return headerCwd
  return process.cwd()
}

/** Absolute report root for one execution. */
function reportRoot(settings, exec, ctx) {
  const cwd = sessionDirectory(ctx, exec)
  return path.isAbsolute(settings.reportDir)
    ? settings.reportDir
    : path.join(cwd, settings.reportDir)
}

/** Lowercase, filesystem-safe slug. */
function slugify(value, fallback = 'research') {
  const slug = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug.length > 0 ? slug : fallback
}

/** Compact UTC timestamp `YYYYMMDD-HHMM`. */
function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}`
}

/** Short random suffix for run ids. */
function randomSuffix() {
  return randomBytes(2).toString('hex')
}

/** Ensure a directory exists. */
async function ensureDirectory(target) {
  await mkdir(target, { recursive: true })
}

/** Read and parse a JSON file. */
async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

/** Atomically write a JSON file. */
async function writeJson(file, value) {
  const temp = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temp, file)
}

/** Atomically write a text file. */
async function writeText(file, value) {
  const temp = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(temp, value, 'utf8')
  await rename(temp, file)
}

/** Validate a run id and resolve its directory under the report root. */
function runPaths(root, researchId) {
  if (typeof researchId !== 'string' || !/^[a-z0-9][a-z0-9-]{3,120}$/.test(researchId)) {
    throw new Error('researchId must be the run id returned by research_start')
  }
  const dir = path.join(root, researchId)
  const relative = path.relative(root, dir)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('researchId does not identify a run directory')
  }
  return {
    dir,
    runFile: path.join(dir, 'run.json'),
    reportFile: path.join(dir, 'report.md'),
    pagesDir: path.join(dir, 'pages'),
    relativeDir: researchId,
  }
}

/** Create a new research run and its directory. */
async function createRun(root, input) {
  const id = `${timestamp()}-${slugify(input.topic)}-${randomSuffix()}`
  const paths = runPaths(root, id)
  await ensureDirectory(paths.pagesDir)
  const now = new Date().toISOString()
  const run = {
    id,
    topic: input.topic,
    depth: input.depth,
    language: input.language,
    questions: input.questions,
    createdAt: now,
    updatedAt: now,
    status: 'gathering',
    reportPath: `${paths.relativeDir}/report.md`,
    queries: [],
    sources: [],
    attemptedUrls: [],
    failedUrls: [],
    wordCount: 0,
    citationCount: 0,
  }
  await writeJson(paths.runFile, run)
  return { run, paths }
}

/** Load one run, rejecting a missing or corrupt run file with an actionable message. */
async function loadRun(root, researchId) {
  const paths = runPaths(root, researchId)
  let run
  try {
    run = await readJson(paths.runFile)
  } catch (error) {
    throw new Error(`no research run "${researchId}" under ${root}; call research_start first (${error instanceof Error ? error.message : String(error)})`)
  }
  if (run === null || typeof run !== 'object' || !Array.isArray(run.sources)) {
    throw new Error(`research run "${researchId}" is unreadable; start a new run`)
  }
  return { run, paths }
}

/** Lowercase hostname of a URL, without a leading `www.`. */
function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return ''
  }
}

/** Normalize a result URL for deduplication. */
function normalizeUrl(raw) {
  try {
    const url = new URL(String(raw))
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|source$)/i.test(key)) url.searchParams.delete(key)
    }
    return url.toString()
  } catch {
    return String(raw)
  }
}

/** Trim navigation noise that some search providers leave on a result title. */
function cleanTitle(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*(?:\||-|–)\s*(?:skip to (?:main )?content|skip to navigation|menu|home)\s*.*$/i, '')
    .replace(/^(?:skip to (?:main )?content|skip to navigation)\s*/i, '')
    .trim()
}

/** Whether a URL is retrievable as text at all. */
function isFetchable(url) {
  if (!/^https?:\/\//i.test(url)) return false
  try {
    const parsed = new URL(url)
    if (BINARY_EXTENSIONS.test(parsed.pathname)) return false
    if (parsed.hostname.length === 0) return false
    return true
  } catch {
    return false
  }
}

/**
 * Whether a URL or title looks like an index page rather than one article.
 * Index pages mix many stories, so their excerpts bleed unrelated copy into a
 * citation; they are ranked down rather than banned, because a tag page can
 * still be the only route to a story.
 */
function isIndexLike(url, title) {
  let pathname = ''
  try {
    pathname = new URL(url).pathname
  } catch {
    return false
  }
  if (pathname === '/' || pathname === '') return true
  if (/\/(?:tag|tags|topics?|categor(?:y|ies)|archive|latest|search)(?:\/|$)/i.test(pathname)) return true
  if (typeof title === 'string' && /\b(?:latest news|news and updates|news roundup|all articles|top stories)\b/i.test(title)) return true
  return false
}

/** Whether a text block reads like navigation, cookie chrome, or a list of links. */
function looksLikeNavigation(block) {
  if (block.length < 120) return true
  if ((block.match(/[|»›]/g) ?? []).length >= 4) return true
  if (block.length < 320 && /\b(?:read more|cookie|subscribe|sign up|advertisement|all rights reserved|share this)\b/i.test(block)) return true
  return false
}

/** Decode the HTML entities that commonly appear in article text. */
function decodeEntities(value) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’',
    ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', middot: '·',
    bull: '•', deg: '°', times: '×', euro: '€', pound: '£', yen: '¥',
  }
  return value.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code)
        } catch {
          return match
        }
      }
      return match
    }
    return named[body.toLowerCase()] ?? match
  })
}

/** Convert an HTML document into readable paragraphs. */
function htmlToText(html) {
  let value = String(html)
  value = value.replace(/<!--[\s\S]*?-->/g, ' ')
  value = value.replace(/<(script|style|noscript|svg|head|nav|footer|aside|form|iframe|template|button|select)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  value = value.replace(/<(br|hr)\s*\/?>/gi, '\n')
  value = value.replace(/<li\b[^>]*>/gi, '\n• ')
  value = value.replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote|pre|table|ul|ol|header|main|figure|figcaption|dd|dt|dl)>/gi, '\n\n')
  value = value.replace(/<t[dh]\b[^>]*>/gi, ' ')
  value = value.replace(/<[^>]+>/g, ' ')
  value = decodeEntities(value)
  const blocks = value
    .split(/\n\s*\n/)
    .map(block => block.replace(/\s*\n\s*/g, ' ').replace(/[ \t\f\v]+/g, ' ').trim())
    .filter(block => block.length > 0)
  return blocks.join('\n\n').trim()
}

/** Split text into sentence-ish passages of bounded size. */
function passageBlocks(text) {
  const paragraphs = String(text).split(/\n\s*\n/).map(part => part.trim()).filter(Boolean)
  const blocks = []
  for (const paragraph of paragraphs) {
    if (paragraph.length <= 900) {
      blocks.push(paragraph)
      continue
    }
    const sentences = paragraph.match(/[^.!?。！？]+[.!?。！？]?/g) ?? [paragraph]
    let chunk = ''
    for (const sentence of sentences) {
      if (chunk.length + sentence.length > 900) {
        if (chunk.length > 0) blocks.push(chunk.trim())
        chunk = sentence
      } else {
        chunk += sentence
      }
    }
    if (chunk.trim().length > 0) blocks.push(chunk.trim())
  }
  return blocks
}

/** Collect weighted search terms from topic, queries, and focus text. */
function collectTerms(text) {
  const terms = new Set()
  const lower = String(text).toLowerCase()
  for (const match of lower.matchAll(/[a-z0-9][a-z0-9.+-]{1,}/g)) {
    const term = match[0]
    if (term.length >= 3 && !STOP_WORDS.has(term)) terms.add(term)
  }
  for (const run of (String(text).match(/[\u4e00-\u9fff]+/g) ?? [])) {
    for (let index = 0; index < run.length - 1; index++) terms.add(run.slice(index, index + 2))
  }
  return [...terms].slice(0, 80)
}

/** Count how many terms appear in one text. */
function scoreText(text, terms) {
  const lower = String(text).toLowerCase()
  let score = 0
  for (const term of terms) {
    if (lower.includes(term)) score += 1
  }
  return score
}

/** Pick the passages most relevant to the research terms. */
function selectExcerpts(text, terms, maxChars) {
  const blocks = passageBlocks(text)
  const scored = blocks
    .map((block, index) => ({ block, index, score: scoreText(block, terms) }))
    .filter(entry => entry.block.length >= 80 && !looksLikeNavigation(entry.block))
  scored.sort((left, right) => right.score - left.score || left.index - right.index)
  const topScore = scored[0]?.score ?? 0
  const chosen = []
  let budget = maxChars
  for (const entry of scored) {
    if (chosen.length >= 3 || budget <= 200) break
    // A later passage must carry real signal, not one incidental term; this is
    // what keeps related-article sidebars out of a citation's excerpt.
    const threshold = chosen.length === 0 ? 1 : Math.max(2, Math.round(topScore * 0.35))
    if (entry.score < threshold) continue
    const excerpt = entry.block.length <= budget ? entry.block : `${entry.block.slice(0, Math.max(0, budget - 1)).trimEnd()}…`
    if (excerpt.length < 80) continue
    chosen.push(excerpt)
    budget -= excerpt.length
  }
  if (chosen.length === 0) {
    // Nothing matched the terms; keep the opening prose so the model can judge.
    for (const block of blocks) {
      if (block.length < 200 || looksLikeNavigation(block)) continue
      const excerpt = block.length <= maxChars ? block : `${block.slice(0, maxChars - 1).trimEnd()}…`
      chosen.push(excerpt)
      break
    }
  }
  return chosen
}

/** Render a `YYYY-MM-DD` date for a provider-supplied timestamp. */
function dateOnly(value) {
  if (typeof value !== 'string' || value.length === 0) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : date.toISOString().slice(0, 10)
}

/** Escape a markdown link title. */
function escapeLinkTitle(value) {
  return String(value).replace(/([\\[\]]+)/g, '\\$1')
}

/** Format one source heading line. */
function sourceHeading(source) {
  const date = dateOnly(source.publishedAt)
  return `[${source.id}] ${source.title || hostnameOf(source.url) || source.url}${date ? ` — ${date}` : ''}`
}

/** Word count that treats CJK characters as words. */
function wordCount(markdown) {
  const plain = String(markdown)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  const cjk = (plain.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) ?? []).length
  const latin = plain
    .replace(/[\u3400-\u4dbf\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter(token => /[\p{L}\p{N}]/u.test(token)).length
  return cjk + latin
}

/** Remove fenced code so citations inside a code sample do not count. */
function stripFencedCode(markdown) {
  return String(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
}

/** Extract every `[S#]` citation in a document. */
function citedSourceIds(markdown) {
  const ids = []
  const seen = new Set()
  for (const match of String(markdown).matchAll(/\[([^\]]+)\]/g)) {
    for (const part of match[1].split(/[,;]/)) {
      const parsed = /^\s*S(\d+)\s*$/.exec(part)
      if (parsed === null) continue
      const id = `S${Number(parsed[1])}`
      if (!seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    }
  }
  return ids
}

/** Remove a trailing hand-written references section. */
function stripTrailingReferences(markdown) {
  const heading = /(^|\n)#{2,3}\s*(references|sources|bibliography|works cited|further reading|参考文献|参考来源|参考资料|引用来源)\s*(\n|$)/gi
  let match
  let cut = -1
  while ((match = heading.exec(markdown)) !== null) {
    // Only cut a section that actually reads as a citation list; a mid-report
    // "Sources" discussion must survive.
    const after = markdown.slice(match.index + match[0].length).trim()
    if (after.length === 0) {
      cut = match.index
      continue
    }
    const lines = after.split('\n').map(line => line.trim()).filter(line => line.length > 0)
    if (lines.length === 0) {
      cut = match.index
      continue
    }
    const referenceLike = lines.filter(line =>
      /^(?:[-*+]|\d+[.)])\s+/.test(line)
      || /\[S\d+\]/.test(line)
      || /\]\(<?https?:\/\//.test(line)).length
    const nearEnd = match.index > markdown.length * 0.5
    // An end-of-report bibliography may be prose entries rather than a list.
    if (referenceLike >= Math.ceil(lines.length * 0.6)
      || (nearEnd && lines.length >= 2 && !after.includes('\n## '))) cut = match.index
  }
  if (cut === -1) return markdown
  return markdown.slice(0, cut).trimEnd()
}

/** Build the canonical report markdown with its linked reference list. */
function buildReport(run, title, body, citedIds) {
  const sources = new Map(run.sources.map(source => [source.id, source]))
  const ordered = [...new Set(citedIds)].sort((left, right) => Number(left.slice(1)) - Number(right.slice(1)))
  const cleaned = stripTrailingReferences(body)
  const withoutTitle = cleaned.replace(/^\s*#\s+[^\n]*\n+/, '').trim()
  const words = wordCount(withoutTitle)
  const chinese = (withoutTitle.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) ?? []).length >= 40
  const reportLabel = chinese ? '深度研究报告' : 'Deep research report'
  const citedLabel = chinese ? '个引用来源' : 'sources cited'
  const wordsLabel = chinese ? '字' : 'words'
  const topicLabel = chinese ? '主题' : 'Topic'
  const depthLabel = chinese ? '深度' : 'Depth'
  const referencesLabel = chinese ? '参考来源' : 'References'
  const lines = [
    `# ${title}`,
    '',
    `> **${reportLabel}** · ${dateOnly(run.createdAt) || new Date().toISOString().slice(0, 10)} · ${ordered.length} ${citedLabel} · ~${words.toLocaleString('en-US')} ${wordsLabel}`,
    `> ${topicLabel}: ${String(run.topic).replace(/\s+/g, ' ')} · ${depthLabel}: ${run.depth} · Run: ${run.id}`,
    '',
    withoutTitle,
    '',
    `## ${referencesLabel}`,
    '',
  ]
  ordered.forEach((id, index) => {
    const source = sources.get(id)
    if (source === undefined) return
    const date = dateOnly(source.publishedAt)
    lines.push(`${index + 1}. [${id}] [${escapeLinkTitle(source.title || source.url)}](<${source.url}>)${date ? ` — ${date}` : ''}`)
  })
  lines.push('')
  return {
    markdown: lines.join('\n'),
    words,
    preview: withoutTitle.replace(/\s+/g, ' ').trim(),
  }
}

/** Refresh `research/index.md` from the run directories. */
async function refreshIndex(root) {
  const entries = await readdir(root, { withFileTypes: true })
  const reports = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    try {
      const run = await readJson(path.join(root, entry.name, 'run.json'))
      if (run?.status !== 'saved' || typeof run.reportPath !== 'string') continue
      reports.push({
        id: run.id,
        title: run.title || run.topic || run.id,
        createdAt: run.createdAt || '',
        sources: Array.isArray(run.sources) ? run.sources.length : 0,
        words: run.wordCount || 0,
      })
    } catch {
      // Ignore directories without a readable run file.
    }
  }
  reports.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
  const lines = ['# Research reports', '']
  if (reports.length === 0) {
    lines.push('_No reports yet._', '')
  } else {
    for (const report of reports) {
      const date = dateOnly(report.createdAt)
      lines.push(`- ${date} — [${escapeLinkTitle(report.title)}](${report.id}/report.md) — ${report.sources} sources, ~${Number(report.words).toLocaleString('en-US')} words`)
    }
    lines.push('')
  }
  await writeText(path.join(root, 'index.md'), lines.join('\n'))
}

/** Convert a thrown value into a short reason. */
function reasonOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Render an absolute path relative to the session workspace with forward slashes. */
function displayPath(fromDirectory, absolutePath) {
  return path.relative(fromDirectory, absolutePath).split(path.sep).join('/')
}

/** Format the dossier returned by research_gather. */
function formatDossier(run, fetched, skipped, failed, pagesDisplay) {
  const totalDomains = new Set(run.sources.map(source => source.domain)).size
  const lines = [
    `Deep research · ${run.topic} · depth=${run.depth}`,
    `Run \`${run.id}\` · ${run.sources.length} sources fetched across ${totalDomains} domains`,
    '',
    `## New sources (${fetched.length})`,
    '',
  ]
  for (const source of fetched) {
    lines.push(`### [${source.id}] ${source.title || hostnameOf(source.url) || source.url}`)
    lines.push(`${source.url}${source.publishedAt ? ` · ${dateOnly(source.publishedAt)}` : ''}`)
    lines.push('')
    for (const excerpt of source.excerpts) {
      lines.push(`> ${excerpt.replace(/\n+/g, ' ').trim()}`)
      lines.push('')
    }
    lines.push(`Full text (if you need more): \`${pagesDisplay}/${source.id}.txt\``)
    lines.push('')
  }
  if (fetched.length === 0) {
    lines.push('_No new pages were fetched in this call._', '')
  }
  if (failed.length > 0) {
    lines.push(`## Fetch failures (${failed.length})`, '')
    for (const failure of failed.slice(0, 8)) {
      lines.push(`- ${failure.url} — ${failure.reason}`)
    }
    lines.push('')
  }
  if (skipped.length > 0) {
    lines.push(`## Search hits not fetched (${skipped.length}) — use web_fetch yourself if one is essential`, '')
    for (const candidate of skipped.slice(0, 10)) {
      lines.push(`- ${candidate.title || hostnameOf(candidate.url) || candidate.url} — ${candidate.url}`)
    }
    lines.push('')
  }
  if (run.sources.length > 0) {
    lines.push('## Source map so far', '')
    for (const source of run.sources) lines.push(`- ${sourceHeading(source)} — ${source.url}`)
    lines.push('')
  }
  const cited = new Set()
  for (const source of run.sources) cited.add(source.id)
  lines.push('## Next step', '')
  if (fetched.length === 0) {
    lines.push('No page text was extracted in this round. Do not repeat these URLs: run another research_gather with different queries and different domains (official statistics, regulators, papers, local outlets), or call web_fetch directly on a hit listed above.')
  } else if (run.sources.length < DEPTHS[run.depth].targetSources) {
    lines.push(`You have ${run.sources.length}/${DEPTHS[run.depth].targetSources} target sources. Run another research_gather round with different angles (not rephrased versions of the same query), then write the report and call research_save.`)
  } else {
    lines.push(`Source target reached (${run.sources.length}/${DEPTHS[run.depth].targetSources}). Cross-check the key claims, then write the full report and call research_save. Cite only ${[...cited].slice(0, 3).join(', ')}, … — never a source that is not in the source map.`)
  }
  const text = lines.join('\n')
  return text.length <= DOSSIER_MAX_CHARS ? text : `${text.slice(0, DOSSIER_MAX_CHARS - 1)}…`
}

/** Fetch one page through the web seam and return its readable text. */
async function fetchPage(ctx, url, signal) {
  const result = await ctx.web.fetch({ url }, signal)
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw new Error(`HTTP ${result.statusCode}`)
  }
  const body = result.body
  let text = ''
  if (body?.kind === 'html') text = htmlToText(body.content)
  else if (body?.kind === 'text') text = String(body.content)
  if (text.trim().length < 160) throw new Error('no readable text after extraction')
  return { finalUrl: normalizeUrl(result.url), text, truncated: result.truncated === true }
}

/** Search all queries and merge the hits into ranked candidates. */
async function searchCandidates(ctx, queries, run, settings, terms, llmProvider, signal) {
  const known = new Set([...run.sources.map(source => source.url), ...run.attemptedUrls])
  const failures = []
  const route = llmProvider === undefined ? {} : { llmProvider }
  const results = await Promise.allSettled(queries.map(query => ctx.web.search({ query, maxResults: settings.searchMaxResults, ...route }, signal)))
  const candidates = new Map()
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failures.push({ query: queries[index], reason: reasonOf(result.reason) })
      return
    }
    for (const hit of result.value.sources ?? []) {
      const url = normalizeUrl(hit.url)
      if (known.has(url) || !isFetchable(url)) continue
      const host = hostnameOf(url)
      const existing = candidates.get(url) ?? {
        url,
        host,
        title: cleanTitle(hit.title),
        snippet: typeof hit.snippet === 'string' ? hit.snippet.replace(/\s+/g, ' ').trim() : '',
        publishedAt: typeof hit.publishedAt === 'string' ? hit.publishedAt : '',
        hits: 0,
        score: 0,
      }
      existing.hits += 1
      existing.score += 1
      if (existing.title.length === 0 && typeof hit.title === 'string') existing.title = cleanTitle(hit.title)
      if (existing.snippet.length === 0 && typeof hit.snippet === 'string') existing.snippet = hit.snippet.replace(/\s+/g, ' ').trim()
      if (existing.publishedAt.length === 0 && typeof hit.publishedAt === 'string') existing.publishedAt = hit.publishedAt
      candidates.set(url, existing)
    }
  })
  const ranked = [...candidates.values()].map(candidate => {
    let score = candidate.score
    score += 0.35 * scoreText(`${candidate.title} ${candidate.snippet}`, terms)
    if (HIGH_SIGNAL_HOSTS.some(suffix => candidate.host.endsWith(suffix))) score += 1.5
    if (LOW_SIGNAL_HOSTS.has(candidate.host)) score -= 1.5
    if (isIndexLike(candidate.url, candidate.title)) score -= 3
    return { ...candidate, score }
  })
  ranked.sort((left, right) => right.score - left.score || right.hits - left.hits)
  return { ranked, failures }
}

/** Choose a diverse set of pages, limiting repeats of one host. */
function choosePages(ranked, limit) {
  const chosen = []
  const perHost = new Map()
  for (const candidate of ranked) {
    if (chosen.length >= limit) break
    const count = perHost.get(candidate.host) ?? 0
    if (count >= 1) continue
    perHost.set(candidate.host, count + 1)
    chosen.push(candidate)
  }
  for (const candidate of ranked) {
    if (chosen.length >= limit) break
    if (chosen.includes(candidate)) continue
    const count = perHost.get(candidate.host) ?? 0
    if (count >= 2) continue
    perHost.set(candidate.host, count + 1)
    chosen.push(candidate)
  }
  return chosen
}

/** Run a bounded worker pool over items. */
async function runPool(items, concurrency, worker) {
  let cursor = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

/** Resolve a bounded default for one gather call. */
function gatherDefaults(run, settings) {
  const depth = DEPTHS[run.depth] ?? DEPTHS.standard
  return {
    maxPages: Math.min(settings.maxPagesPerCall, depth.maxPagesPerCall),
    perPageChars: Math.min(settings.perPageChars, depth.perPageChars),
  }
}

/** Build the `research_start` tool definition. */
function startTool(ctx, settings) {
  return {
    name: 'research_start',
    description: 'Create a deep-research run for a topic. Returns the run id, a depth budget, recommended research angles, an outline, and the report path. Call this before research_gather/research_save.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', description: 'The research question or topic in one or two sentences.' },
        depth: { type: 'string', enum: ['quick', 'standard', 'deep'], description: 'Research budget. Defaults to standard.' },
        questions: { type: 'array', items: { type: 'string' }, description: 'Optional specific questions the report must answer.' },
        language: { type: 'string', description: 'Language for the final report, e.g. "English" or "Chinese". Defaults to the language of the topic.' },
      },
      required: ['topic'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          researchId: { type: 'string' },
          reportPath: { type: 'string' },
          depth: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['researchId', 'reportPath', 'depth', 'text'],
      },
      render(_args, value) {
        return [{ type: 'text', text: value.text }]
      },
    },
    timeoutMs: 30_000,
    presentCall(args) {
      const topic = args && typeof args.topic === 'string' ? args.topic : 'topic'
      const depth = args && typeof args.depth === 'string' ? args.depth : 'standard'
      return { card: 'generic', kind: 'search', title: `Start deep research: ${topic}`, rawInput: depth }
    },
    async execute(args, exec) {
      const topic = args && typeof args.topic === 'string' ? args.topic.trim() : ''
      if (topic.length < 3) throw new Error('topic must be a non-empty research question')
      if (topic.length > 2_000) throw new Error('topic must be at most 2000 characters')
      const depth = args && DEPTHS[args.depth] !== undefined ? args.depth : 'standard'
      const questions = args && Array.isArray(args.questions)
        ? args.questions.filter(question => typeof question === 'string' && question.trim().length > 0).map(question => question.trim()).slice(0, 12)
        : []
      const language = args && typeof args.language === 'string' && args.language.trim().length > 0
        ? args.language.trim()
        : 'the language of the topic and the user request'
      const root = reportRoot(settings, exec, ctx)
      await ensureDirectory(root)
      const { run, paths } = await createRun(root, { topic, depth, language, questions })
      const preset = DEPTHS[depth]
      const reportDisplay = displayPath(sessionDirectory(ctx, exec), paths.reportFile)
      const text = [
        `Deep research run created: \`${run.id}\``,
        `Topic: ${topic}`,
        `Depth: ${preset.label} (${preset.minutes}) · target ${preset.targetSources}+ sources · at least ${preset.minSources} cited sources · ≥ ${preset.minWords} words`,
        `Report path: \`${reportDisplay}\``,
        '',
        '## Recommended angles',
        ...preset.angles.map((angle, index) => `${index + 1}. ${angle}`),
        ...(questions.length > 0 ? ['', '## Questions the report must answer', ...questions.map((question, index) => `${index + 1}. ${question}`)] : []),
        '',
        '## Suggested outline',
        '1. Executive summary (5–8 bullets, each a claim with a citation)',
        '2. Background and current state',
        '3. Analysis sections chosen from the angles above (3–6 for standard, 4–8 for deep)',
        '4. Evidence and data (tables or bullets when numbers matter)',
        '5. Conflicts, uncertainty, and limitations',
        '6. What to watch next',
        '',
        '## Next steps',
        `1. Plan ${Math.max(2, preset.angles.length > 4 ? 3 : 2)} distinct search rounds around these angles.`,
        `2. Call research_gather with ${preset.gatherRounds} rounds of focused queries (use different angles, not rephrased duplicates). Read the returned dossier after each round and choose the next queries from the gaps.`,
        '3. Cross-check important claims against a second independent source; prefer primary sources over aggregators.',
        `4. Write the full report in markdown, cite every factual claim with [S#], and call research_save. The report must be at least ${preset.minWords} words and cite at least ${preset.minSources} distinct fetched sources.`,
      ].join('\n')
      return {
        researchId: run.id,
        reportPath: reportDisplay,
        depth,
        text,
      }
    },
  }
}

/** Build the `research_gather` tool definition. */
function gatherTool(ctx, settings) {
  return {
    name: 'research_gather',
    description: 'Run one deep-research gathering round: search several queries, fetch the best pages, extract relevant passages, and number every fetched source as [S1], [S2], …. Returns a dossier with excerpts, full-text paths, fetch failures, and the source map. Call it several times with different angles.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        researchId: { type: 'string', description: 'Run id returned by research_start.' },
        queries: { type: 'array', items: { type: 'string' }, description: '2–6 distinct search queries for this round.' },
        focus: { type: 'string', description: 'Optional emphasis, e.g. "cost curves and manufacturing yield".' },
        maxPages: { type: 'integer', description: 'Optional cap on newly fetched pages in this call.' },
        perPageChars: { type: 'integer', description: 'Optional excerpt budget per source, in characters.' },
      },
      required: ['researchId', 'queries'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          researchId: { type: 'string' },
          text: { type: 'string' },
          stats: {
            type: 'object',
            additionalProperties: false,
            properties: {
              newSources: { type: 'integer' },
              totalSources: { type: 'integer' },
              domains: { type: 'integer' },
              failed: { type: 'integer' },
            },
            required: ['newSources', 'totalSources', 'domains', 'failed'],
          },
        },
        required: ['researchId', 'text', 'stats'],
      },
      render(_args, value) {
        return [{ type: 'text', text: value.text }]
      },
    },
    timeoutMs: settings.gatherTimeoutMs + 5_000,
    presentCall(args) {
      const queries = args && Array.isArray(args.queries)
        ? args.queries.filter(query => typeof query === 'string').join(', ')
        : 'research'
      return { card: 'generic', kind: 'search', title: `Gather sources: ${queries.slice(0, 120)}`, rawInput: queries }
    },
    async execute(args, exec) {
      const researchId = args && typeof args.researchId === 'string' ? args.researchId.trim() : ''
      const rawQueries = args && Array.isArray(args.queries) ? args.queries : []
      const queries = [...new Set(rawQueries
        .filter(query => typeof query === 'string' && query.trim().length > 0)
        .map(query => query.trim().slice(0, 300)))]
      if (queries.length === 0) throw new Error('queries must contain at least one non-empty search query')
      if (queries.length > settings.maxQueriesPerCall) {
        throw new Error(`queries must contain at most ${settings.maxQueriesPerCall} distinct queries per call`)
      }
      const focus = args && typeof args.focus === 'string' ? args.focus.trim() : ''
      const root = reportRoot(settings, exec, ctx)
      const { run, paths } = await loadRun(root, researchId)
      if (run.status === 'saved') throw new Error(`research run "${researchId}" is already saved; start a new run for a new report`)
      const defaults = gatherDefaults(run, settings)
      const maxPages = clamp(positiveInteger(args && args.maxPages, defaults.maxPages), 1, 10)
      const perPageChars = clamp(positiveInteger(args && args.perPageChars, defaults.perPageChars), 300, 6_000)
      const terms = collectTerms(`${run.topic} ${focus} ${queries.join(' ')}`)

      const deadline = new AbortController()
      const timer = setTimeout(() => deadline.abort(new Error('research gathering exceeded its time budget')), settings.gatherTimeoutMs)
      const signal = AbortSignal.any([exec.signal, deadline.signal])
      const llmProvider = exec.agent?.session?.requestContext?.()?.provider
      try {
        const { ranked, failures: searchFailures } = await searchCandidates(ctx, queries, run, settings, terms, llmProvider, signal)
        const chosen = choosePages(ranked, maxPages)
        const skipped = ranked.filter(candidate => !chosen.includes(candidate)).slice(0, 20)
        const fetched = []
        const fetchFailures = []
        await runPool(chosen, settings.fetchConcurrency, async (candidate, index) => {
          signal.throwIfAborted()
          try {
            const page = await fetchPage(ctx, candidate.url, signal)
            if (run.sources.some(source => source.url === page.finalUrl)) {
              fetchFailures.push({ url: candidate.url, reason: 'redirected to an already-fetched page' })
              return
            }
            fetched[index] = { candidate, page }
          } catch (error) {
            fetchFailures.push({ url: candidate.url, reason: reasonOf(error) })
          }
        })

        const newSources = []
        for (const entry of fetched) {
          if (entry === undefined) continue
          const { candidate, page } = entry
          if (run.sources.some(source => source.url === page.finalUrl)) {
            fetchFailures.push({ url: candidate.url, reason: 'redirected to an already-fetched page' })
            continue
          }
          const sourceId = `S${run.sources.length + 1}`
          const fullText = page.text.slice(0, settings.fullTextMaxChars)
          await writeText(path.join(paths.pagesDir, `${sourceId}.txt`), fullText)
          const excerpts = selectExcerpts(fullText, terms, perPageChars)
          if (excerpts.length === 0) {
            fetchFailures.push({ url: candidate.url, reason: 'no relevant passage extracted' })
            continue
          }
          const source = {
            id: sourceId,
            url: page.finalUrl,
            title: cleanTitle(candidate.title || hostnameOf(page.finalUrl)),
            domain: hostnameOf(page.finalUrl),
            publishedAt: candidate.publishedAt,
            fetchedAt: new Date().toISOString(),
            excerpts,
            truncated: page.truncated,
          }
          run.sources.push(source)
          newSources.push(source)
        }

        run.attemptedUrls = [...new Set([...run.attemptedUrls, ...chosen.map(candidate => candidate.url)])]
        run.queries = [...new Set([...run.queries, ...queries])].slice(-80)
        run.failedUrls = [
          ...run.failedUrls,
          ...fetchFailures.map(failure => ({ url: failure.url, reason: failure.reason, at: new Date().toISOString() })),
        ].slice(-120)
        run.updatedAt = new Date().toISOString()
        await writeJson(paths.runFile, run)

        const domains = new Set(run.sources.map(source => source.domain)).size
        const pagesDisplay = displayPath(sessionDirectory(ctx, exec), paths.pagesDir)
        const text = formatDossier(run, newSources, skipped, fetchFailures, pagesDisplay)
        const note = searchFailures.length > 0
          ? `\n\n> ${searchFailures.length} search quer${searchFailures.length === 1 ? 'y' : 'ies'} failed: ${searchFailures.slice(0, 3).map(failure => `${failure.query} (${failure.reason})`).join('; ')}`
          : ''
        return {
          researchId: run.id,
          text: `${text}${note}`,
          stats: {
            newSources: newSources.length,
            totalSources: run.sources.length,
            domains,
            failed: fetchFailures.length,
          },
        }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

/** Build the `research_save` tool definition. */
function saveTool(ctx, settings) {
  return {
    name: 'research_save',
    description: 'Validate and save the final deep-research report for a run. Requires enough distinct [S#] citations to fetched sources and a minimum word count for the run depth; writes report.md with a linked reference list and refreshes the research index.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        researchId: { type: 'string', description: 'Run id returned by research_start.' },
        title: { type: 'string', description: 'Report title (one line, no leading #).' },
        markdown: { type: 'string', description: 'The complete report body in markdown, with [S#] citations and no hand-written reference list.' },
      },
      required: ['researchId', 'title', 'markdown'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          researchId: { type: 'string' },
          reportPath: { type: 'string' },
          relativePath: { type: 'string' },
          title: { type: 'string' },
          wordCount: { type: 'integer' },
          sourceCount: { type: 'integer' },
          citationCount: { type: 'integer' },
          text: { type: 'string' },
        },
        required: ['researchId', 'reportPath', 'relativePath', 'title', 'wordCount', 'sourceCount', 'citationCount', 'text'],
      },
      render(_args, value) {
        return [{ type: 'text', text: value.text }]
      },
    },
    timeoutMs: 30_000,
    presentCall(args) {
      const title = args && typeof args.title === 'string' ? args.title : 'report'
      return { card: 'generic', kind: 'edit', title: `Save research report: ${title}`, rawInput: args && typeof args.researchId === 'string' ? args.researchId : '' }
    },
    async execute(args, exec) {
      const researchId = args && typeof args.researchId === 'string' ? args.researchId.trim() : ''
      const title = args && typeof args.title === 'string' ? args.title.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim() : ''
      const markdown = args && typeof args.markdown === 'string' ? args.markdown : ''
      if (title.length < 3) throw new Error('title must be a non-empty one-line report title')
      if (title.length > 240) throw new Error('title must be at most 240 characters')
      if (markdown.trim().length < 400) throw new Error('markdown is too short to be a complete report; write the full document')
      const root = reportRoot(settings, exec, ctx)
      const { run, paths } = await loadRun(root, researchId)
      const preset = DEPTHS[run.depth] ?? DEPTHS.standard
      const draft = stripFencedCode(stripTrailingReferences(markdown))
      const cited = citedSourceIds(draft)
      const known = new Set(run.sources.map(source => source.id))
      const unknown = cited.filter(id => !known.has(id))
      const words = wordCount(draft)
      const problems = []
      if (unknown.length > 0) problems.push(`cites sources that were never fetched (${unknown.join(', ')}); only use ids from the source map (${[...known].join(', ')})`)
      if (cited.length < preset.minSources) problems.push(`cites ${cited.length} distinct sources but depth=${run.depth} requires at least ${preset.minSources}`)
      if (words < preset.minWords) problems.push(`the report is ~${words} words but depth=${run.depth} requires at least ${preset.minWords}`)
      if (run.sources.length < preset.minSources) problems.push(`the run has only ${run.sources.length} fetched sources; gather more with research_gather (need ${preset.minSources}+)`)
      if (problems.length > 0) {
        throw new Error(`report not saved — ${problems.join('; ')}. Expand the research or the draft, then call research_save again.`)
      }
      const body = buildReport(run, title, markdown, cited)
      const finalWords = body.words
      await writeText(paths.reportFile, body.markdown)
      const reportDisplay = displayPath(sessionDirectory(ctx, exec), paths.reportFile)
      run.status = 'saved'
      run.title = title
      run.updatedAt = new Date().toISOString()
      run.savedAt = run.updatedAt
      run.wordCount = finalWords
      run.citationCount = cited.length
      run.reportPath = `${paths.relativeDir}/report.md`
      await writeJson(paths.runFile, run)
      let indexWarning = ''
      if (settings.reportIndex) {
        try {
          await refreshIndex(root)
        } catch (error) {
          indexWarning = `\n\n> The report was saved, but the research index could not be refreshed: ${reasonOf(error)}`
        }
      }
      const preview = body.preview.slice(0, 700)
      const text = [
        `Report saved: \`${reportDisplay}\` (${finalWords.toLocaleString('en-US')} words, ${cited.length} cited sources).`,
        '',
        `- Title: ${title}`,
        `- Run: ${run.id}`,
        `- Sources fetched: ${run.sources.length} across ${new Set(run.sources.map(source => source.domain)).size} domains`,
        '',
        `Preview: ${preview}${body.preview.length > 700 ? '…' : ''}`,
        '',
        'Reply to the user with a short summary of the findings, the caveats, and this report path. Do not paste the whole report unless asked.',
      ].join('\n')
      return {
        researchId: run.id,
        reportPath: reportDisplay,
        relativePath: reportDisplay,
        title,
        wordCount: finalWords,
        sourceCount: run.sources.length,
        citationCount: cited.length,
        text,
      }
    },
  }
}

/**
 * Register the research tools and the short protocol section. The tools are
 * hidden from a step whose model route cannot search or fetch the web, so an
 * unusable composition never advertises research that cannot run.
 */
export function apply(ctx, config = {}) {
  const settings = resolveSettings(config)

  ctx.systemPrompt.section({
    name: 'tool:deep-research',
    order: 2_250,
    text: ({ scope, toolSet }) => {
      const available = ctx.tools.get('research_start', scope, toolSet) !== undefined
        && ctx.tools.get('research_gather', scope, toolSet) !== undefined
      if (!available) return ''
      return [
        'Deep research: for an open-ended investigation that needs many sources, run the research protocol instead of one-shot web searches.',
        '1. Call research_start with the topic and a depth (quick|standard|deep); it returns the run id, source target, angles, and outline.',
        '2. Plan distinct angles, then call research_gather with 2–6 focused queries per round. Read each dossier, note gaps, and gather again from different angles (never rephrased duplicates). Use web_fetch for an essential source the gatherer skipped.',
        '3. Prefer primary sources and cross-check important claims against a second independent source. Never invent a source, quote, date, or number.',
        '4. Write the full report as markdown and call research_save with the complete text. Cite every factual claim with [S#] ids from the fetched source map. If validation fails, fix the draft or gather more and retry.',
        '5. Call the present tool with the saved report path when that tool is available, then finish with a short chat summary: key findings, caveats, and the report path.',
      ].join('\n')
    },
  })

  const webReady = async ({ modelSelection }) => {
    try {
      const search = await ctx.web.searchReady(modelSelection.provider)
      if (!search) return false
      return await ctx.web.fetchReady(modelSelection.provider)
    } catch {
      return false
    }
  }

  ctx.tools.register(startTool(ctx, settings), { when: webReady })
  ctx.tools.register(gatherTool(ctx, settings), { when: webReady })
  ctx.tools.register(saveTool(ctx, settings))
}
