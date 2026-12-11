/*******************************************************************************
 * Copyright (C) 2010 Roger Espel Llima
 * Copyright (c) 2011-2017 Buddhist Digital Resource Center (BDRC)
 *
 * If this file is a derivation of another work the license header will appear below;
 * otherwise, this work is licensed under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with the License.
 *
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 ******************************************************************************/
//
// Modified: ported to TypeScript by Kharag Edition (Yigly Checker), 2026, from the Android keyboard's
// Kotlin port (Android/YiglyChecker/.../keyboard/core/tibetan/WylieConverter.kt), line for line, so the
// website converts Wylie exactly as the keyboards do. Wylie-to-Unicode direction only.
//
// Source: io.bdrc.ewtsconverter.EwtsConverter (https://github.com/buda-base/ewts-converter).
// Behaviour is that of `new EwtsConverter().toUnicode(str, warns, false)`: mode EWTS, check = true,
// check_strict = true, fix_spacing = true, sloppy = false. Curly apostrophes (’ ‘ ʼ) count as the
// a-chung apostrophe, as in jsewts. Tested against the same shared fixtures as both keyboards
// (shared/keyboard-fixtures/ewts-test.txt and wylie-extra.json).
//
// Runs entirely in the browser: no text leaves the page.

import * as T from "./ewts-tables";

export interface WylieResult {
  text: string;
  warnings: string[];
}

/** Converts Extended Wylie (EWTS) to Tibetan Unicode. */
export function wylieToTibetan(wylie: string): string {
  return wylieToTibetanWithWarnings(wylie).text;
}

/** Same, plus the converter's warnings (doubtful syllables, unexpected characters). */
export function wylieToTibetanWithWarnings(wylie: string): WylieResult {
  return toUnicode(normalizingApostrophes(wylie));
}

function normalizingApostrophes(wylie: string): string {
  return /[’‘ʼ]/.test(wylie) ? wylie.replace(/[’‘ʼ]/g, "'") : wylie;
}

/** Java's `String[] tokens` with trailing nulls: reading past the end (or before 0) yields null. */
class Tokens {
  constructor(readonly items: string[]) {}
  get(i: number): string | null {
    return i >= 0 && i < this.items.length ? this.items[i] : null;
  }
}

enum State {
  PREFIX,
  MAIN,
  SUFF1,
  SUFF2,
  NONE,
}

interface WylieStack {
  uniString: string;
  tokensUsed: number;
  singleConsonant: string | null;
  singleConsA: string | null;
  warns: string[];
  visarga: boolean;
}

interface WylieTsekbar {
  uniString: string;
  tokensUsed: number;
  warns: string[];
}

const check = true;
const checkStrict = true;
const fixSpacing = true;

const look = <V>(map: ReadonlyMap<string, V>, s: string | null): V | null => (s === null ? null : (map.get(s) ?? null));
const consonant = (s: string | null) => look(T.consonant, s);
const subjoined = (s: string | null) => look(T.subjoined, s);
const vowel = (s: string | null) => look(T.vowel, s);
const finalUni = (s: string | null) => look(T.finalUni, s);
const finalClass = (s: string | null) => look(T.finalClass, s);
const other = (s: string | null) => look(T.other, s);

function inSetMap(map: ReadonlyMap<string, ReadonlySet<string>>, key: string | null, member: string | null): boolean {
  if (key === null || member === null) return false;
  return map.get(key)?.has(member) === true;
}

const isSpecial = (s: string) => T.special.has(s);
const isSuperscript = (s: string) => T.superscripts.has(s);
const superscript = (sup: string, below: string | null) => inSetMap(T.superscripts, sup, below);
const isSubscript = (s: string) => T.subscripts.has(s);
const subscriptAllowed = (sub: string, above: string | null) => inSetMap(T.subscripts, sub, above);
const isPrefix = (s: string) => T.prefixes.has(s);
const prefix = (pref: string, after: string | null) => inSetMap(T.prefixes, pref, after);
const isSuffix = (s: string | null) => s !== null && T.suffixes.has(s);
const isSuff2 = (s: string) => T.suff2.has(s);
const suff2 = (suff: string, before: string | null) => inSetMap(T.suff2, suff, before);
const removingPlus = (s: string) => s.split("+").join("");

// splitIntoTokens

