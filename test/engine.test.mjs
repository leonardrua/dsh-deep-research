import { apply } from '../index.js'
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const workdir = await mkdtemp(path.join(tmpdir(), 'deep-research-test-'))
const tools = new Map()
const sections = []
const queryLog = []
const fetchLog = []

function makePage(topic, index) {
  const host = `source${index}.example.org`
  const url = `https://${host}/article-${index}`
  const title = `Solid-state batteries analysis ${index}`
  return {
    url,
    title,
    publishedAt: `2026-0${(index % 9) + 1}-1${index % 9}T00:00:00Z`,
    html: `<html><head><style>.x{}</style></head><body><nav>menu</nav>
      <h1>${title}</h1>
      <p>Solid-state batteries are moving from laboratory demonstrations toward commercial production. Manufacturing yield, sulfide electrolyte cost, and lithium metal anode stability remain the central constraints for every manufacturer in this market.</p>
      <p>Pilot lines announced in 2025 target small volumes for consumer devices before automotive qualification. Analysts expect the first automotive-grade cells between 2027 and 2030, depending on the maturity of the manufacturing process and the cost of the electrolyte supply chain.</p>
      <p>Critics note that the published energy density figures come from coin cells rather than large-format cells, so the gap to production reality remains wide. Independent testing and standardized reporting are still missing from most announcements.</p>
      <p>Policy support in Japan, Korea, and China funds pilot manufacturing. The European Union's battery regulation adds reporting and recycling requirements that may favor designs with easier disassembly.</p>
    </body></html>`,
  }
}

const pages = new Map()
for (let i = 1; i <= 24; i += 1) {
  const page = makePage('solid-state batteries', i)
  pages.set(page.url, page)
}

const ctx = {
  tools: {
    register(definition) { tools.set(definition.name, definition); return () => {} },
    get() { return undefined },
  },
  systemPrompt: {
    section(value) { sections.push(value); return () => {} },
  },
  web: {
    async searchReady() { return true },
    async fetchReady() { return true },
    async search({ query, maxResults }, signal) {
      signal?.throwIfAborted?.()
      queryLog.push(query)
      const offset = queryLog.length * 3
      const sources = []
      for (let i = 0; i < maxResults; i += 1) {
        const page = pages.get(`https://source${((offset + i) % 24) + 1}.example.org/article-${((offset + i) % 24) + 1}`)
        if (page) sources.push({ url: page.url, title: page.title, publishedAt: page.publishedAt, snippet: 'solid-state battery manufacturing and cost analysis' })
      }
      return { sources, truncated: false }
    },
    async fetch({ url }, signal) {
      signal?.throwIfAborted?.()
      fetchLog.push(url)
      const page = pages.get(url)
      if (!page) throw new Error('not found')
      return { url, statusCode: 200, body: { kind: 'html', content: page.html }, truncated: false }
    },
  },
  get() { return undefined },
}

apply(ctx, { reportDir: path.join(workdir, 'research') })

const exec = { signal: new AbortController().signal, agent: { session: { header: { cwd: workdir }, requestContext: () => undefined } } }
console.log('registered tools:', [...tools.keys()])
console.log('sections:', sections.map(section => section.name))

const start = await tools.get('research_start').execute({ topic: 'State of solid-state battery commercialization', depth: 'standard', questions: ['When will automotive cells ship?'] }, exec)
console.log('\n--- start ---\n', start.text.slice(0, 500))
console.log('researchId:', start.researchId)

// A non-Latin topic must still produce a valid ASCII run id.
const zhStart = await tools.get('research_start').execute({ topic: '2026 年固态电池商业化的真实现状与瓶颈', depth: 'quick' }, exec)
console.log('zh run id:', zhStart.researchId, 'ascii-safe:', /^[a-z0-9-]+$/.test(zhStart.researchId))

const g1 = await tools.get('research_gather').execute({ researchId: start.researchId, queries: ['solid state battery commercialization 2026', 'solid state battery manufacturing yield'], focus: 'manufacturing cost' }, exec)
console.log('\n--- gather 1 ---\n', g1.text.slice(0, 1200))
console.log('stats:', g1.stats)

const g2 = await tools.get('research_gather').execute({ researchId: start.researchId, queries: ['lithium metal anode stability production', 'solid state battery policy funding', 'solid state battery critical analysis'], focus: 'independent testing' }, exec)
console.log('\n--- gather 2 stats:', g2.stats)

const runFile = path.join(workdir, 'research', start.researchId, 'run.json')
const run = JSON.parse(await readFile(runFile, 'utf8'))
console.log('fetched sources:', run.sources.length, 'domains:', new Set(run.sources.map(s => s.domain)).size)

const citations = run.sources.map(source => `[${source.id}]`).join(' ')
const body = [
  '# ignored hand-written title',
  '',
  '## Executive summary',
  `Solid-state batteries are moving toward commercialization but manufacturing yield and cost remain binding constraints ${citations}.`,
  '',
  '## Analysis',
  Array.from({ length: 90 }, (_, index) => `Paragraph ${index} explains the market and technology context with evidence from the gathered corpus.`).join(' '),
  citations,
  '',
  '## References',
  '1. hand written list to be stripped',
].join('\n')
const saved = await tools.get('research_save').execute({ researchId: start.researchId, title: 'Solid-state batteries: commercialization outlook', markdown: body }, exec)
console.log('\n--- save ---\n', saved.text)

const report = await readFile(path.join(workdir, 'research', start.researchId, 'report.md'), 'utf8')
console.log('\n--- report head ---\n', report.slice(0, 900))
console.log('\n--- report tail ---\n', report.slice(-700))
console.log('\nindex.md:\n', await readFile(path.join(workdir, 'research', 'index.md'), 'utf8'))
console.log('run status:', JSON.parse(await readFile(runFile, 'utf8')).status)
console.log('report files:', await readdir(path.join(workdir, 'research', start.researchId)))

// Negative check: saving too little should fail.
const start2 = await tools.get('research_start').execute({ topic: 'Second topic', depth: 'standard' }, exec)
const g3 = await tools.get('research_gather').execute({ researchId: start2.researchId, queries: ['second topic analysis'] }, exec)
try {
  await tools.get('research_save').execute({ researchId: start2.researchId, title: 'Too short', markdown: `# Too short\n\nOnly one source [S1].` }, exec)
  console.log('ERROR: expected save failure')
} catch (error) {
  console.log('\nexpected save failure:', String(error.message).slice(0, 240))
}

await rm(workdir, { recursive: true, force: true })
console.log('\nworkdir cleaned:', workdir)
