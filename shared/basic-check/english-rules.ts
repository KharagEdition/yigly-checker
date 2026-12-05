// A small set of English rules of our own, for the iOS keyboard only (layer 2 of its English
// checking, decided 2026-12-04). Harper needs 160–290 MB and the keyboard gets about 30–70 MB, so the
// keyboard runs these few cheap rules on the device, in the same JavaScriptCore bundle as the Tibetan
// rules (tools/rules-bundle → shared/rules-bundle/yigly-rules.min.js, `YiglyRules.englishRules`).
//
// NOT for the other apps: the web app, extension, desktop app and Android keep Harper, which finds all
// of this and much more. Nothing outside tools/rules-bundle imports this file
// (Extension/tests/unit/shared/english-rules.test.ts checks that).
//
// Every fix here is a SURE fix: "Accept all" applies it. So a rule fires only when it is certain, and
// anything unclear is left alone (Harper on the server and the AI check still read the text). The rules:
//
//   repeated-word   "the the" → "the" (only words that are never doubled on purpose)
//   a-an            "a apple" → "an apple", "an car" → "a car" (with exceptions: an hour, a university, a one-off)
//   sentence-start  "end. the next" → "end. The next" (after . ! ? only; never the first word of the
//                   text, because the keyboard may see only part of the field)
//   capital-i       "i think" → "I think", "i'm" → "I'm"
//   double-space    "a  b" → "a b"
//   space-before    "word ," → "word," (also . ! ? ;)
//   space-after     "apples,pears" → "apples, pears", "end.The" → "end. The"
//
// Left alone: Tibetan, links, e-mail addresses, @handles, #tags, paths, code-like words (_ \ /),
// words with digits, ALL CAPS, camelCase, file names and abbreviations (e.g., U.S.). And all of it when
// the text does not look English (`looksEnglish`): "a" is a word in Spanish, "an" in German, "i" in
// Polish and Italian, and Wylie is lowercase on purpose. Offsets are UTF-16 units of `text` (JS strings
// are UTF-16, so emoji count as two). Pure, no host APIs, no state. Contract:
// shared/rule-fixtures/english-rules.json.

import type { Correction } from "./types";

export const ENGLISH_RULES_MAX_CHARS = 5000;
/** A rule's fix, as sure as the Tibetan rules' (0.8 there too would do; these are simpler still). */
export const ENGLISH_RULES_CONFIDENCE = 0.9;

export type EnglishRuleId = "repeated-word" | "a-an" | "sentence-start" | "capital-i" | "double-space" | "space-before" | "space-after";

export interface EnglishRuleFix extends Correction {
  rule_id: EnglishRuleId;
}

export interface EnglishRulesAnswer {
  original: string;
  corrections: EnglishRuleFix[];
}

/** The sure fixes of `text`, in text order, none overlapping. */
export function englishRules(text: string): EnglishRulesAnswer {
  const none: EnglishRulesAnswer = { original: text, corrections: [] };
  if (!text.trim() || text.length > ENGLISH_RULES_MAX_CHARS) return none;
  const tokens = tokenize(text);
  if (!looksEnglish(tokens)) return none;
  const found: EnglishRuleFix[] = [
    ...repeatedWords(text, tokens),
    ...articles(text, tokens),
    ...sentenceStarts(text, tokens),
    ...capitalI(text, tokens),
    ...spacing(text, tokens),
  ];
  found.sort((a, b) => a.start_index - b.start_index || a.end_index - b.end_index);
  const out: EnglishRuleFix[] = [];
  for (const f of found) {
    const last = out[out.length - 1];
    if (last && f.start_index < last.end_index) continue; // the first of two overlapping fixes wins
    out.push(f);
  }
  return { original: text, corrections: out };
}

// MARK: - Tokens

interface Token {
  start: number;
  end: number;
  text: string;
  /** Not prose: Tibetan, a link, an address, a handle, a path, code, digits, another script. */
  skip: boolean;
  /** A dot between two letters: a file name, a domain or an abbreviation (yigly.app, e.g.). */
  dotted: boolean;
  /** The gap before this token has a line break (or this is the first token). */
  lineStart: boolean;
  /** The gap before this token: only spaces, how many (0 for the first token or after a line break). */
  spacesBefore: number;
}

