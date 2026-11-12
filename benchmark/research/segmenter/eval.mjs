import fs from 'node:fs'
import { segment, assertTiles, loadDict } from './segment.mjs'
const D = '../../data/'
const load = (f, k) => fs.readFileSync(D + f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)[k])
const sets = { gi: load('grammar/bo.jsonl', 'input'), ge: load('grammar/bo.jsonl', 'expected'), ti: load('translation/bo-en.jsonl', 'input') }
const rss = () => Math.round(process.memoryUsage().rss / 1e6)
if (global.gc) global.gc()
const h0 = process.memoryUsage().heapUsed
const m0 = rss()
let t = performance.now()
loadDict()
const loadMs = performance.now() - t
if (global.gc) global.gc()
console.log(`dict load ${loadMs.toFixed(0)}ms heap +${Math.round((process.memoryUsage().heapUsed - h0) / 1e6)}MB rss ${m0}->${rss()}MB`)
const py = JSON.parse(fs.readFileSync('botok_out.json', 'utf8'))
const hasTib = (s) => /[ཀ-ྼ]/.test(s)
for (const mode of ['greedy', 'dp']) {
  const opts = { dp: mode === 'dp' }
  let chars = 0, tilesOK = 0, total = 0, tpE = 0, nE = 0, nM = 0, tpS = 0, nES = 0, nMS = 0, known = 0, sylTok = 0
  const outs = {}
  t = performance.now()
  for (const [k, arr] of Object.entries(sets)) outs[k] = arr.map((s) => { chars += s.length; return segment(s, opts) })
  const el = performance.now() - t
  for (const [k, arr] of Object.entries(sets)) arr.forEach((s, i) => {
    const toks = outs[k][i]
    total++; assertTiles(s, toks); tilesOK++
    const b = py[k][i]
    const mine = new Set(toks.map((x) => x.end)), ref = new Set(b.map((x) => x[2]))
    nM += mine.size; nE += ref.size; for (const e of mine) if (ref.has(e)) tpE++
    const ms = new Set(toks.filter((x) => x.isWord).map((x) => x.start + ':' + x.end))
    const rs = new Set(b.filter((x) => hasTib(x[0])).map((x) => x[1] + ':' + (x[2] - (x[0].length - x[0].trimEnd().length))))
    nMS += ms.size; nES += rs.size; for (const e of ms) if (rs.has(e)) tpS++
    for (const x of toks) if (x.isWord) { sylTok++; if (x.known) known++ }
  })
  console.log(`[${mode}] tiled ${tilesOK}/${total} strings; ${chars} chars ${el.toFixed(0)}ms => ${(el / chars * 1000).toFixed(2)} ms/1000chars; boundary F1 vs botok ${(2 * tpE / (nE + nM)).toFixed(4)}; word-span F1 ${(2 * tpS / (nES + nMS)).toFixed(4)}; known-token share ${(known / sylTok * 100).toFixed(1)}%; rss ${rss()}MB`)
  if (mode === 'greedy') fs.writeFileSync('own_out.json', JSON.stringify(outs))
}
