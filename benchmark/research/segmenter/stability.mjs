// How stable is segmentation around errors? Diff tokens(input) vs tokens(expected) and compare with the oracle
// error spans (errors[].wrong located in input / errors[].right in expected).
import fs from 'node:fs'
import { segment } from './segment.mjs'
const rows = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const bj = JSON.parse(fs.readFileSync('botokjs_out.json', 'utf8'))
const hasTib = (s) => /[ཀ-ྼ]/.test(s)
const toks = { own: (r, i) => segment(r.input).filter(x => x.isWord).map(x => [x.text, x.start, x.end]), botok: (r, i) => bj.gi[i].filter(x => hasTib(x[0])) }
const toksE = { own: (r, i) => segment(r.expected).filter(x => x.isWord).map(x => [x.text, x.start, x.end]), botok: (r, i) => bj.ge[i].filter(x => hasTib(x[0])) }
const syl = (s) => s.split(/[་\s།]+/).filter(Boolean).map((x, i) => x)
function lcsChanged(a, b) { // returns indexes in a (input side) not in LCS
  const n = a.length, m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const ch = new Set(); let i = 0, j = 0
  while (i < n && j < m) { if (a[i] === b[j]) { i++; j++ } else if (dp[i + 1][j] >= dp[i][j + 1]) { ch.add(i++) } else j++ }
  while (i < n) ch.add(i++)
  return ch
}
const norm = (t) => t.replace(/་$/, '')
const res = {}
for (const name of ['own', 'botok', 'syllable']) {
  const st = {}
  rows.forEach((r, i) => {
    if (!r.errors.length) return
    let A, B
    if (name === 'syllable') { A = r.input.split(/[་\s།]+/).filter(Boolean).map((t, k) => [t, 0, 0]); B = r.expected.split(/[་\s།]+/).filter(Boolean).map((t) => [t, 0, 0]) }
    else { A = toks[name](r, i); B = toksE[name](r, i) }
    const ch = lcsChanged(A.map(x => norm(x[0])), B.map(x => norm(x[0])))
    const sub = r.errors.map(e => e.subtype)
    const key = 'ALL'
    const s = (st[key] ||= { items: 0, changed: 0, errors: 0 })
    s.items++; s.changed += ch.size; s.errors += r.errors.length
    // per-subtype for single-error items
    if (r.errors.length === 1) { const s2 = (st[sub[0]] ||= { items: 0, changed: 0, errors: 0 }); s2.items++; s2.changed += ch.size; s2.errors++ }
  })
  res[name] = st
}
console.log('changed input-side tokens per error (ideal ~1; single-error items only per subtype)')
const keys = Object.keys(res.own).filter(k => res.own[k].items && 'changed' in res.own[k])
for (const k of keys) console.log(k.padEnd(22), ['syllable', 'own', 'botok'].map(n => { const s = res[n][k]; return s ? `${n}=${(s.changed / s.errors).toFixed(2)} (n=${s.items})` : '' }).join('  '))
