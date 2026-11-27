// Downloads the Ministry of Transport's official theory question bank from data.gov.il
// (Hebrew, Arabic, Russian) and writes one compact JSON per language to public/theory/.
// Usage: node scripts/sync-theory.mjs
import { mkdir, writeFile } from 'node:fs/promises'

const RESOURCES = {
  he: 'bf7cb748-f220-474b-a4d5-2d59f93db28d', // tqhe
  ar: 'fe998a65-83a3-45e5-b4b7-3e0ce86ae072', // tqar
  ru: 'ca264280-1669-45ce-a96f-a4c9ed71e812', // tqru
}
const API = 'https://data.gov.il/api/3/action/datastore_search'

async function fetchAll(resourceId) {
  const out = []
  for (let offset = 0; ; offset += 500) {
    const url = `${API}?resource_id=${resourceId}&limit=500&offset=${offset}`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    const { result } = await res.json()
    out.push(...result.records)
    if (out.length >= result.total || !result.records.length) return out
  }
}

const strip = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

export function parseRecord(r) {
  const head = String(r.title2 ?? '').trim()
  const m = head.match(/^(\d+)\.\s*(.*)$/s)
  if (!m) return null
  const id = Number(m[1])
  const html = String(r.description4 ?? '')
  const items = [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => x[1])
  const answers = items.map(strip)
  const correct = items.findIndex((x) => /id="correctAnswer/.test(x))
  if (answers.length < 2 || correct < 0) return null
  const img = html.match(/<img[^>]*src=["']?([^"'\s>]+)/)?.[1] ?? null
  // The source writes some class letters in Cyrillic (В for B, С for C…), so fold look-alikes to Latin.
  const LATIN = { А: 'A', В: 'B', С: 'C', Е: 'E' }
  // Class tags live in the trailing float-left span; Russian answers use «» as quotes too.
  const tagSpan = html.match(/float:\s*(?:left|right);?["']?>([\s\S]*?)<\/span>/)?.[1] ?? ''
  const cats = [...tagSpan.matchAll(/«\s*([^»\s]+)\s*»/g)].map((x) => x[1].replace(/[АВСЕ]/g, (ch) => LATIN[ch]))
  return { id, q: strip(m[2]), a: answers, c: correct, img, cats: [...new Set(cats)], topic: String(r.category ?? '').trim() || null }
}

async function main() {
  await mkdir(new URL('../public/theory/', import.meta.url), { recursive: true })
  for (const [lang, id] of Object.entries(RESOURCES)) {
    const rows = await fetchAll(id)
    const qs = rows.map(parseRecord).filter(Boolean).sort((a, b) => a.id - b.id)
    const file = new URL(`../public/theory/${lang}.json`, import.meta.url)
    await writeFile(file, JSON.stringify({ source: `data.gov.il resource ${id}`, synced: new Date().toISOString().slice(0, 10), questions: qs }))
    const cats = {}
    for (const q of qs) for (const c of q.cats) cats[c] = (cats[c] ?? 0) + 1
    console.log(lang, rows.length, 'rows →', qs.length, 'questions', JSON.stringify(cats))
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