function splitIntoTokens(str: string): Tokens {
  const tokens: string[] = [];
  let i = 0;
  const maxlen = str.length;
  TOKEN: while (i < maxlen) {
    const c = str[i];
    const mlo = T.tokensStart.get(c);
    if (mlo !== undefined) {
      for (let len = mlo; len >= 2; len--) {
        if (i <= maxlen - len) {
          const tr = str.substring(i, i + len);
          if (T.multiTokens.has(tr)) {
            tokens.push(tr);
            i += len;
            continue TOKEN;
          }
        }
      }
    }
    if (c === "\\" && i <= maxlen - 2) {
      if (str[i + 1] === "u" && i <= maxlen - 6) {
        tokens.push(str.substring(i, i + 6));
        i += 6;
      } else if (str[i + 1] === "U" && i <= maxlen - 10) {
        tokens.push(str.substring(i, i + 10));
        i += 10;
      } else {
        tokens.push(str.substring(i, i + 2));
        i += 2;
      }
      continue TOKEN;
    }
    tokens.push(c);
    i += 1;
  }
  return new Tokens(tokens);
}

function removeInitialSpaces(str: string): string {
  let i = 0;
  while (i < str.length) {
    const code = str.charCodeAt(i);
    if (code === 0x20 || (code >= 0x09 && code <= 0x0d)) i++;
    else return str.substring(i);
  }
  return "";
}

function isCombining(x: string): boolean {
  const v = x.charCodeAt(0);
  // As in the Java original (the second range is empty there too).
  return (v > 0x0f71 && v < 0x0f84) || (v < 0x0f8d && v > 0x0fbc);
}

// toUnicode

function toUnicode(input: string): WylieResult {
  const warns: string[] = [];
  let out = "";
  let line = 1;
  let units = 0;

  let str = input;
  if (fixSpacing) str = removeInitialSpaces(str);

  const tokens = splitIntoTokens(str);
  let i = 0;

  ITER: while (true) {
    let t = tokens.get(i);
    if (t === null) break;

    if (t === "[") {
      let nesting = 1;
      i += 1;
      ESC: while (true) {
        t = tokens.get(i);
        if (t === null) break;
        i += 1;
        if (t === "[") nesting += 1;
        if (t === "]") nesting -= 1;
        if (nesting === 0) continue ITER;
        if (t.startsWith("\\u") || t.startsWith("\\U")) {
          const o = unicodeEscape(warns, line, t);
          if (o !== null) {
            out += o;
            continue ESC;
          }
        }
        out += t.startsWith("\\") ? t.substring(1) : t;
      }
      warnl(warns, line, "Unfinished [non-Converter stuff].");
      break ITER;
    }

    const o = other(t);
    if (o !== null) {
      out += o;
      i += 1;
      units += 1;
      if (t === " " && fixSpacing) {
        while (tokens.get(i) === " ") i += 1;
      }
      continue ITER;
    }

    if (vowel(t) !== null || consonant(t) !== null) {
      const tb = toUnicodeOneTsekbar(tokens, i);
      let word = "";
      for (let j = 0; j < tb.tokensUsed; j++) word += tokens.get(i + j) ?? "";
      out += tb.uniString;
      i += tb.tokensUsed;
      units += 1;
      for (const w of tb.warns) warnl(warns, line, `"${word}": ${w}`);
      continue ITER;
    }

    if (t === "\uFEFF" || t === "\u200B") {
      i += 1;
      continue ITER;
    }

    if (t.startsWith("\\u") || t.startsWith("\\U")) {
      const e = unicodeEscape(warns, line, t);
      if (e !== null) {
        i += 1;
        out += e;
        continue ITER;
      }
    }

    if (t.startsWith("\\")) {
      out += t.substring(1);
      i += 1;
      continue ITER;
    }

    if (t === "\r\n" || t === "\n" || t === "\r") {
      line += 1;
      out += t;
      i += 1;
      if (fixSpacing) {
        while (tokens.get(i) === " ") i += 1;
      }
      continue ITER;
    }

    const c = t.length > 0 ? t.charCodeAt(0) : 0;
    if (isSpecial(t) || (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a)) {
      warnl(warns, line, `Unexpected character "${t}".`);
    }
    out += t;
    i += 1;
  }

  if (units === 0) warns.push("No Tibetan characters found!");
  if (checkStrict && out.length > 0 && isCombining(out[0])) {
    warns.push("String starts with combining character '" + out[0] + "'");
  }
  return { text: out, warnings: warns };
}

const validHex = (t: string) => /^[0-9a-f]*$/.test(t);

/** A Wylie unicode escape (backslash-u + 4 hex digits, or backslash-U + 8): the UTF-16 unit, "" if invalid, or null. */
function unicodeEscape(warns: string[], line: number, t: string): string | null {
  const hex = t.substring(2);
  if (hex.length === 0) return null;
  if (!validHex(hex)) {
    warnl(warns, line, `"${t}": invalid hex code.`);
    return "";
  }
  let value = 0;
  for (const c of hex) {
    const digit = c >= "a" ? c.charCodeAt(0) - 0x61 + 10 : c.charCodeAt(0) - 0x30;
    value = ((value << 4) | digit) >>> 0;
  }
  return String.fromCharCode(value & 0xffff);
}

