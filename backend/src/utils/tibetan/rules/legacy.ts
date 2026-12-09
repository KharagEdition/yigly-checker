/**
 * The rules that shipped before the engine, as engine rules: particle agreement (../particles.ts) and the
 * tsheg / shad rule. A "risky" particle issue (the wrong form is also a common word) is not changed here: a
 * sentence-final one is a card, the others are left to the case rules, which decide from context.
 */
import { detectParticleErrors, explainParticle } from '../particles';
import { FINAL_CARD_ANCHORS } from './particle-lexicon';
import type { RuleFinding, TibetanRule } from './types';

const NGA = 'ང';
/** The syllable's last consonant is ང (vowel signs after it do not count): རིང, ངོ, སོང. */
const endsInNga = (syllable: string): boolean => syllable.replace(/[ཱ-྄]+$/, '').endsWith(NGA);

export const LEGACY_RULES: TibetanRule[] = [
  {
    id: 'CASE-01',
    group: 'particle',
    detect: (ctx) =>
      detectParticleErrors(ctx.text).flatMap((i): RuleFinding[] => {
        // A sentence-final particle whose wrong form is also a common word ending (ངེས་མོ, ལྔ་བོ) is a card with the right
        // form, never a change, and only after the words of FINAL_CARD_ANCHORS (after an adjective it may be a name: བཟང་མོ). Until 2026-12-04 these
        // were dropped without a word (injection test on published text). Other risky issues stay with the case rules.
        if (i.risky) {
          return i.subtype === 'final_particle' && i.found !== 'འོ' && FINAL_CARD_ANCHORS.has(i.anchor)
            ? [{ ruleId: 'CASE-01', action: 'flag', start: i.start, end: i.end, replacement: i.suggest, options: [i.suggest], type: 'grammar', subtype: i.subtype, explanation: explainParticle(i) }]
            : [];
        }
        // a 'word' issue repairs the syllable before the particle (རྣམ་ཀྱི → རྣམས་ཀྱི): that is a spelling fix
        return [{ ruleId: 'CASE-01', action: 'auto', start: i.start, end: i.end, replacement: i.suggest, type: i.target === 'word' ? 'spelling' : 'grammar', subtype: i.subtype, explanation: explainParticle(i) }];
      }),
  },
  {
    id: 'PUNCT-01',
    group: 'punct',
    detect: (ctx) => {
      const out: RuleFinding[] = [];
      // A tsheg before a shad is wrong, except after a syllable ending in ང (also with a vowel: ངོ་།) ...
      for (const m of ctx.text.matchAll(/([^་།\s]+)་།/g)) {
        if (endsInNga(m[1])) continue;
        const at = m.index + m[1].length;
        out.push({ ruleId: 'PUNCT-01', action: 'auto', start: at, end: at + 1, replacement: '', type: 'punctuation', subtype: 'shad_tsheg', explanation: 'No tsheg is written before the shad except after a final ང.' });
      }
      // ... and a shad straight after such a syllable needs its tsheg.
      for (const m of ctx.text.matchAll(/ང([ཱ-྄]*)།/g)) {
        const at = m.index + 1 + m[1].length;
        out.push({ ruleId: 'PUNCT-02', action: 'auto', start: at, end: at, replacement: '་', type: 'punctuation', subtype: 'shad_tsheg', explanation: 'After a final ང keep the tsheg before the shad (ང་།).' });
      }
      return out;
    },
  },
];
