// Automatic metrics used by the rubric (RUBRICS.md). Every function is pure.

const TIB = /[ༀ-࿿]/g;
const LAT = /[A-Za-z]/g;

export const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
export const chars = (s) => [...(s ?? '')];

/** chrF (Popović 2015): character n-gram F-beta, n=1..6, beta=2, whitespace ignored. 0–100. */
export function chrF(hyp, ref, maxN = 6, beta = 2) {
  const h = chars((hyp ?? '').replace(/\s+/g, ''));
  const r = chars((ref ?? '').replace(/\s+/g, ''));
  let p = 0;
  let rc = 0;
  let k = 0;
  for (let n = 1; n <= maxN; n++) {
    const grams = (a) => {
      const m = new Map();
      for (let i = 0; i + n <= a.length; i++) {
        const g = a.slice(i, i + n).join('');
        m.set(g, (m.get(g) || 0) + 1);
      }
      return m;
    };
    const hg = grams(h);
    const rg = grams(r);
    const ht = [...hg.values()].reduce((s, v) => s + v, 0);
    const rt = [...rg.values()].reduce((s, v) => s + v, 0);
    if (!ht || !rt) continue;
    let match = 0;
    for (const [g, v] of hg) match += Math.min(v, rg.get(g) || 0);
    p += match / ht;
    rc += match / rt;
    k++;
  }
  if (!k) return 0;
  p /= k;
  rc /= k;
  if (p + rc === 0) return 0;
  return (100 * (1 + beta ** 2) * p * rc) / (beta ** 2 * p + rc);
}

