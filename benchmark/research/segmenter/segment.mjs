// Pure-JS Tibetan word segmenter: dictionary DP over tsheg-delimited syllables.
// segment(text) -> [{text,start,end,isWord,known,kind}] ; tokens ALWAYS tile the input exactly.
// isWord = token holds Tibetan letters (a dictionary word or an unknown syllable); known = dictionary hit.
import fs from 'node:fs'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const DICT_PATH = fileURLToPath(new URL('./dict.txt.gz', import.meta.url))
const MAX_SYL = 6
let DICT = null // Map word -> freq

export function loadDict(path = DICT_PATH) {
  const m = new Map()
  for (const line of zlib.gunzipSync(fs.readFileSync(path)).toString('utf8').split('\n')) {
    const t = line.indexOf('\t')
    m.set(t < 0 ? line : line.slice(0, t), t < 0 ? 0 : +line.slice(t + 1))
  }
  return (DICT = m)
}

// char classes (by code point; Tibetan block U+0F00-0FFF)
const TSHEG = (c) => c === 0x0f0b || c === 0x0f0c
const isLetter = (c) =>
  (c >= 0x0f40 && c <= 0x0fbc) || c === 0x0f00 || (c >= 0x0f18 && c <= 0x0f19) ||
  c === 0x0f35 || c === 0x0f37 || c === 0x0f39 || (c >= 0x0f71 && c <= 0x0f84) || (c >= 0x0f86 && c <= 0x0f8f)
const isDigit = (c) => c >= 0x0f20 && c <= 0x0f33
const isSpace = (c) => c === 0x20 || (c >= 0x09 && c <= 0x0d) || c === 0xa0 || c === 0x3000 || c === 0x200b || c === 0xfeff || (c >= 0x2000 && c <= 0x200a)
const isTibOther = (c) => c >= 0x0f00 && c <= 0x0fff // punctuation/marks/shad/anything else in block

// fused particles (འི ས ར འམ འང འོ ...) : try stripping from the last syllable of a candidate word
const SUFFIXES = ['འིའོ', 'འིའམ', 'འིའང', 'འི', 'འོ', 'འམ', 'འང', 'ར', 'ས']

function lookup(dict, cores, i, k) {
  const last = cores[i + k - 1]
  const head = k > 1 ? cores.slice(i, i + k - 1).join('་') + '་' : ''
  let f = dict.get(head + last)
  if (f !== undefined) return f + 1
  for (const sfx of SUFFIXES) {
    if (last.length > sfx.length && last.endsWith(sfx)) {
      const stem = last.slice(0, -sfx.length)
      f = dict.get(head + stem)
      if (f === undefined && (sfx === 'ས' || sfx === 'ར')) f = dict.get(head + stem + 'འ')
      if (f !== undefined) return f + 1
    }
  }
  return undefined
}

const tok = (syls, i, k, known) => ({ text: null, start: syls[i].s, end: syls[i + k - 1].e, isWord: true, known, kind: known ? 'word' : 'unk' })

const DAGDRA = new Set(['པ', 'པོ', 'བ', 'བོ'])

function mergeDagdra(syls, start, out) {
  // botok MergeDagdra: a standalone པ/པོ/བ/བོ syllable is glued to the preceding word token of the same chunk
  for (let x = out.length - 1; x > start; x--) {
    const t = out[x]
    if (t.end - t.start <= 3 && DAGDRA.has(syls.find((q) => q.s === t.start)?.core ?? '') && t.start === out[x - 1].end && x - 1 >= start) {
      const p = out[x - 1]
      out.splice(x - 1, 2, { text: null, start: p.start, end: t.end, isWord: true, known: true, kind: 'word' })
    }
  }
}

function segmentChunk(dict, syls, out, greedy) {
  const start = out.length
  segmentChunk0(dict, syls, out, greedy)
  mergeDagdra(syls, start, out)
}

function segmentChunk0(dict, syls, out, greedy) {
  // syls: contiguous syllables [{s,e,core}]. DP maximizing sum(k^2) over known spans (greedy = longest match).
  const n = syls.length
  const cores = syls.map((x) => x.core.normalize('NFC'))
  const found = new Array(n)
  for (let i = 0; i < n; i++) {
    const lst = []
    for (let k = Math.min(MAX_SYL, n - i); k >= 1; k--) {
      const f = lookup(dict, cores, i, k)
      if (f !== undefined) {
        lst.push([k, k * k + Math.min(Math.log10(f + 1), 8) * 0.01])
        if (greedy) break
      }
    }
    found[i] = lst
  }
  if (greedy) {
    for (let i = 0; i < n;) {
      const k = found[i].length ? found[i][0][0] : 1
      out.push(tok(syls, i, k, found[i].length > 0))
      i += k
    }
    return
  }
  const best = new Float64Array(n + 1).fill(-Infinity)
  const back = new Int32Array(n + 1)
  const known = new Uint8Array(n + 1)
  best[0] = 0
  for (let i = 0; i < n; i++) {
    if (best[i] > best[i + 1]) { best[i + 1] = best[i]; back[i + 1] = 1; known[i + 1] = 0 }
    for (const [k, sc] of found[i]) {
      const v = best[i] + sc
      if (v > best[i + k] + 1e-9) { best[i + k] = v; back[i + k] = k; known[i + k] = 1 }
    }
  }
  const spans = []
  for (let j = n; j > 0;) { const k = back[j]; spans.push([j - k, k, known[j]]); j -= k }
  for (let x = spans.length - 1; x >= 0; x--) out.push(tok(syls, spans[x][0], spans[x][1], spans[x][2] === 1))
}

const classOf = (d) =>
  isSpace(d) ? 'space' : isDigit(d) ? 'num' : isLetter(d) ? 'L' : isTibOther(d) || TSHEG(d) ? 'punct' : 'other'

export function segment(text, opts = {}) {
  const dict = DICT || loadDict()
  const out = []
  const N = text.length
  let i = 0
  let chunk = []
  const flush = () => { if (chunk.length) { segmentChunk(dict, chunk, out, !opts.dp); chunk = [] } }
  while (i < N) {
    const c = text.codePointAt(i)
    if (isLetter(c)) {
      let j = i
      while (j < N && isLetter(text.codePointAt(j))) j++
      const coreEnd = j
      while (j < N && TSHEG(text.charCodeAt(j))) j++ // trailing tsheg(s) belong to the syllable
      if (chunk.length && chunk[chunk.length - 1].e !== i) flush()
      chunk.push({ s: i, e: j, core: text.slice(i, coreEnd) })
      if (j === coreEnd) flush() // no tsheg => word chunk ends here
      i = j
      continue
    }
    flush()
    const cls = classOf(c)
    let j = i + (c > 0xffff ? 2 : 1)
    while (j < N) {
      const d = text.codePointAt(j)
      if (classOf(d) !== cls) break
      j += d > 0xffff ? 2 : 1
    }
    out.push({ text: null, start: i, end: j, isWord: false, known: false, kind: cls })
    i = j
  }
  flush()
  out.sort((a, b) => a.start - b.start)
  for (const t of out) t.text = text.slice(t.start, t.end)
  return out
}

export function assertTiles(text, toks) {
  let p = 0
  for (const t of toks) {
    if (t.start !== p || t.end <= t.start || t.text !== text.slice(t.start, t.end)) throw new Error(`gap/overlap at ${p}`)
    p = t.end
  }
  if (p !== text.length) throw new Error('short tiling')
}