const isSpace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === " " || c === "　";
const isAsciiLetter = (c: string | undefined) => !!c && ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z"));
const isLower = (c: string | undefined) => !!c && c >= "a" && c <= "z";
/** Latin letters with accents (Latin-1 and Extended-A/B), not × ÷. */
const isLatinLetter = (c: string | undefined) => {
  if (!c) return false;
  if (isAsciiLetter(c)) return true;
  const u = c.charCodeAt(0);
  return u >= 0xc0 && u <= 0x24f && u !== 0xd7 && u !== 0xf7;
};
/** Typographic punctuation and emoji (surrogates, variation selectors): prose carries them. */
const isProseSymbol = (u: number) => (u >= 0x2000 && u <= 0x2bff) || (u >= 0xd800 && u <= 0xdfff) || (u >= 0xfe00 && u <= 0xfe0f);

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  let lineBreak = true;
  let spaces = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (isSpace(c)) {
      if (c === "\n" || c === "\r") lineBreak = true;
      else if (c === " ") spaces++;
      else spaces = 99; // a tab or a no-break space: not a plain gap
      i++;
      continue;
    }
    let end = i;
    while (end < text.length && !isSpace(text[end]!)) end++;
    const t = text.slice(i, end);
    out.push({ start: i, end, text: t, skip: skipped(t), dotted: /[A-Za-z]\.[A-Za-z]/.test(t), lineStart: lineBreak, spacesBefore: lineBreak ? 0 : spaces });
    lineBreak = false;
    spaces = 0;
    i = end;
  }
  return out;
}

