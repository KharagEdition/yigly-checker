import type { GoldSentence } from '../../../../tools/tibetan-segmenter/corpus';
/**
 * Copied from #401 (benchmark/research/segmenter/convention-2026-12-05/convention.ts, branch
 * bench/segmenter-convention): only the pair finder and the gold rewriter. Use that file once #401 is merged.
 *
 * Step 3b of the segmenter accuracy plan: how much F1 is lost because Nanhai writes the same pair both
 * ways (ནང་དུ as one word in one file, ནང དུ as two in another), and which pairs a written convention
 * must decide.
 */

export type Kind =
  | 'la-don / ablative'
  | 'genitive / ergative'
  | 'connective / topic'
  | 'verb + auxiliary'
  | 'nominaliser'
  | 'negation + verb'
  | 'plural ཚོ / རྣམས'
  | 'other compound';

const GEN_ERG = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི', 'གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
const LADON = new Set(['སུ', 'རུ', 'ཏུ', 'དུ', 'ན', 'ལ', 'ནས', 'ལས']);
const CONNECT = new Set(['ཀྱང', 'ཡང', 'འང', 'ནི', 'དང', 'ཏེ', 'སྟེ', 'དེ', 'ཞིང', 'ཅིང', 'ཤིང']);
const NOMINAL = new Set(['པ', 'བ', 'པོ', 'བོ', 'མ', 'མོ']);
const AUX = new Set(['ཡོད', 'ཡིན', 'རེད', 'འདུག', 'སོང', 'བྱུང', 'དགོས', 'ཐུབ', 'རྒྱུ']);

/** What kind of pair "A་B" is, by its last syllable (or a first syllable that negates). A heuristic for grouping only. */
export function kindOf(pair: string): Kind {
  const p = pair.split('་');
  const b = p[p.length - 1];
  // particles first: མི་ལ is "to a person", not a negation
  if (b === 'ཚོ' || b === 'རྣམས') return 'plural ཚོ / རྣམས';
  if (GEN_ERG.has(b)) return 'genitive / ergative';
  if (LADON.has(b)) return 'la-don / ablative';
  if (CONNECT.has(b)) return 'connective / topic';
  if (NOMINAL.has(b)) return 'nominaliser';
  if (AUX.has(b)) return 'verb + auxiliary';
  // མི / མ / མེད + one syllable: usually a negated verb (heuristic: མི "person" + noun lands here too)
  if (p.length === 2 && /^(མི|མ|མེད)$/.test(p[0])) return 'negation + verb';
  return 'other compound';
}

export interface PairRow {
  pair: string;
  joined: number;
  apart: number;
  minority: number;
  majority: 'joined' | 'apart';
  kind: Kind;
}

/** Pairs written both ways: "A་B" as one gold word, and A then B as two (tsheg between). */
export function pairsWrittenBothWays(sents: GoldSentence[], minTotal = 8): PairRow[] {
  const joined = new Map<string, number>();
  const apart = new Map<string, number>();
  for (const s of sents) {
    const w = s.words;
    for (let i = 0; i < w.length; i++) {
      const t = s.text.slice(w[i].s, w[i].e);
      if (t.includes('་')) joined.set(t, (joined.get(t) ?? 0) + 1);
      if (i + 1 < w.length && w[i + 1].s === w[i].e + 1 && s.text[w[i].e] === '་') {
        const k = `${t}་${s.text.slice(w[i + 1].s, w[i + 1].e)}`;
        apart.set(k, (apart.get(k) ?? 0) + 1);
      }
    }
  }
  const rows: PairRow[] = [];
  for (const [pair, a] of apart) {
    const j = joined.get(pair) ?? 0;
    if (!j || j + a < minTotal) continue;
    rows.push({ pair, joined: j, apart: a, minority: Math.min(j, a), majority: j >= a ? 'joined' : 'apart', kind: kindOf(pair) });
  }
  return rows.sort((x, y) => y.minority - x.minority || x.pair.localeCompare(y.pair));
}

const SHAD = /^[།༎༏༐༑༔]+$/;

/** One gold file (Nanhai format) with every listed pair written its chosen way. */
export function rewriteGold(raw: string, choice: Map<string, 'joined' | 'apart'>): { text: string; joins: number; splits: number } {
  const toks = raw.replace(/﻿/g, '').split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let joins = 0;
  let splits = 0;
  const base = (t: string): string => t.split('-')[0];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (SHAD.test(t)) {
      out.push(t);
      continue;
    }
    const nxt = toks[i + 1];
    if (nxt && !SHAD.test(nxt) && !t.includes('-') && choice.get(`${t}་${base(nxt)}`) === 'joined') {
      out.push(`${t}་${nxt}`);
      i++;
      joins++;
      continue;
    }
    const b = base(t);
    if (b.includes('་') && choice.get(b) === 'apart') {
      const c = b.lastIndexOf('་');
      out.push(b.slice(0, c), b.slice(c + 1) + t.slice(b.length));
      splits++;
      continue;
    }
    out.push(t);
  }
  return { text: out.join(' '), joins, splits };
}
