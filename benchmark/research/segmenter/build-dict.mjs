// Build a compact word list from the botok-data "general" dialect pack TSVs.
// usage: node build-dict.mjs <pack>/dictionary/words [extra.tsv ...]  -> dict.txt (+ dict.txt.gz)
// extra.tsv: e.g. botok/resources/particles.tsv (closed-class particles, not in the words dir)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
const dir = process.argv[2]
const MIN_FREQ_KEEP = 1 // keep freq column only when >= this
const words = new Map() // form -> freq
const files = [...fs.readdirSync(dir).filter(f => f.endsWith('.tsv')).map(f => path.join(dir, f)), ...process.argv.slice(3)]
for (const f of files) {
  for (let line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    line = line.replace(/^﻿/, '')
    if (!line || line.startsWith('#')) continue
    const cols = line.split('\t')
    let form = cols[0].normalize('NFC').trim().replace(/་+$/, '')
    if (!form || !/[ཀ-ྼ]/.test(form)) continue
    const freq = parseInt(cols[4], 10) || 0
    words.set(form, Math.max(words.get(form) || 0, freq))
  }
}
const sorted = [...words.keys()].sort()
const out = sorted.map(w => { const f = words.get(w); return f >= MIN_FREQ_KEEP ? `${w}\t${f}` : w }).join('\n')
fs.writeFileSync('dict.txt', out)
fs.writeFileSync('dict.txt.gz', zlib.gzipSync(out, { level: 9 }))
// words only, no freq
const plain = sorted.join('\n')
fs.writeFileSync('dict-words-only.txt.gz', zlib.gzipSync(plain, { level: 9 }))
const maxSyl = Math.max(...sorted.map(w => w.split('་').length))
console.log({ words: sorted.length, maxSyl, rawBytes: Buffer.byteLength(out), gzBytes: fs.statSync('dict.txt.gz').size, wordsOnlyRaw: Buffer.byteLength(plain), wordsOnlyGz: fs.statSync('dict-words-only.txt.gz').size })
