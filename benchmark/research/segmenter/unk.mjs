// Does dictionary-unknown syllable count rise on erroneous input? (usable as a cheap misspelling signal)
import fs from 'node:fs'
import { segment } from './segment.mjs'
const rows = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const unk = (s) => segment(s).filter((t) => t.kind === 'unk').length
const by = {}
for (const r of rows) {
  if (r.errors.length !== 1) continue
  const k = r.errors[0].subtype
  const s = (by[k] ||= { n: 0, inp: 0, exp: 0, more: 0 })
  const a = unk(r.input), b = unk(r.expected)
  s.n++; s.inp += a; s.exp += b; if (a > b) s.more++
}
for (const [k, s] of Object.entries(by)) console.log(k.padEnd(22), `n=${s.n} unknown-tokens input=${(s.inp / s.n).toFixed(1)} expected=${(s.exp / s.n).toFixed(1)}  input has more unknowns in ${s.more}/${s.n}`)