function warnl(warns: string[], line: number, str: string) {
  warns.push(`line ${line}: ${str}`);
}

// toUnicodeOneStack

function toUnicodeOneStack(tokens: Tokens, start: number): WylieStack {
  const origI = start;
  let i = start;
  let t: string | null;
  let t2: string | null;
  let out = "";
  const warns: string[] = [];

  let consonants = 0;
  let vowelFound: string | null = null;
  let vowelSign: string | null = null;
  let singleConsonant: string | null = null;
  let plus = false;
  let caret = 0;
  const finalFound = new Map<string, string>();

  t = tokens.get(i);
  t2 = tokens.get(i + 1);
  if (t !== null && t2 !== null && isSuperscript(t) && superscript(t, t2)) {
    if (checkStrict) {
      let next = consonantString(tokens, i + 1);
      if (!superscript(t, next)) {
        next = removingPlus(next);
        warns.push(`Superscript "${t}" does not occur above combination "${next}".`);
      }
    }
    out += consonant(t) ?? "";
    consonants += 1;
    i += 1;
    while (tokens.get(i) === "^") {
      caret += 1;
      i += 1;
    }
  }

  MAIN: while (true) {
    t = tokens.get(i);
    if (consonant(t) !== null || (out.length > 0 && subjoined(t) !== null)) {
      const tv = t!;
      out += out.length > 0 ? (subjoined(tv) ?? "") : (consonant(tv) ?? "");
      i += 1;
      if (tv === "a") vowelFound = "a";
      else {
        consonants += 1;
        singleConsonant = tv;
      }
      while (tokens.get(i) === "^") {
        caret += 1;
        i += 1;
      }

      let tPrev = tv;
      for (let z = 0; z < 2; z++) {
        t2 = tokens.get(i);
        if (t2 !== null && isSubscript(t2)) {
          if (t2 === "l" && consonants > 1) break;
          if (checkStrict && !plus) {
            let prev = consonantStringBackwards(tokens, i - 1, origI);
            if (!subscriptAllowed(t2, prev)) {
              prev = removingPlus(prev);
              warns.push(`Subjoined "${t2}" not expected after "${prev}".`);
            }
          } else if (check) {
            if (!subscriptAllowed(t2, tPrev) && !(z === 1 && t2 === "w" && tPrev === "y")) {
              warns.push(`Subjoined "${t2}"not expected after "${tPrev}".`);
            }
          }
          out += subjoined(t2) ?? "";
          i += 1;
          consonants += 1;
          while (tokens.get(i) === "^") {
            caret += 1;
            i += 1;
          }
          tPrev = t2;
        } else break;
      }
    }

    if (caret > 0) {
      if (caret > 1) warns.push('Cannot have more than one "^" applied to the same stack.');
      finalFound.set(finalClass("^") ?? "^", "^");
      out += finalUni("^") ?? "";
      caret = 0;
    }

    t = tokens.get(i);
    if (t !== null && vowel(t) !== null) {
      if (out.length === 0) out += vowel("a") ?? "";
      if (t !== "a") out += vowel(t) ?? "";
      i += 1;
      vowelFound = t;
      if (t !== "a") vowelSign = t;
    }

    t = tokens.get(i);
    if (t !== null && t === "+") {
      i += 1;
      plus = true;
      const tn = tokens.get(i);
      if (tn === null || (vowel(tn) === null && subjoined(tn) === null)) {
        if (check) warns.push('Expected vowel or consonant after "+".');
        break MAIN;
      }
      if (check) {
        const vs = vowelSign;
        if (vowel(tn) === null && vs !== null) {
          warns.push(`Cannot subjoin consonant (${tn}) after vowel (${vs}) in same stack.`);
        } else if (tn === "a" && vs !== null) {
          warns.push(`Cannot subjoin a-chen (a) after vowel (${vs}) in same stack.`);
        }
      }
      continue MAIN;
    }
    break MAIN;
  }

  t = tokens.get(i);
  while (t !== null) {
    const klass = finalClass(t);
    if (klass === null) break;
    const uni = finalUni(t) ?? "";
    const found = finalFound.get(klass);
    if (found !== undefined) {
      if (found === t) warns.push(`Cannot have two "${t}" applied to the same stack.`);
      else warns.push(`Cannot have "${t}" and "${found}" applied to the same stack.`);
    } else {
      finalFound.set(klass, t);
      out += uni;
    }
    i += 1;
    singleConsonant = null;
    t = tokens.get(i);
  }

  if (tokens.get(i) === ".") i += 1;

  if (consonants > 1 && vowelFound === null) {
    if (plus) {
      if (check) warns.push("Stack with multiple consonants should end with vowel.");
    } else {
      i = origI + 1;
      consonants = 1;
      singleConsonant = tokens.get(origI);
      out = consonant(singleConsonant) ?? "";
    }
  }

  if (consonants !== 1 || plus) singleConsonant = null;

  const isA = vowelFound === "a";
  return {
    uniString: out,
    tokensUsed: i - origI,
    singleConsonant: vowelFound !== null ? null : singleConsonant,
    singleConsA: isA ? singleConsonant : null,
    warns,
    visarga: finalFound.has("H"),
  };
}

