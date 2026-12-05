/**
 * The web app keeps a copy of a confirmed grammar result for 3 days, keyed by meta.cacheVersion, which
 * includes TIBETAN_RULES_VERSION. If the Tibetan rules change what they do but the version stays the same,
 * users keep seeing results made by the old rules for up to 3 days.
 *
 * This test runs the rules on every reviewed benchmark text and compares a fingerprint of the output.
 * When it fails: bump TIBETAN_RULES_VERSION in src/utils/tibetan/rule-fixes.ts and add the new pair below.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { applyTibetanRuleFixes, TIBETAN_RULES_VERSION } from '../../src/utils/tibetan/rule-fixes';

/** Rules version -> fingerprint of the rules' output on the benchmark texts. */
const KNOWN: Record<string, string> = {
  '2026-11-10': '9fe96b57b1bc3e32',
  '2026-11-14': 'fcf34143851c3dd1', // rule engine (PR #186)
  // reviewer round 2 + rule-case drafts: copula person, own meal, place genitive, bare object order, final particles.
  '2026-11-30': '5ac31262d56b08e7',
  '2026-12-02': 'd987a01b4044abc6',
  // reviewer round 4: la-don after a pronoun joins again (ཁོ་མོར), ཤེས་ཀྱི་མེད, doctor / leader "said" card.
  '2026-12-03': '777de2d3e1909f5a',
  // same output on the reviewed texts as 2026-12-03: the real-text fixes only touch writing the benchmark does not have
  '2026-12-03b': '777de2d3e1909f5a',
  // same output on the reviewed texts again: the injection-test fixes (ཤིན་ཏུ, ཡིན་ལམ།, ངེས་ལོ།, a card for བལྟས་དེ།) touch
  // mistakes the benchmark does not have
  '2026-12-04': '777de2d3e1909f5a',
  // same output on the reviewed texts: the ergative before a shad, the closers and the final-particle cards only touch
  // writing the benchmark does not have
  '2026-12-04b': '777de2d3e1909f5a',
  // same output text on the reviewed texts: ORTH-20 (a possible syllable no dictionary uses) only adds cards
  '2026-12-04c': '777de2d3e1909f5a',
  // same again: ORTH-21 (server word check) only adds cards
  '2026-12-04d': '777de2d3e1909f5a',
  // same again: a superscript added or left out is now one key press, so cards offer the right form
  '2026-12-04e': '777de2d3e1909f5a',
  // same again: ORTH-22 (a typo that breaks a compound, server only) only adds cards
  '2026-12-04f': '777de2d3e1909f5a',
  // same output text on the reviewed texts: reviewer round 5 (medium cases) changes cards and new negation fixes only
  '2026-12-05': '777de2d3e1909f5a',
  // same again: CASE-16 quiet across a clause link, CASE-03 quiet on a name (སུ་རུ): fewer cards only
  '2026-12-05b': '777de2d3e1909f5a',
};

describe('Tibetan rules version', () => {
  it('changes whenever the rules give a different result', () => {
    const file = path.join(__dirname, '../../../benchmark/data/grammar/bo.jsonl');
    const texts = fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .flatMap((l) => {
        const c = JSON.parse(l) as { input: string; expected: string };
        return [c.input, c.expected];
      });
    const hash = crypto.createHash('sha256');
    for (const t of texts) hash.update(applyTibetanRuleFixes(t).text + '\u0000');
    const fingerprint = hash.digest('hex').slice(0, 16);
    expect({ version: TIBETAN_RULES_VERSION, fingerprint }).toEqual({ version: TIBETAN_RULES_VERSION, fingerprint: KNOWN[TIBETAN_RULES_VERSION] });
  });
});