/** Share (0–1) of letters that are in the given script. Tibetan marks count as Tibetan. */
export function scriptShare(text, script) {
  const letters = (text ?? '').replace(/[\s0-9!-/:-@[-`{-~’“”‘…–—]/g, '');
  if (!letters) return 0;
  const n = (letters.match(script === 'bo' ? TIB : LAT) || []).length;
  return n / chars(letters).length;
}

/** Language-lock score per RUBRICS T5: ≥95% → 100, ≥70% → 50, else 0. */
export function languageLock(text, script) {
  const s = scriptShare(text, script);
  return s >= 0.95 ? 100 : s >= 0.7 ? 50 : 0;
}

/**
 * Tibetan orthography faults (RUBRICS G6). Returns the list of fault classes found:
 *  - missing_tsheg: two Tibetan letter-syllables joined by nothing (heuristic: 5+ Tibetan
 *    letters with no tsheg/shad between them, which almost never happens in real words)
 *  - missing_final_shad: text ends with Tibetan letters and no ། (or ༎)
 *  - shad_after_ga: ག followed directly by ། (standard writing omits the shad after ག)
 *  - tsheg_before_shad: tsheg directly before shad after a letter other than ང
 */
export function tibetanFaults(text) {
  const t = (text ?? '').trim();
  const faults = new Set();
  if (!/[ཀ-ྼ]/.test(t)) return [];
  if (/[ཀ-ྼཱ-ཾ]{6,}/.test(t)) faults.add('missing_tsheg');
  // A sentence ending in ག (or ག with a vowel) takes no shad in standard writing, so that is not a fault.
  if (!/[།༎]\s*$/.test(t) && /[ཀ-ྼཱ-ཾ]\s*$/.test(t) && !/ག[ཱ-ཾ]*\s*$/.test(t)) faults.add('missing_final_shad');
  if (/ག[ཱ-ཾ]*།/.test(t)) faults.add('shad_after_ga');
  if (/[ཀ-ྼཱ-ཾ]་།/.test(t) && !/ང[ཱ-ཾ]*་།/.test(t.match(/[ཀ-ྼཱ-ཾ]་།/)?.[0] ?? '')) {
    // Any "X་།" where X is not ང is a fault.
    for (const m of t.matchAll(/([ཀ-ྼ])[ཱ-ཾ]*་།/g)) if (m[1] !== 'ང') faults.add('tsheg_before_shad');
  }
  return [...faults];
}

/** Share (0–1) of must_preserve items present verbatim. 1 when the list is empty. */
export function preservation(text, items) {
  if (!items || !items.length) return 1;
  return items.filter((s) => (text ?? '').includes(s)).length / items.length;
}

/** Levenshtein distance over code points. */
export function editDistance(a, b) {
  const A = chars(a);
  const B = chars(b);
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}

/**
 * Grammar error recall (G2) and precision (G3), by applying the case's listed
 * fixes in order and comparing against the model's output.
 *  recall    = share of listed errors whose `right` appears where `wrong` was (and `wrong` is gone)
 *  precision = share of the model's edits that are among the listed fixes:
 *              extra edits are estimated from the edit distance between the model output and
 *              the expected text, in units of the average fix size.
 */
export function grammarDetection(input, expected, errors, output) {
  if (!errors.length) return { recall: null, precision: null, fixed: 0, total: 0 };
  // Walk the errors in order, as the validator does: each error names a span
  // in the progressively-fixed input. An error counts as fixed when the output
  // contains `right` preceded by the same few characters that precede the span
  // in the input (the "before" context anchors the position), and does not
  // still contain the unfixed form. Text after the span is not required to be
  // unchanged: rewriting is penalised by precision (G3), not here.
  // The anchor ("before" context) is taken from the ORIGINAL input, which is
  // what the model saw; if an earlier error sits inside that window the anchor
  // is shortened to start after it, so the anchor never contains text the
  // model may legitimately have changed.
  let work = input; // only used to locate each error's position in order
  let fixed = 0;
  const ctxLen = 6;
  let prevEnd = 0; // end of the previous error's span in `input` coordinates
  let shift = 0; // how much `work` has drifted from `input` before the current position
  for (const e of errors) {
    const at = e.wrong === '' ? -1 : work.indexOf(e.wrong);
    if (e.wrong !== '' && at < 0) continue; // data inconsistency; validator prevents this
    const atInput = at - shift;
    const anchorStart = Math.max(prevEnd, atInput - ctxLen);
    const before = e.wrong === '' ? '' : input.slice(anchorStart, atInput);
    const fixedForm = before + e.right;
    const unfixedForm = before + e.wrong;
    const hasFixed = fixedForm === '' || output.includes(fixedForm);
    const stillWrong = e.wrong !== '' && e.wrong !== e.right && output.includes(unfixedForm) && !output.includes(fixedForm);
    if (hasFixed && !stillWrong) fixed++;
    if (e.wrong !== '') {
      work = work.slice(0, at) + e.right + work.slice(at + e.wrong.length);
      shift += e.right.length - e.wrong.length;
      prevEnd = atInput + e.wrong.length;
    }
  }
  const recall = fixed / errors.length;
  const avgFix = Math.max(1, errors.reduce((s, e) => s + Math.max(chars(e.wrong).length, chars(e.right).length), 0) / errors.length);
  const extra = Math.max(0, Math.round(editDistance(norm(output), norm(expected)) / avgFix));
  const precision = fixed + extra === 0 ? 1 : fixed / (fixed + extra);
  return { recall, precision, fixed, total: errors.length, extraEdits: extra };
}

/** Minimal-edit score (G7): 100 if output == expected, else 100·(1 − extra_edits/len(expected)), floor 0. */
export function minimalEdit(output, expected) {
  const o = norm(output);
  const e = norm(expected);
  if (o === e) return 100;
  const d = editDistance(o, e);
  return Math.max(0, Math.round(100 * (1 - d / Math.max(1, chars(e).length))));
}

// ---------- humanize pattern detectors (H2) ----------
const STOCK = ['delve', 'tapestry', 'realm', 'landscape', 'crucial', 'pivotal', 'robust', 'seamless', 'leverage', 'foster', 'underscore', 'navigate', 'intricate', 'multifaceted', 'vibrant', 'embark', 'elevate', 'unlock', 'harness', 'showcase', 'testament', 'game-changer', 'cutting-edge', 'ever-evolving'];
const STOCK_BO = ['ཤིན་ཏུ་གལ་ཆེ', 'གལ་ཆེན་པོ་ཞིག་ཡིན', 'དེ་མ་ཟད', 'གཞན་ཡང', 'མདོར་ན'];
export const PATTERN_DETECTORS = {
  stock_vocabulary: (t, lang) => (lang === 'bo' ? STOCK_BO.some((w) => t.includes(w)) : new RegExp(`\\b(${STOCK.join('|')})\\w*\\b`, 'i').test(t)),
  filler_connector: (t, lang) => (lang === 'bo' ? /(^|[།\s])(གཞན་ཡང|དེ་མ་ཟད|དེ་བཞིན་དུ)/.test(t) : /(^|[.!?]\s+)(Moreover|Furthermore|Additionally|Ultimately|In conclusion|Overall|It is important to note|It's worth noting)/m.test(t)),
  dramatic_dash: (t) => /\s[—–-]{1,2}\s|—/.test(t),
  staged_contrast: (t) => /\b(not just|not only|isn't just|is not just|isn't about)\b[^.]*\b(but|it's|it is)\b/i.test(t),
  chatbot_wrapper: (t) => /^(certainly|sure|absolutely|great question|here(?:'s| is))|i hope this helps|let me know if/im.test(t),
  prose_formatting: (t) => /\*\*[^*]+\*\*|^\s*[-*•]\s|^#{1,6}\s/m.test(t),
  summary_ending: (t, lang) => {
    const last = t.trim().split(/(?<=[.!?།])\s+/).pop() ?? '';
    return lang === 'bo' ? /^(མདོར་ན|མདོར་བསྡུས|དེས་ན)/.test(last) : /^(In conclusion|Overall|In short|To sum up|Ultimately|In summary)/i.test(last);
  },
};
export const JUDGED_PATTERNS = new Set(['inflated_significance', 'reflexive_triad', 'vague_authority', 'uniform_rhythm', 'translationese']);

/** Share (0–1) of the case's detectable patterns that are gone. null if none is detectable. */
export function patternRemoval(output, patterns, lang) {
  const detectable = (patterns ?? []).filter((p) => PATTERN_DETECTORS[p]);
  if (!detectable.length) return null;
  const gone = detectable.filter((p) => !PATTERN_DETECTORS[p](output, lang)).length;
  return gone / detectable.length;
}

export const lengthRatio = (output, input) => chars(output).length / Math.max(1, chars(input).length);