function skipped(t: string): boolean {
  if (/[0-9@#/\\_<>{}[\]=|~^*+$%&]/.test(t)) return true;
  if (/:[A-Za-z/]/.test(t) || /^www\./i.test(t)) return true; // http:, mailto:, www.
  let letter = false;
  for (let k = 0; k < t.length; k++) {
    const c = t[k]!;
    const u = c.charCodeAt(0);
    if (u >= 0x0f00 && u <= 0x0fff) return true; // Tibetan
    if (isLatinLetter(c)) letter = true;
    else if (u > 0x24f && !isProseSymbol(u)) return true; // another script
  }
  return !letter && !/^[,.!?;:'"()‘’“”–—-]+$/.test(t);
}

/** The letters of a token without the quotes, brackets and punctuation around them, or null when
 *  what is left is not one plain word (letters with inner apostrophes or hyphens). */
function core(t: Token): { word: string; start: number; end: number } | null {
  if (t.skip || t.dotted) return null;
  let a = 0;
  let b = t.text.length;
  while (a < b && !isLatinLetter(t.text[a])) a++;
  while (b > a && !isLatinLetter(t.text[b - 1])) b--;
  const word = t.text.slice(a, b);
  if (!word || !/^[A-Za-zÀ-ɏ]+(?:['’-][A-Za-zÀ-ɏ]+)*$/.test(word)) return null;
  return { word, start: t.start + a, end: t.start + b };
}

/** A whole token that is one plain word with nothing around it. */
function bare(t: Token): string | null {
  const c = core(t);
  return c && c.start === t.start && c.end === t.end ? c.word : null;
}

// MARK: - Is it English?

// Words common in English. Some are words in other languages too ("is" in Dutch, "in" in German): the
// FOREIGN list below vetoes those texts, since each language has its own very common words.
const ENGLISH = new Set(
  ("is was she he we me my be for of to in on at so do an i a the and you your this that with have has are were would should could what they their there from but which just been " +
    "about because very some it not how why when where who did does said our out get got like know want need think " +
    "people please thanks thank hello today going here now than them then these those will been being into after " +
    "it's i'm i've i'll i'd don't can't won't isn't didn't doesn't that's there's let's you're we're they're").split(" "),
);
// Common words of other languages written in Latin letters, and Wylie: one of these and the text is
// not read (a mixed text is better left to the server and the AI).
const FOREIGN = new Set(
  ("de la el los las que y en es un una por con para del al lo se su sus muy pero como " +
    "le les des du et est je tu il nous vous une ce cette avec pas sur dans qui " +
    "der die das und ist nicht ich sie mit den dem ein eine auf zu auch sich wir " +
    "di che non per della il gli sono questo " +
    "em não com os um uma mas você " +
    "het een van ik niet dat zijn " +
    "yang dan ini itu ke dari tidak saya " +
    "nie jest się że na po " +
    "dang yin red pa ba nas gyi kyi gyis kyis gis kyang 'di bkra shis bde legs yod med byas 'gro rgyu dgos").split(" "),
);

function looksEnglish(tokens: Token[]): boolean {
  let english = 0;
  let words = 0;
  for (const t of tokens) {
    const c = core(t);
    if (!c) continue;
    const w = c.word.toLowerCase().replace(/’/g, "'");
    words++;
    if (FOREIGN.has(w)) return false;
    if (ENGLISH.has(w)) english++;
  }
  // Wylie with an apostrophe ('di, 'gro) is a skipped-free word: caught by FOREIGN above.
  return english >= 2 || (english >= 1 && words <= 6);
}

// MARK: - Repeated word

// Only words that are never doubled on purpose ("had had", "that that", "is is", "her her", "my my"
// and "bye bye" all can be).
const NEVER_DOUBLED = new Set(
  "the a an to of and or with for from into about their your our its this these those would should could they we than".split(" "),
);

function repeatedWords(text: string, tokens: Token[]): EnglishRuleFix[] {
  const out: EnglishRuleFix[] = [];
  for (let k = 1; k < tokens.length; k++) {
    const a = tokens[k - 1]!;
    const b = tokens[k]!;
    if (b.lineStart || b.spacesBefore !== 1) continue;
    // The first may carry an opening quote or bracket; nothing may stand between the two.
    const first = core(a);
    const second = bare(b) ?? (core(b)?.start === b.start ? core(b)!.word : null);
    if (!first || first.end !== a.end || !second) continue;
    if (!isLower(second[0]) || !NEVER_DOUBLED.has(second)) continue;
    if (first.word.toLowerCase() !== second) continue;
    const start = first.start;
    const end = b.start + second.length;
    out.push(fix("repeated-word", "grammar", text, start, end, first.word, `"${second}" is written twice`));
  }
  return out;
}

// MARK: - a / an

// Function words: "a" before them is the letter (plan a is…, a and b), never the article.
const NOT_AFTER_ARTICLE = new Set(
  ("and or as at in on of if is it its up us upon unless until under over out off onto into i am are was were also an a " +
    "after about again against all already although always among any anyone anything each either else ever every " +
    "he her him his how here has have had however ought our ours own unto even").split(" "),
);
// Words before which a lone "a" is a name or a letter: plan A, vitamin a, option a, from a to z.
const LETTER_BEFORE = new Set(
  ("plan option vitamin grade class type section part point step case group row column exhibit appendix team list size " +
    "category level model version letter from variant route block phase tier unit platform gate terminal wing").split(" "),
);
// Silent h: "an hour". (historic, hotel, herb, homage: both are used, so neither is flagged.)
const SILENT_H = ["hour", "honest", "honour", "honor", "heir"];
const BOTH_H = ["historic", "historical", "historian", "hotel", "herb", "homage", "hysteric"];
// Valid English word openings of two consonants: "an mba" or "a html" is an acronym, left alone.
const ONSETS = new Set(
  ("bl br ch cl cr dr dw fl fr gh gl gn gr kl kn kr ph pl pn pr ps pt sc sh sk sl sm sn sp sq st sw th tr tw wh wr").split(" "),
);
const isVowel = (c: string) => "aeiou".includes(c);

/** Whether `word` starts with a vowel sound, a consonant sound, or null when unsure. */
export function articleSound(word: string): "vowel" | "consonant" | null {
  const w = word.toLowerCase();
  if (w.length < 2 || !/^[a-z]+(?:['-][a-z]+)*$/.test(w)) return null;
  const c = w.charAt(0);
  if (c === "u") {
    if (/^(unin|unim)/.test(w)) return "vowel";
    if (/^unid/.test(w)) return null; // unidentified / unidirectional
    if (/^(uni|unanim|use|usa|usu|uti|uto|ute|ure|uri|uro|ura|ubi|uku|ufo|uga|ukr|uvu)/.test(w)) return "consonant";
    if (/^(un|up|ug|um|ul|utt|urb|urg|urn|ush|ud|ub|uf)/.test(w)) return "vowel";
    return null;
  }
  if (c === "e") return /^(eu|ewe)/.test(w) ? "consonant" : "vowel";
  if (c === "o") {
    if (w === "one" || w === "once" || w === "oneself" || w.startsWith("one-")) return "consonant";
    if (w.startsWith("one") || w.startsWith("oui")) return null; // onerous, ouija
    return "vowel";
  }
  if (c === "a" || c === "i") return "vowel";
  if (c === "h") {
    if (SILENT_H.some((s) => w.startsWith(s))) return "vowel";
    if (BOTH_H.some((s) => w.startsWith(s))) return null;
  }
  if (c === "x") return null; // x-ray / xylophone
  if (c === "y") return isVowel(w.charAt(1)) ? "consonant" : null;
  // A consonant: a real word opens with a vowel or a known pair, else it is read letter by letter.
  if (isVowel(w.charAt(1)) || w.charAt(1) === "y" || (ONSETS.has(w.slice(0, 2)) && !(w.slice(0, 2) === "sq" && w.charAt(2) !== "u"))) return "consonant";
  return null;
}

function articles(text: string, tokens: Token[]): EnglishRuleFix[] {
  const out: EnglishRuleFix[] = [];
  for (let k = 0; k + 1 < tokens.length; k++) {
    const art = tokens[k]!;
    const next = tokens[k + 1]!;
    if (art.text !== "a" && art.text !== "A" && art.text !== "an" && art.text !== "An") continue;
    if (next.lineStart || next.spacesBefore < 1 || next.spacesBefore > 2) continue;
    const before = k > 0 && !art.lineStart ? tokens[k - 1] : undefined;
    const prev = before ? core(before) : null;
    if (before && prev && prev.end === before.end && LETTER_BEFORE.has(prev.word.toLowerCase())) continue;
    if (art.text === "A" && before && prev && prev.end === before.end && !/[.!?]$/.test(before.text)) continue; // "Type A blood"
    const n = core(next);
    if (!n || n.start !== next.start) continue;
    // ALL CAPS (an FBI agent) and camelCase (an iPhone) are read letter by letter or are names.
    if (/[A-Z]/.test(n.word.slice(1))) continue;
    if (NOT_AFTER_ARTICLE.has(n.word.toLowerCase())) continue;
    const sound = articleSound(n.word);
    if (!sound) continue;
    const isAn = art.text.toLowerCase() === "an";
    if (sound === "vowel" && !isAn) {
      out.push(fix("a-an", "grammar", text, art.start, art.end, art.text === "A" ? "An" : "an", `Use "an" before a vowel sound`));
    } else if (sound === "consonant" && isAn) {
      out.push(fix("a-an", "grammar", text, art.start, art.end, art.text === "An" ? "A" : "a", `Use "a" before a consonant sound`));
    }
  }
  return out;
}

// MARK: - Capital letters

// Abbreviations that end with a full stop and are often followed by a lowercase word.
const ABBREVIATIONS = new Set(
  ("mr mrs ms dr prof st sr jr vs etc approx no nos fig figs vol vols ch p pp ca cf al inc ltd co corp dept est min max " +
    "hr hrs sec ft lb lbs oz mt ave rd jan feb mar apr jun jul aug sep sept oct nov dec mon tue tues wed thu thur thurs fri sat sun " +
    "gen gov govt rev sgt lt col capt cmdr adm hon esp misc op ed eds trans viz approx dept univ assn bros intl natl").split(" "),
);

function endsSentence(t: Token): boolean {
  if (t.skip || t.dotted) return false;
  const last = t.text[t.text.length - 1];
  if (last === "!" || last === "?") return !/^yahoo!$/i.test(t.text);
  if (last !== ".") return false;
  if (/\.\.$/.test(t.text)) return false; // an ellipsis: the sentence may go on
  const word = t.text.slice(0, -1).replace(/^[("'‘“]+/, "");
  if (!/^[A-Za-z]+$/.test(word)) return false;
  if (word.length === 1) return false; // an initial: J. smith
  if (t.lineStart && /^[ivxlc]+$/i.test(word)) return false; // a list item: ii. the second
  return !ABBREVIATIONS.has(word.toLowerCase());
}

function sentenceStarts(text: string, tokens: Token[]): EnglishRuleFix[] {
  const out: EnglishRuleFix[] = [];
  for (let k = 1; k < tokens.length; k++) {
    const t = tokens[k]!;
    if (!endsSentence(tokens[k - 1]!)) continue;
    const c = core(t);
    // One plain lowercase word of 2+ letters at the token's start (punctuation after it is fine; a
    // lone "a" or "i" goes on: "i" has its own rule).
    if (!c || c.start !== t.start || !/^[a-z]{2,}(?:['’][a-z]+)?$/.test(c.word)) continue;
    const word = c.word;
    out.push(fix("sentence-start", "grammar", text, t.start, t.start + 1, word.charAt(0).toUpperCase(), "Start a sentence with a capital letter"));
  }
  return out;
}

function capitalI(text: string, tokens: Token[]): EnglishRuleFix[] {
  const out: EnglishRuleFix[] = [];
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k]!;
    if (t.skip || t.dotted) continue;
    // "i", "i'm", "i've", "i'll", "i'd", then at most , ; : ! ? or a full stop not at a line start ("i." is a list item).
    const m = /^(i)(?:['’](?:m|ve|ll|d))?([,;:!?]|\.)?$/.exec(t.text);
    if (!m) continue;
    if (m[2] === "." && t.lineStart) continue;
    if (t.lineStart && /^[).]/.test(tokens[k + 1]?.text ?? "")) continue;
    out.push(fix("capital-i", "grammar", text, t.start, t.start + 1, "I", 'Write "I" as a capital letter'));
  }
  return out;
}

// MARK: - Spacing

function spacing(text: string, tokens: Token[]): EnglishRuleFix[] {
  const out: EnglishRuleFix[] = [];
  for (let k = 1; k < tokens.length; k++) {
    const a = tokens[k - 1]!;
    const b = tokens[k]!;
    if (b.lineStart || a.skip || b.skip) continue;
    const gapStart = a.end;
    // A space before , . ! ? ; that ends a word: "word ," → "word,".
    const mark = b.text[0];
    if (b.spacesBefore >= 1 && b.spacesBefore < 99 && /^[,.!?;]+$/.test(b.text) && isLatinLetter(a.text[a.text.length - 1])) {
      // Not an ellipsis (" ...") and not a smiley; the mark must stand alone before a space or the end.
      if (!(mark === "." && b.text.length > 1) && !(mark === ";" && b.text.length > 1)) {
        out.push(fix("space-before", "punctuation", text, gapStart, b.end, b.text, `No space before "${mark}"`));
        continue;
      }
    }
    // Two or more spaces between words.
    if (b.spacesBefore >= 2 && b.spacesBefore < 99 && isWordish(a.text) && isWordish(b.text)) {
      out.push(fix("double-space", "punctuation", text, gapStart, b.start, " ", "One space between words"));
    }
  }
  // A missing space after a comma or full stop inside one token: "apples,pears", "end.The".
  for (const t of tokens) {
    if (t.skip) continue;
    const s = t.text;
    // Only one mark inside the token, so "a.b.c", "e.g.," and "U.S." are left alone.
    const inner = [...s.slice(1, -1).matchAll(/[,.]/g)];
    if (inner.length !== 1) continue;
    const at = inner[0]!.index! + 1;
    const left = s.slice(0, at).replace(/^[("'‘“]+/, "");
    const right = s.slice(at + 1).replace(/[)"'’”,.!?;:]+$/, "");
    if (!/^[A-Za-z]{2,}$/.test(left) || !/^[A-Za-z]{2,}$/.test(right)) continue;
    if (s[at] === ",") {
      if (/[A-Z]/.test(left.slice(1)) || /[A-Z]/.test(right.slice(1))) continue; // code: Foo,Bar
    } else {
      // "end.The": the left is a lowercase word, the right a capitalised one (not a domain, a file
      // name or Node.JS).
      if (!/^[a-z]+$/.test(left) || !/^[A-Z][a-z]+$/.test(right) || FILE_PARTS.has(right.toLowerCase())) continue;
    }
    const pos = t.start + at;
    out.push(fix("space-after", "punctuation", text, pos, pos + 1, `${s[at]} `, `Add a space after "${s[at]}"`));
  }
  return out;
}

const FILE_PARTS = new Set(
  "com org net io app dev co uk in us me ai gov edu info biz txt pdf doc docx xls xlsx ppt pptx csv js ts jsx tsx py rb go rs java kt swift md html htm css json xml yml yaml png jpg jpeg gif svg zip mp3 mp4 mov exe sh".split(" "),
);

function isWordish(t: string): boolean {
  return /[A-Za-z]/.test(t);
}

// MARK: -

function fix(
  rule: EnglishRuleId,
  type: "grammar" | "punctuation",
  text: string,
  start: number,
  end: number,
  replacement: string,
  explanation: string,
): EnglishRuleFix {
  // `original` is always the exact span of the text, so a client can anchor the fix.
  return {
    rule_id: rule,
    error_type: type,
    original: text.slice(start, end),
    replacement,
    start_index: start,
    end_index: end,
    explanation,
    confidence: ENGLISH_RULES_CONFIDENCE,
  };
}
