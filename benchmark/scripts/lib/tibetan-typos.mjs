// One-letter spelling typos in a Tibetan syllable, shared by the spelling injection tests
// (tibetan-spelling-injection-test.mjs, rules only, and tibetan-spelling-ai.mjs, the app's AI path).
const cp = (c) => c.codePointAt(0);
const isHead = (c) => c != null && cp(c) >= 0x0f40 && cp(c) <= 0x0f6c;
const isSub = (c) => c != null && cp(c) >= 0x0f90 && cp(c) <= 0x0fbc;
const toSub = (c) => String.fromCodePoint(cp(c) + 0x50);
const toHead = (c) => String.fromCodePoint(cp(c) - 0x50);
const hasSubForm = (c) => isHead(c) && cp(c) + 0x50 <= 0x0fbc && cp(c) !== 0x0f6a;
const isVowel = (c) => ['ི', 'ུ', 'ེ', 'ོ'].includes(c);
/** Plain syllables only: letters, subjoined letters and the four vowels (no Sanskrit marks, no a-chung). */
const PLAIN = /^[ཀ-ཬྐ-ྼིེོུ]+$/u;
const PREFIXES = ['ག', 'ད', 'བ', 'མ', 'འ'];
const SUPERS = ['ར', 'ལ', 'ས'];
const SUBJOINED = ['ྱ', 'ྲ', 'ླ'];
const GROUPS = [['ག', 'ཀ', 'ཁ'], ['ད', 'ཏ', 'ཐ'], ['བ', 'པ', 'ཕ'], ['ས', 'ཤ'], ['ཙ', 'ཚ', 'ཛ'], ['ཅ', 'ཆ', 'ཇ'], ['ཟ', 'ཞ'], ['ང', 'ཉ']];
const groupOf = (c) => GROUPS.find((g) => g.includes(isSub(c) ? toHead(c) : c));
// Letter stacks that exist, so an added subjoined letter or superscript makes a plausible typo (no རྲ, no འསྡ).
const TAKES_SUB = { 'ྱ': 'ཀཁགཔཕབམ', 'ྲ': 'ཀཁགཏཐདཔཕབམསཧ', 'ླ': 'ཀགབཟརས' };
const TAKES_SUPER = { 'ར': 'ཀགངཇཉཏདནབམཙཛ', 'ལ': 'ཀགངཅཇཏདཔབཧ', 'ས': 'ཀགངཉཏདནཔབམཙ' };

/** Where the prefix, superscript and root letter are (a heuristic that is right for the plain syllables used). */
function parse(ch) {
  const letters = ch.filter(isHead).length;
  const hasPrefix = PREFIXES.includes(ch[0]) && isHead(ch[1]) && (isSub(ch[2]) || isVowel(ch[2]) || letters >= 3);
  const r = hasPrefix ? 1 : 0;
  const hasSuper = SUPERS.includes(ch[r]) && isSub(ch[r + 1]);
  return { hasPrefix, r, hasSuper, root: hasSuper ? r + 1 : r };
}

export const LETTER_KINDS = ['consonant', 'prefix_drop', 'prefix_add', 'suffix_drop', 'suffix_add', 'vowel', 'subjoined_drop', 'subjoined_add', 'superscript_drop', 'superscript_add'];

/** The misspellings of one kind for one syllable (possibly none). */
export function variants(syl, kind) {
  if (!PLAIN.test(syl) || !isHead(syl[0])) return [];
  const ch = [...syl];
  const { hasPrefix, r, hasSuper, root } = parse(ch);
  const res = [];
  const put = (i, del, ...ins) => { const c = ch.slice(); c.splice(i, del, ...ins); res.push(c.join('')); };
  const last = ch.length - 1;
  switch (kind) {
    case 'consonant':
      // the root letter only: a close letter as prefix or suffix is mostly not a possible spelling
      for (const o of groupOf(ch[root]) ?? []) {
        const c = ch[root];
        if (o === (isSub(c) ? toHead(c) : c)) continue;
        if (hasSuper && !TAKES_SUPER[ch[r]].includes(o)) continue; // no རྑ
        if (SUBJOINED.includes(ch[root + 1]) && !TAKES_SUB[ch[root + 1]].includes(o)) continue; // no ཐྱ
        put(root, 1, isSub(c) ? toSub(o) : o);
      }
      break;
    case 'prefix_drop':
      if (hasPrefix) put(0, 1);
      break;
    case 'prefix_add':
      if (!hasPrefix) for (const p of PREFIXES) if (p !== ch[0]) put(0, 0, p);
      break;
    case 'suffix_drop':
      if (last > root && ['ས', 'ད'].includes(ch[last])) put(last, 1);
      break;
    case 'suffix_add':
      if (!['ས', 'ད'].includes(ch[last]) && ch.length > 1) put(last + 1, 0, 'ས');
      if (['ན', 'ར', 'ལ'].includes(ch[last]) && last > root) put(last + 1, 0, 'ད');
      break;
    case 'vowel': {
      const swap = { 'ི': 'ེ', 'ེ': 'ི', 'ུ': 'ོ', 'ོ': 'ུ' };
      ch.forEach((c, i) => { if (swap[c]) put(i, 1, swap[c]); });
      break;
    }
    case 'subjoined_drop':
      ch.forEach((c, i) => { if (SUBJOINED.includes(c) && i > 0) put(i, 1); });
      break;
    case 'subjoined_add':
      if (!hasSuper && isHead(ch[root]) && !isSub(ch[root + 1])) for (const s of SUBJOINED) if (TAKES_SUB[s].includes(ch[root])) put(root + 1, 0, s);
      break;
    case 'superscript_drop':
      if (hasSuper) put(r, 2, toHead(ch[r + 1]));
      break;
    case 'superscript_add':
      // only བ takes a prefix before a superscript, and only ར or ས (བསྒྲུབ, བརྟན)
      if (!hasSuper && (!hasPrefix || ch[0] === 'བ') && hasSubForm(ch[root]) && !isSub(ch[root + 1])) {
        for (const s of SUPERS) if (TAKES_SUPER[s].includes(ch[root]) && !(hasPrefix && s === 'ལ')) put(root, 1, s, toSub(ch[root]));
      }
      break;
  }
  return [...new Set(res)].filter((v) => v !== syl);
}