// toUnicodeOneTsekbar

function toUnicodeOneTsekbar(tokens: Tokens, start: number): WylieTsekbar {
  const origI = start;
  let i = start;
  let t = tokens.get(i);

  let stack: WylieStack | null = null;
  let prevCons: string | null = null;
  let visarga = false;

  let checkRoot = true;
  const consonants: string[] = [];
  let rootIdx = -1;

  let out = "";
  const warns: string[] = [];
  let state = State.PREFIX;

  while (t !== null && (vowel(t) !== null || consonant(t) !== null) && !visarga) {
    if (stack !== null) prevCons = stack.singleConsonant;
    const st = toUnicodeOneStack(tokens, i);
    stack = st;
    i += st.tokensUsed;
    t = tokens.get(i);
    out += st.uniString;
    warns.push(...st.warns);
    visarga = st.visarga;

    if (!check) continue;

    const sc = st.singleConsonant;
    if (state === State.PREFIX && sc !== null) {
      consonants.push(sc);
      if (isPrefix(sc)) {
        let next: string | null = t;
        if (checkStrict) next = consonantString(tokens, i);
        if (next !== null && !prefix(sc, next)) {
          const n2 = removingPlus(next);
          warns.push(`Prefix "${sc}" does not occur before "${n2}".`);
        }
      } else {
        warns.push(`Invalid prefix consonant: "${sc}".`);
      }
      state = State.MAIN;
    } else if (sc === null) {
      state = State.SUFF1;
      if (rootIdx >= 0) {
        checkRoot = false;
      } else {
        const sca = st.singleConsA;
        if (sca !== null) {
          consonants.push(sca);
          rootIdx = consonants.length - 1;
        }
      }
    } else if (state === State.MAIN) {
      warns.push(`Expected vowel after "${sc}".`);
    } else if (state === State.SUFF1) {
      consonants.push(sc);
      if (checkStrict && !isSuffix(sc)) warns.push(`Invalid suffix consonant: "${sc}".`);
      state = State.SUFF2;
    } else if (state === State.SUFF2) {
      consonants.push(sc);
      if (isSuff2(sc)) {
        if (!suff2(sc, prevCons)) {
          warns.push(`Second suffix "${sc}" does not occur after "${prevCons ?? "null"}".`);
        }
      } else if (!T.affixedSuff2.has(sc) || prevCons !== "'") {
        warns.push(`Invalid 2nd suffix consonant: "${sc}".`);
      }
      state = State.NONE;
    } else if (state === State.NONE) {
      warns.push(`Cannot have another consonant "${sc}" after 2nd suffix.`);
    }
  }

  const last = stack;
  if (state === State.MAIN && last !== null) {
    const sc = last.singleConsonant;
    if (sc !== null && isPrefix(sc)) warns.push(`Vowel expected after "${sc}".`);
  }

  if (check && warns.length === 0 && checkRoot && rootIdx >= 0) {
    if (consonants.length === 2 && rootIdx !== 0 && prefix(consonants[0], consonants[1]) && isSuffix(consonants[1])) {
      warns.push('Syllable should probably be "' + consonants[0] + "a" + consonants[1] + '".');
    } else if (consonants.length === 3 && isPrefix(consonants[0]) && suff2("s", consonants[1]) && consonants[2] === "s") {
      const cc = consonants.join("").replace(/[‘’]/g, "'");
      const expectKey = T.ambiguousKey.get(cc);
      if (expectKey !== undefined && expectKey !== rootIdx) {
        warns.push('Syllable should probably be "' + (T.ambiguousWylie.get(cc) ?? "null") + '".');
      }
    }
  }

  return { uniString: out, tokensUsed: i - origI, warns };
}

function consonantString(tokens: Tokens, start: number): string {
  const out: string[] = [];
  let i = start;
  while (true) {
    const t = tokens.get(i);
    if (t === null) break;
    i += 1;
    if (t === "+" || t === "^") continue;
    if (consonant(t) === null) break;
    out.push(t);
  }
  return out.join("+");
}

function consonantStringBackwards(tokens: Tokens, start: number, origI: number): string {
  const out: string[] = [];
  let i = start;
  while (i >= origI) {
    const t = tokens.get(i);
    if (t === null) break;
    i -= 1;
    if (t === "+" || t === "^") continue;
    if (consonant(t) === null) break;
    out.unshift(t);
  }
  return out.join("+");
}
