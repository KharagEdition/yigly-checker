# 04 — Tibetan orthography rules and existing tools (research for Yigly rule layer)

Date: 2026-11-09. Scope: team spec section 5 (letter genders, prefix tables) and section 7 (botok),
Part A (syllable orthography a program can check), Part B (tools, data, licences).
All statements are restated in my own words. Items I could not confirm from a source are marked UNVERIFIED.

## Main sources

- **[RH18]** Élie Roux and Hélios Hildt (BDRC), "Algorithmic description of the decomposition and checking
  of a Classical Tibetan written syllable", *Himalayan Linguistics* 17(1): 50–66, 2018.
  https://escholarship.org/uc/item/70z8069f (paper is CC BY-NC-ND 4.0; we only use the *facts*,
  which are not copyrightable, and restate them; do not copy its tables verbatim into the product).
  They compared Tournadre & Dorje 2005, Beyer 1992, Bacot, Das, Si tu Paṇ chen, Tshe tan zhabs drung 2003
  and checked against dictionaries and the Derge Kangyur. Their decomposition rules match 100% of ~18,000
  syllables.
- **[ER-SC]** Élie Roux, `tibetan-spellchecker` repo, README: "All files in this repository are under
  Creative Commons CC0 license". https://github.com/eroux/tibetan-spellchecker (syllable lists in
  `syllables/`: root.txt, exceptions.txt, rare.txt, wasurs.txt, suffixes.json, proper-names.txt).
- **[G25]** C. A. Geissler, "Why Tibetan consonants have five genders", NAAHoLS 2025 abstract,
  https://cageissler.github.io/files/NAAHoLS_2025_abstract.pdf (Tables 1–2: gender of each letter as
  root, as prefix and as suffix, per the *rtags kyi 'jug pa*).
- **[BOTOK]** https://github.com/OpenPecha/Botok — `botok/__init__.py` and `botok/tokenizers/token.py`
  read on 2026-11-09; earlier licence research in repo `benchmark/research/segmenter/REPORT.md`.

---

## 1. Check of the team spec

### 1.1 Prefix + root tables

Reference (all grammars agree, [RH18] §2.2.5): a prefix written directly before a root that has
**no superscript and no subscript** can only be:

| Prefix | Roots it may stand before (bare root) | Count |
|---|---|---|
| ག | ཅ ཉ ཏ ད ན ཙ ཞ ཟ ཡ ཤ ས | 11 |
| ད | ཀ ག ང པ བ མ | 6 |
| བ | ཀ ག ཅ ཏ ད ཙ ཞ ཟ ཤ ས | 10 |
| མ | ཁ ག ང ཆ ཇ ཉ ཐ ད ན ཚ ཛ | 11 |
| འ | ཁ ག ཆ ཇ ཐ ད ཕ བ ཚ ཛ | 10 |

The counts 11/6/10/11/10 are also given by an independent Chinese-language description found in the
search (not opened in full; consistent).

Prefix + **stacked** root (full list from the 18th-c. Si tu list reproduced in [RH18] §2.2.6 and its
appendix; glyphs in the PDF are font-mangled, I resolved them by alphabetical position, so treat the
exact membership of the rarer items as "high confidence, re-check against [ER-SC] root.txt"):

- ད + root + subscript: དཀྱ དཀྲ དགྱ དགྲ དཔྱ དཔྲ དབྱ དབྲ དམྱ. (ད never with a superscript.)
- མ + root + subscript: མཁྱ མཁྲ མགྱ མགྲ. (No superscript.)
- འ + root + subscript: འཁྱ འཁྲ འགྱ འགྲ འདྲ འཕྱ འཕྲ འབྱ འབྲ. (No superscript.)
- ག: **never** with a superscript or a subscript (no གཀྱ, no གསྐ …).
- བ + root + subscript: བཀྱ བཀྲ བཀླ བགྱ བགྲ བཟླ བསྲ བསླ (བཀླ is rare: བཀླག, བཀླགས and a few verb forms).
- བ + superscript + root (the only prefix allowed with a superscript, [RH18] §2.2.6 "prefixes ག ད མ
  འ cannot appear when a superscribed letter is present"):
  - with ར: བརྐ བརྒ བརྔ བརྗ བརྙ བརྟ བརྡ བརྣ བརྩ བརྫ བརླ (and stacks with ཡ: བརྐྱ བརྒྱ)
  - with ལ: བལྟ བལྡ
  - with ས: བསྐ བསྒ བསྔ བསྙ བསྟ བསྡ བསྣ བསྩ (and བསྐྱ བསྐྲ བསྒྱ བསྒྲ)
  - Not allowed: བ before any བ-row root (བརྦ, བསྦ, བསྨ …), བལྐ/བལྕ/བལྷ etc.

| Claim (team spec / other version) | Verdict | Correction | Source |
|---|---|---|---|
| ག allows ཅ ཉ ཏ ད ན ཙ ཞ ཟ ཡ ཤ ས (other version) | **VERIFIED** | — | [RH18] §2.2.5 |
| ག allows ཅ ཏ ཙ, ཇ ད ཛ, ཉ ན, ཞ ཟ ཡ ཤ ས (spec.txt §5.2) | **WRONG** | Remove ཇ and ཛ: གཇ and གཛ do not exist. | [RH18] §2.2.5 |
| ད allows ཀ ག ང པ བ མ | **VERIFIED** | Add: ད also stands before subscribed stacks དཀྱ དཀྲ དགྱ དགྲ དཔྱ དཔྲ དབྱ དབྲ དམྱ. | [RH18] §2.2.5–6 |
| བ allows ཀ ག ཅ ཇ ཉ ཏ ད ན ཙ ཛ ཞ ཟ ར ལ ཤ ས (other version) | **WRONG** | Bare roots: only ཀ ག ཅ ཏ ད ཙ ཞ ཟ ཤ ས. ཇ ཉ ན ཛ (and ང) occur after བ **only under a superscript** (བརྗ, བརྙ/བསྙ, བརྣ/བསྣ, བརྫ, བརྔ/བསྔ). ར and ལ are never a root after བ; they appear only as superscripts (བརྒ, བལྟ) or as a suffix in a 2-letter syllable (བར = root བ + suffix ར; བལ = root བ + suffix ལ). Tournadre & Dorje list ང ཇ ཉ ན ཛ for བ, and that is exactly the source of this confusion. | [RH18] §2.2.5 (explicit discussion of the Tournadre & Dorje difference) |
| བ allows ཀ ཅ ཏ ཙ (with subscript), ག ཇ ད ཛ, ང ཉ ན, ར ལ ས (spec.txt §5.2) | **WRONG** | Same as above, plus: ཀ ཅ ཏ ཙ do **not** need a subscript (བཀའ, བཅུ, བཏང, བཙན are plain), and it omits ཞ ཟ ཤ (བཞི, བཟང, བཤད). It also contradicts its own rule ("བ attaches only to non-masculine roots") by listing masculine ཀ ཅ ཏ ཙ. | [RH18] |
| འ allows ཁ ག ཆ ཇ ཐ ད ཕ བ ཚ ཛ | **VERIFIED** | Add stacked: འཁྱ འཁྲ འགྱ འགྲ འདྲ འཕྱ འཕྲ འབྱ འབྲ. | [RH18] |
| མ allows ཁ ག ང ཆ ཇ ཉ ཐ ད ན ཚ ཛ | **VERIFIED** | Add stacked: མཁྱ མཁྲ མགྱ མགྲ. | [RH18] |
| "ག and ད never overlap" | **VERIFIED** | The two sets are disjoint. | [RH18] |
| "If text has གཀ or དཅ, flip the prefix" (auto-fix) | **WRONG as an auto-fix** | Flip is not unique: དཅ → གཅ **or** བཅ (both valid: གཅིག "one", བཅུ "ten"); གཀ → དཀ **or** བཀ (དཀར, བཀའ). It may also be a different typo altogether (dropped vowel, wrong root). Make it FLAG-ONLY with ranked suggestions, checked against a word list. Also note 2-letter syllables are root+suffix, so གད, དག, བར etc. must not be flagged: only flag when the second letter cannot be a suffix (གཀ, དཅ) or a 3+ letter syllable decomposes badly. | [RH18] §3.1 rule 7 |
| "Prefixes cannot attach arbitrarily … compatibility matrix" derived from gender | **Misleading** | The real constraint is a closed empirical list (above). Gender theory (*rtags 'jug*) describes which prefix goes with which root **in verb morphology** (tense/voice prefixes), and [G25] notes "underlying" clusters such as གཉིས, དམག break the gender pattern. Code the list, not the gender rule. | [G25], [RH18] |

### 1.2 Gender tables (spec.txt §5.1–5.3)

Genders do not help a validator; they are reported only because the spec states them as facts.

| Claim | Verdict | Note / source |
|---|---|---|
| Root pho: ཀ ཅ ཏ པ ཙ | VERIFIED | [G25] Table 1 |
| Root ma ning: ཁ ཆ ཐ ཕ ཚ | VERIFIED | [G25] |
| Root mo (11): ག ཇ ད བ ཛ ཝ ཞ ཟ འ ཡ ཤ | **WRONG vs [G25]** | [G25] has 12 feminine: the spec's 11 **plus ས**. |
| Root shin tu mo: ང ཉ ན མ | VERIFIED | [G25] |
| Root mo gsham (5): ར ལ ས ཧ ཨ | **WRONG vs [G25]** | [G25] lists 4: ར ལ ཧ ཨ (ས is feminine). Tibetan textbooks may vary; UNVERIFIED which is "the" standard — irrelevant to code. |
| Prefix genders: བ pho; ག ད ma ning; འ mo; མ shin tu mo | VERIFIED | [G25] Table 2 (as prefix: ག NB, ད NB, བ M, མ VF, འ F) |
| Suffix genders: pho ག ད ས; mo བ མ; ma ning ང ན འ ར ལ | **WRONG vs [G25]** | [G25] Table 2 as coda: masculine ག ད བ ས; feminine ང མ འ; neuter ན ར ལ. The spec moves བ to mo and ང, འ to ma ning. UNVERIFIED against a Tibetan-language primary text; again irrelevant to code (particle choice is coded per suffix letter directly). |

### 1.3 Other structural claims in the spec

| Claim | Verdict | Note |
|---|---|---|
| 10 suffixes ག ང ད ན བ མ འ ར ལ ས | VERIFIED | [RH18] §2.2.1 |
| Post-suffix ས only after ག ང བ མ | VERIFIED | [RH18] §2.2.7 |
| da-drag ད after ན ར ལ, archaic | VERIFIED as archaic | [RH18] fn.5: Old Tibetan only; [ER-SC] excludes da-drag forms. Do **not** accept ནད/རད/ལད as post-suffix in modern text (e.g. ཀུནད is not modern). |
| Open syllable behaves like འ for particles | VERIFIED (for particle choice) | matches `isOpen()` in `syllables.ts`. |
| 7 slots: prefix, superscript, root, subscript, vowel, suffix, post-suffix | Incomplete | Also needs: wasur (ྭ) as a separate slot, affixed particles (འི འོ འུ འང འམ ར ས) and the special suffix འུ ([RH18] §2.1.2). |

### 1.4 Section 7: "run botok (Python) for segmentation"

| Claim | Verdict | Note |
|---|---|---|
| `from botok import Word, StackedTok` | **WRONG** | Neither name exists in botok's `__init__.py` (exports include `WordTokenizer`, `Token`, `SylComponents`, `BoSyl`, `tokenize_in_stacks`, `Text`, `normalize_unicode`). Hallucinated API. |
| `token.to_suffix` | **WRONG** | `Token` has `text, lemma, pos, affix, affix_host, affixation, syls, text_unaffixed, skrt, …`; no suffix attribute. Suffix must be computed from the syllable ourselves (we already do: `finalClass()` in `backend/src/utils/tibetan/syllables.ts`). |
| `extract_suffix` returns `to_suffix[0]` | **WRONG (logic)** | Uses the *first* suffix; the spec's own §2 says a post-suffix ས governs particle choice (ལེགས → ཀྱི/ཀྱིས/སུ, not གི). Also the maps are keyed by Wylie names while the function would return Tibetan letters, and unknown keys silently default to གི. |
| "Use botok for word segmentation" in our TypeScript backend | **Not recommended now** | Our own measurements (`docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md` §7): own JS segmenter 0.4 ms/1k chars, +3 MB, F1 0.995 vs botok; botok 37 ms, 230–245 MB, needs a Python sidecar. Word segmentation does not locate errors better than the syllable diff. Every rule in this document works at syllable level and needs no segmenter. |
| Licence | **Risk stays** | botok code: Apache-2.0 (OK). botok-data: no LICENSE; README says "public domain unless indicated otherwise"; `tsikchen` list derives from a copyrighted 1985 dictionary. New finding: the `ancient`/`exceptions` lists came from `eroux/tibetan-spellchecker`, whose README **does** state CC0 for all files (our earlier REPORT.md said "licence not stated"; that can be corrected). |

**Verdict on section 7:** do not add a Python botok service. If word boundaries are needed later, keep the
own JS segmenter, but build its dictionary from licence-clean data (CC0 [ER-SC] syllable lists, our own
corpus counts, or a licensed Monlam list) instead of botok-data's `tsikchen`.

---

## 2. Part A — orthography a program can check from letters alone

### 2.0 Key finding: we already ship the right data on mobile

`iOS/Packages/YiglyCore/Sources/YiglyCore/Tibetan/TibetanSyllableRules.swift` (and the Kotlin twin
`Android/.../keyboard/core/tibetan/TibetanSyllableRules.kt`) are **generated** by `tools/tibetan-lm`
(`python -m ylm.syllables`) from `eroux/tibetan-spellchecker/syllables/*.txt` (CC0). They hold:
`rootsA` (root may take any vowel + any ending except suffix འ), `rootsNB` (prefix + bare root: needs a
vowel or suffix; may take suffix འ), `rootsC` (closed list: only affixed particles may follow; wasur and
-འུ forms), `rootsAlone` (whole syllables). `shared/keyboard-fixtures/tibetan-script.json` already
tests `isStandard` / `isPlausible`. **The backend validator should be a TypeScript generation target of
the same tool + the same fixtures**, not a fresh table typed by hand (and certainly not the spec's tables).

The ending classes come from `suffixes.json` (CC0): class A = "" or ག གས ང ངས ད ན བ བས མ མས ལ ར ས
and the affixed particles འི འོ འང འམ (and combinations འིའོ, འིའམ …), each with or without one of the
vowels ི ུ ེ ོ. Class C = only "" and affixed particles. Archaic da-drag and -འིས are excluded on
purpose ([ER-SC] README).

### 2.1 Full combination tables (reference, from [ER-SC] root.txt, confirmed by [RH18])

**Superscript + root** (no prefix):
- ར (12): རྐ རྒ རྔ རྗ རྙ རྟ རྡ རྣ རྦ རྨ རྩ རྫ — plus with ཡ: རྐྱ རྒྱ རྨྱ; with ལ: རླ
- ལ (10): ལྐ ལྒ ལྔ ལྕ ལྗ ལྟ ལྡ ལྤ ལྦ ལྷ
- ས (11): སྐ སྒ སྔ སྙ སྟ སྡ སྣ སྤ སྦ སྨ སྩ — plus with ཡ: སྐྱ སྒྱ སྤྱ སྦྱ སྨྱ; with ར: སྐྲ སྒྲ སྤྲ སྦྲ
  (rare སྨྲ and སྣྲ are in [ER-SC] exceptions only: སྨྲ "speak" and derivatives; སྣྲོན, སྣྲུབས, སྣྲེལ)

**Root + subscript**:
- ཡ (7): ཀྱ ཁྱ གྱ པྱ ཕྱ བྱ མྱ
- ར (regular 9): ཀྲ ཁྲ གྲ དྲ པྲ ཕྲ བྲ སྲ ཧྲ; exceptions only: ཏྲ (ཏྲ, ཏྲེས), ཐྲ (ཐྲིག), མྲ (ཨ་མྲ)
- ལ (6): ཀླ གླ བླ ཟླ རླ སླ
- ཝ (wasur ྭ): closed list of about 25 syllables (ཀྭ ཁྭ གྭ གྲྭ ཉྭ དྭོ དྭངས དྭགས དྲྭ ཕྱྭ རྩྭ ཚྭ ཚྭབ ཞྭ ཟྭ
  རྭ ལྭ ཤྭ སྭོ བསྭ བསྭོ ཧྭ ཧྭག ཧྭགས …) — treat as a word list, not a rule ([RH18] §2.2.4).

**Prefix + root**: see §1.1. Rules a program can state directly:
1. ག ད མ འ never take a superscript ([RH18] §2.2.6); only བ does, and only over the stacks listed in §1.1.
2. ག never takes a subscripted root.
3. No prefix stands before a root from its own column/row (FPMT introduction to prefixes; e.g. no བབ,
   བཔ, དཏ, གཀ). This is a mnemonic; the closed list is the authority.

**Suffixes**: first suffix ∈ {ག ང ད ན བ མ འ ར ལ ས}; second suffix ས only after ག ང བ མ; first suffix
འ only in a syllable with a prefix, no super/subscript and no vowel sign: exactly 48 forms (དཀའ བཀའ
མཁའ འཁའ དགའ … གཡའ གཤའ བཤའ གསའ བསའ) plus archaic/onomatopoeic exceptions ([RH18] §2.2.7).

### 2.2 Finding the root letter (ambiguity) — [RH18] §3.1, rules applied in order

1. A stack with a superscript, subscript or wasur is the root stack (དབྱངས → བྱ).
2. Else a consonant other than འ that carries a vowel sign is the root (གཞི → ཞ).
3. Vowel on a first-position འ → འ is root (འོད).
4. Vowel on a non-initial འ → root is the letter before the first vowelled འ (མའིའོ → མ).
5. 3–4 letters ending in འང / འམ → root is right before it (བའམ → བ).
6. One letter → it is the root.
7. **Two letters → the first is the root** (བར, དག, གད: second letter is a suffix).
8. Four letters → the second is the root (བཟབས → ཟ).
9. Three letters not ending in ས → the second is the root (བཟའ → ཟ).
10. Three letters ending in ས, and letter 1 cannot prefix letter 2 → first is root (ཐགས → ཐ).
11. Three letters ending in ས, letter 2 not in {ག ང བ མ} → second is root (གནས → ན).
12. Otherwise ambiguous — only 9 syllables: མངས མགས དབས དངས དགས དམས བགས འབས འགས.
    Most-likely reading ([RH18] §3.2): མངས→མ, འབས→བ, མགས→མ, བགས→བ, འགས→ག, དབས→བ, དགས→ག,
    དངས→ད (and དངས is usually a misspelling of དྭངས), དམས→མ.

So for the brief's examples: **དག** = root ད + suffix ག; **དགས** = prefix ད + root ག + suffix ས (most
likely); **གད** = root ག + suffix ད; **བགས** = root བ + suffix ག + post-suffix ས; **མངས** = root མ + ང +
ས (intuitive reading; prefix མ + root ང also attested); **འགས** = prefix འ + root ག + suffix ས.
For particle choice none of this matters (all nine end in ས), which is why `finalClass()` in
`syllables.ts` is correct without it. It matters for the validator and for explanations.

### 2.3 Rules (ORTH-xx)

Check types: N = Unicode normalisation (silent, before diffing); S = single-syllable check;
X = cross-syllable / punctuation check; L = needs a lexicon. AUTO-FIX means we may change the text
without asking; everything else is shown to the user as a suggestion.

| ID | Rule (plain English) | Examples (bad → good) | Type | False-positive risk | Action |
|---|---|---|---|---|---|
| ORTH-01 | Decompose composite vowel signs and precomposed aspirates: U+0F73 → 0F71 0F72, U+0F75 → 0F71 0F74, U+0F81 → 0F71 0F80, U+0F76 → 0FB2 0F80, U+0F78 → 0FB3 0F80; གྷ U+0F43, ཌྷ 0F4D, དྷ 0F52, བྷ 0F57, ཛྷ 0F5C, ཀྵ 0F69 and subjoined 0F93 0F9D 0FA2 0FA7 0FAC 0FB9 → base + ྷ U+0FB7 / ྵ U+0FB5. NFC already does all of these (checked with Python `unicodedata`, UCD 16.0). U+0F77/U+0F79 are deprecated ("use strongly discouraged", Unicode ch.13) and only compatibility-decompose, so map them explicitly. Apply to **both** user text and model output before any diff. | ཀཱི (0F73) → ཀཱི (0F71 0F72) | N | none (invisible) | AUTO-FIX silently (keep an offset map) |
| ORTH-02 | Mark order inside a stack: head consonant, subjoined consonants, a-chung U+0F71, vowel sign, then marks (ཾ ྃ ཿ ༹). A vowel typed before a subjoined letter (ཀ ི ྱ) renders with a dotted circle. NFC fixes order only among combining marks (ccc: 0F71=129, ི ེ ོ ྀ=130, ུ=132, ༹=216, so ུ+ི becomes ི+ུ), **not** vowel-before-subjoined, because subjoined letters have ccc 0. | ཀ ི ྱ → ཀྱི | N/S | Low, if we only reorder when the result validates | AUTO-FIX if result validates, else FLAG |
| ORTH-03 | One vowel sign per native syllable. Two identical vowels = double key press; two different = typo. | ལུུས → ལུས; སྐོུ → FLAG | S | Sanskrit (exempt via ORTH-12) | identical: AUTO-FIX; different: FLAG |
| ORTH-04 | Tsheg hygiene: collapse ་་ → ་; U+0F0C (non-breaking tsheg) only between ང and a shad, elsewhere → U+0F0B; no tsheg before shad except after ང (ཀ་། → ཀ།, ང། → ང་།). Unicode ch.13 states the ང rule and that U+0F0C "is not for general use". | ཡིན་། → ཡིན། ; ང། → ང་། | X | Low | AUTO-FIX |
| ORTH-05 | Fixed-form letters (U+0F6A ཪ, U+0FBA ྺ, U+0FBB ྻ, U+0FBC ྼ) and full-size a-chung U+0FB0 are for transliteration only (Unicode ch.13). Inside an otherwise native syllable they are look-alike substitutions. | ཪྒྱ → རྒྱ; ཀྻ → ཀྱ | N/S | Sanskrit/Chinese transliteration (keep when syllable is ORTH-12) | FLAG; AUTO-FIX only if the normalised syllable is in the native list |
| ORTH-06 | Look-alikes: Latin '.' '·' (U+00B7) used as tsheg; Latin ':' for visarga ཿ; ASCII digits mixed into Tibetan digit strings; ༀ U+0F00 vs ཨོཾ (compare as equal in diffs); ྀ (reversed gigu U+0F80) in a native word where ི is meant (lucene-bo also "normalizes gigus"). | ཡིན·པ → ཡིན་པ; ཀྀ → ཀི | N/S | ྀ is correct in Sanskrit (ཀྀ for ṛ) | FLAG; gigu AUTO-FIX only when the syllable is otherwise native-valid |
| ORTH-07 | **Syllable validator**: decompose (§2.2); the root stack must be in rootsA / rootsNB / rootsC / rootsAlone and the ending must be allowed for its class (suffixes.json). Covers impossible prefix, superscript, subscript, suffix and post-suffix in one check. | གཀར, བཇ, ཀཀ, ལྨ → FLAG | S | Medium: proper names, Chinese/English loans in Tibetan script, abbreviations (bsdus yig), Old Tibetan. Run ORTH-12 first; allow a user/app exception list. | FLAG-ONLY, with ORTH-18 suggestions |
| ORTH-08 | Prefix–root explanation: when ORTH-07 fails on the prefix, name the prefixes that root allows (§1.1) and offer those that make a known word. Never auto-flip (§1.1: དཅ → གཅ **or** བཅ). | གཀོན → དཀོན; དཅིག → གཅིག | S+L | Low for the flag; high for an unchecked auto-fix | FLAG + ranked suggestions |
| ORTH-09 | Suffix letter: must be one of the 10; second suffix only ས after ག ང བ མ; da-drag (ད after ན ར ལ) is archaic. | ཡོཀ, ཡིནས → FLAG; གྱུརད → info note | S | da-drag is correct in classical quotations | FLAG (da-drag as info only) |
| ORTH-10 | Suffix འ: only in the 48 prefix + bare-root forms; after a vowel sign, འ can only begin an affixed particle (འི འོ འུ འང འམ). | ཀའ, མིའ, སྐའ → FLAG; མིའི ok | S | Very low (attested exceptions are archaic/onomatopoeic: དམེའ, བརྡའ, མེའ) | FLAG |
| ORTH-11 | Merged syllables (missing tsheg): an invalid syllable that splits into two valid syllables. | བཀྲཤིས → བཀྲ་ཤིས | S+L | Medium: several splits possible; require both halves valid **and** the pair known to a lexicon/LM | FLAG with suggestion; never AUTO-FIX |
| ORTH-12 | **Exemption: Sanskrit, mantra, transliteration.** Skip ORTH-03, 07–11 for a syllable that contains any of: subjoined ྷ U+0FB7 or ྵ U+0FB5; retroflex ཊ ཋ ཌ ཎ ཥ (U+0F4A–0F4E, 0F65) or their subjoined forms; a-chung U+0F71; ཾ U+0F7E, ྂ U+0F82, ྃ U+0F83, ཿ U+0F7F, ྄ U+0F84, ༹ U+0F39; ྀ ཻ ཽ; ༀ U+0F00; a stack of 3+ consonants not in the native list (ཛྙ, ཏྟ). The keyboard's `isPlausible` is the model. Exception inside the exemption: ཌ / ཊ / གྶ after a valid onset is a scribal abbreviation of གས (lucene-bo `gs` flag: སོཌ = སོགས) → FLAG "abbreviation". | ཧཱུྃ, ཨོཾ, བཛྲ, ཀྵ, ཛྙཱ, སྭཱ་ཧཱ — no flag | S | Misses real typos that happen to contain ཾ etc.; acceptable | skip |
| ORTH-13 | Numbers: Tibetan digits U+0F20–0F29 form their own token; no letters inside a digit run; half-numbers U+0F2A–0F33 only as the last digit (Unicode ch.13); do not mix ASCII and Tibetan digits in one number. | ༢༠2༥ → FLAG | S | Low | FLAG |
| ORTH-14 | Shad after ག/ཀ: a double shad after ཀ or ག is written as a single shad (Unicode ch.13). Many teachers also omit the shad after a final ག. | ཀ༎ | X | **UNVERIFIED** as a hard rule; modern typing usually keeps ། | FLAG-ONLY, low priority, behind a setting |
| ORTH-15 | Wylie leftovers: Latin letters, `+`, `.`, `'`, `~`, `^` touching Tibetan letters (EWTS input that did not convert). | བཀྲa → FLAG | S | Low; mixed Tibetan–English separated by spaces is legitimate | FLAG |
| ORTH-16 | Full letter instead of subjoined (missed subjoin/shift key) or the reverse: if a syllable is invalid and replacing one letter by its subjoined form (or vice versa) gives a valid syllable, suggest it. | སཀད → སྐད; ཀཡི → ཀྱི; བསགྲུབས → བསྒྲུབས | S(+L) | Low when the candidate is a known syllable; both readings can be valid (གཡ vs གྱ) | FLAG + suggestion; AUTO-FIX only with exactly one lexicon-confirmed candidate |
| ORTH-17 | Wasur and a-chung confusion: full ཝ for ྭ (ཚཝ → ཚྭ); a-chung ཱ vs letter འ; ོ vs ཽ, ེ vs ཻ. | ཚཝ → ཚྭ | S | Sanskrit | FLAG |
| ORTH-18 | Suggestion generator for any FLAG: component-level edit distance 1 (change prefix, add/remove superscript, swap subscript ཡ↔ར, vowel swap, suffix swap), restricted to valid syllables, ranked by syllable frequency from our own corpus. | — | L | n/a (suggestions only) | — |

Out of scope for letters-only (needs a lexicon/LM): homophone spellings (རྒ/སྒ/བརྒ/བསྒ, ཀྱ/ཅ, ཕྱ/ཆ,
བྱ/ཇ, མྱ/ཉ, དབ/ཝ), valid-but-wrong verb stems (བསྒྲུབ vs སྒྲུབ; use Hill's CC0 verb list), EWTS
ambiguity g.y vs gy (གཡ vs གྱ, both valid stacks).

### 2.4 Typing-mistake sources (what the evidence supports)

- **Published taxonomies**: TiSpell (Liu et al., 2025, https://arxiv.org/abs/2505.08037) synthesises 9
  corruption types: character deletion, insertion, "case" substitution (root ↔ subjoined form, = ORTH-16),
  homoglyph substitution (ORTH-05/06), transposition inside a syllable (ORTH-02), a character moved to the
  next syllable, syllable deletion, syllable transposition, syllable merging (ORTH-11). The real-world
  test set is 1,000 web sentences, with no per-type frequencies. A MATEC 2021 paper ("Analysis on types of
  spelling errors in true Tibetan characters", doi 10.1051/matecconf/202133606019) splits errors into
  non-word, real-word and punctuation errors; I could not open the full text (HTTP 403), so its sub-types
  are UNVERIFIED.
- **Keyboards**: the root↔subjoined error is structural to every Tibetan layout, because subjoined
  letters are a separate mode (Yigly keyboard: `subjoin` key; Windows and Monlam layouts use a modifier).
  Exact key adjacency on the Monlam and Windows "Tibetan (PRC)" layouts is UNVERIFIED here; take it from
  the layout files before writing adjacency-based rules.
- **Wylie (EWTS)**: typical errors are a missing `.` (g.yang vs gyang), `'` vs `a`, a missing `+` in
  Sanskrit stacks, capitals producing retroflex letters (T → ཊ), and `w`/`v`. The Apache-2.0 npm package
  `tibetan-ewts-converter` already emits warnings for illegal sequences (`check`, `check_strict`); reuse
  those for this layer.

---

## 3. Part B — existing tools and data, with licences

Licence facts below were read from each repo's README and from the GitHub API `license.spdx_id`
(2026-11-09). "README says" means there is no LICENSE file GitHub can detect; a licence statement in the
README is still a grant, but ask the author to add a LICENSE file before we depend on it.

| Resource | URL | What it does | Code licence | Data licence | Commercial use? | Quality / notes |
|---|---|---|---|---|---|---|
| tibetan-spellchecker (Élie Roux, BDRC) | https://github.com/eroux/tibetan-spellchecker | Syllable lists (roots, exceptions, rare, wasurs, proper names, Dzongkha) + suffix classes; the data behind [RH18] | — | **CC0** (README: "All files in this repository are under Creative Commons CC0 license"; no LICENSE file, GitHub shows none) | **Yes** | High: checked against dictionaries and the Kangyur; already used by our keyboards |
| hunspell-bo | https://github.com/eroux/hunspell-bo | Hunspell .aff/.dic built from the above (syllable level only) | CC0 (GitHub: CC0-1.0) | CC0 | **Yes** | Syllable-level only; no word check. We need not run Hunspell: the lists are enough |
| tibetan-spellchecker-py | https://github.com/eroux/tibetan-spellchecker-py | Python syllable spell checker | MIT | uses CC0 lists | Yes (read only; we write TS) | Reference implementation of [RH18] decomposition |
| RH18 paper | https://escholarship.org/uc/item/70z8069f | The rules (decomposition, ambiguity, exceptions) | — | CC BY-NC-ND 4.0 | Facts yes, text no | Primary source for §1–2 of this doc; restate, do not copy |
| botok | https://github.com/OpenPecha/Botok (now WeBuddhist/Botok) | Python word tokenizer, POS, lemma | Apache-2.0 | — | Code yes | Good segmenter, but Python, 230+ MB; spec's API names are wrong (§1.4) |
| botok-data | https://github.com/Esukhia/botok-data | Word lists for botok | — | README: "Unless indicated otherwise, all files are in the public domain"; no LICENSE file. Exceptions: `Tibetan.DICT` CC-BY 4.0 (ACTib); `tsikchen` = word list from a copyrighted 1985 dictionary (their opinion: bare list not copyrightable); `frequency/mgd.txt` and `trie/mgd.txt` = **Monlam Grand Dictionary** with frequencies (provenance "XXX", undocumented); `modern_botok` pack compiled from Christian Steinert's collection, whose README says dictionary copyright stays with the respective authors | **No (until legal review)** | New since our REPORT.md: the Monlam- and Steinert-derived lists add risk beyond `tsikchen` |
| botok-js | (GitHub, moksamedia/botok-js) | JS port of botok | Apache-2.0 (`private`, not on npm) | same as botok-data | Code yes, data no | One author; see REPORT.md |
| pyewts | https://github.com/OpenPecha/pyewts (now WeBuddhist/pyewts) | Unicode ↔ EWTS (Python) | Apache-2.0 | — | Yes | Python only |
| ewts-converter (THL/BDRC Java) | https://github.com/buda-base/ewts-converter | Reference EWTS converter (Roger Espel Llima, THL heritage) | Apache-2.0 | — | Yes | The reference for EWTS; source of the jsewts test vectors we already use |
| tibetan-ewts-converter (npm) | https://github.com/rogerespel/ewts-js | JS EWTS ↔ Unicode + phonetics, with illegal-sequence warnings | Apache 2.0 (npm `license`) | — | **Yes**, and it is JS | Best fit for ORTH-15 / Wylie checks in the TS backend |
| lucene-bo (BDRC) | https://github.com/buda-base/lucene-bo | Java syllable tokenizer, Unicode/lenient normalisation (retroflex fold, ཪ→ར, gigu, a-chung), affixed-particle stripping, གས abbreviations | Apache-2.0 | — | Yes (port ideas/rules) | Good catalogue of real normalisation cases (ORTH-05/06/12) |
| tibetan-verbs-database (incl. Nathan Hill's "verbinator") | https://github.com/eroux/tibetan-verbs-database | Verb paradigms (present, past, future, imperative) from several grammatical sources; README: Hill "allowed the publication of his source file under CC0" | — | **CC0** (GitHub: CC0-1.0) | **Yes** | The licence-clean route to Hill's 2010 lexicon; integration "in progress" per README, so check completeness |
| ACTib (Annotated Corpus of Classical Tibetan) | https://doi.org/10.5281/zenodo.822537 | POS-tagged classical corpus (Meelen, Hill, Handy 2017) | — | CC-BY 4.0 (per botok-data README) | **Yes, with attribution** | Classical register; useful for frequencies, not modern prose |
| tibetan-collation | https://github.com/eroux/tibetan-collation | Collation rules/implementations | NOASSERTION (unclear) | — | UNVERIFIED | Not needed |
| WeBuddhist/dakje (ex-Esukhia/10zinten tibetan-spellchecker) | https://github.com/WeBuddhist/dakje | Spell-checking web service (Django) for WikiLoop | MIT | depends on botok-data | Code yes; data as botok-data | Thin wrapper around botok |
| TibetanTextNormalizer | https://github.com/WeBuddhist/TibetanTextNormalizer | Normaliser | MIT | — | Yes | README empty; quality UNVERIFIED |
| Derge Kangyur (Esukhia) | https://github.com/Esukhia/derge-kangyur → OpenPecha-Data/P000001 | Proofread e-text of the Kangyur | — | Not stated (GitHub: none) | UNVERIFIED | Classical text; use only for counts after licence check |
| BDRC e-texts | https://bdrc.io/?p=43 (access policy) | Huge digitised corpus | — | Per work: public-domain items "may be reused freely" (credit requested); copyrighted items restricted | Public-domain items only | Metadata licence UNVERIFIED |
| OpenPecha datasets | https://github.com/OpenPecha | Many pecha/text repos and HF datasets | mostly MIT/Apache code | varies per dataset | Check each | No single licence; do not bulk-import |
| Monlam (Grand Dictionary, fonts, keyboard, Melong API) | https://www.monlamit.org | Largest modern dictionary, apps, MT | proprietary | proprietary; no public terms found | Only under contract | We already use the Melong API under our own key; the dictionary data is not open (an old 2010s Google Code "monlam-dictionary" was GPL-3 and is unrelated) |
| THL tools (Jskad, Tibetan Machine Uni font) | https://www.thlib.org | Converters, fonts | mixed | TMU font: GPL with font exception | Converter code via Apache-2.0 ports only | Use the Apache ports above |
| TiSpell | https://github.com/Lyric0620/TiSpell, paper https://arxiv.org/abs/2505.08037 | Neural Tibetan spelling correction; 9 synthetic error types | MIT | Training data (Tibet University corpus) licence not stated; not clearly released | Code yes; data UNVERIFIED | Useful only as an error taxonomy for our test generator |
| Cleansing Jewel (OCR spelling correction) | https://arxiv.org/abs/2304.03427 | Transformer for OCR errors in BDRC manuscripts | UNVERIFIED | UNVERIFIED | UNVERIFIED | OCR errors, not typing errors |
| MATEC 2021 error-type paper | doi 10.1051/matecconf/202133606019 | Taxonomy of Tibetan spelling errors | — | MATEC is open access (CC-BY, UNVERIFIED for this article) | — | Not read (403) |
| tibetan-syllable-guardian (Byro) | https://github.com/Byroyeshe/tibetan-syllable-guardian | Rule-based syllable validator, no word list | **AGPL-3.0** + paid commercial licence | — | **No** (unless we buy a licence) | Do not read its code for implementation |
| Sambhota | https://github.com/lobsang-tsering/Sambhota | Tibetan spell checker | **GPL-3.0** | — | **No** | — |
| termatype | https://github.com/terma-heritage/termatype | Tibetan word processor | **GPL-3.0** | — | **No** | — |
| christiansteinert/tibetan-dictionary | https://github.com/christiansteinert/tibetan-dictionary | Dictionary app + collected dictionaries | **GPL-2/3** | "copyright of the dictionary data is with the respective authors" | **No** | Source of botok's `modern_botok` pack |
| basebodyig | https://github.com/fumiama/basebodyig | Encoding following spelling rules | AGPL-3.0 | — | No | — |

Published lists of common Tibetan writing errors: none found that is both complete and licence-clean.
The usable evidence is TiSpell's taxonomy (synthetic) and the MATEC 2021 classification (unread).
Native-speaker review of real Yigly user errors (with consent) will be the better source.

---

## 4. Codable rules, ranked

Ranking = value (how often it fires on real errors and how clear the message is) × safety (low false
positives) ÷ effort. All work at syllable level and need no word segmenter.

1. **ORTH-01 normalisation + ORTH-02 mark order** — invisible, zero risk, and it removes false diffs
   between model output and user text. Do first; reuse in `word-diff.ts`.
2. **ORTH-04 tsheg hygiene** (double tsheg, U+0F0C misuse, tsheg before shad, ང་།) — AUTO-FIX, very
   common in typed text, deterministic.
3. **ORTH-07 syllable validator** generated from the CC0 lists (same generator as the keyboards), with
   **ORTH-12 Sanskrit/mantra exemption** wired in from day one. FLAG-ONLY. This replaces every prefix/
   superscript/subscript table in the team spec.
4. **ORTH-16 root↔subjoined suggestion** — the most common structural keyboard error; precise when the
   candidate is a valid syllable.
5. **ORTH-03 duplicate vowel** (AUTO-FIX identical; FLAG different).
6. **ORTH-10 suffix འ** and **ORTH-09 suffix/post-suffix** — cheap, very low false-positive rate
   (both are part of ORTH-07 but deserve their own messages).
7. **ORTH-08 prefix explanation** with ranked suggestions (the corrected version of the spec's
   "flip the prefix" idea).
8. **ORTH-05/06 look-alikes** (fixed-form letters, Latin dot/colon, reversed gigu).
9. **ORTH-15 Wylie leftovers** (use `tibetan-ewts-converter` warnings).
10. **ORTH-11 merged syllables**, **ORTH-13 numbers**, **ORTH-17 wasur/a-chung** — useful, lower
    frequency.
11. **ORTH-14 shad after ག** — only behind a setting, after native review (UNVERIFIED rule).

Test data: extend `shared/keyboard-fixtures/tibetan-script.json` (`isStandard`, `isPlausible`,
`normalize`) and run the same fixtures from the backend's Vitest suite, so backend, iOS and Android
agree on what a valid syllable is.

## 5. Usable resources (commercially usable only)

| Resource | Licence | Use it for |
|---|---|---|
| eroux/tibetan-spellchecker syllable lists | CC0 (README statement) | ORTH-07–10 tables (already generated into iOS/Android) |
| eroux/hunspell-bo | CC0-1.0 | Cross-check of the generated tables |
| eroux/tibetan-spellchecker-py | MIT | Reference implementation to compare our TS port against |
| eroux/tibetan-verbs-database (incl. Hill verbinator) | CC0-1.0 | Verb-stem rules (tense/negation) in other docs of this series |
| tibetan-ewts-converter (npm, rogerespel/ewts-js) | Apache-2.0 | Wylie conversion and illegal-sequence warnings in TS |
| buda-base/ewts-converter | Apache-2.0 | Reference behaviour / test vectors (already used: jsewts vectors) |
| buda-base/lucene-bo | Apache-2.0 | Normalisation rule catalogue (port rules, keep NOTICE) |
| WeBuddhist/pyewts, WeBuddhist/Botok (code only) | Apache-2.0 | Reference only; do not ship botok-data |
| ACTib corpus | CC-BY 4.0 | Frequencies for suggestion ranking (attribution required) |
| TiSpell code | MIT | Error-type ideas for a synthetic test generator |
| Unicode Standard ch.13 + UCD | Unicode licence (permissive) | ORTH-01/02/04/05/13 |
| Facts from Roux & Hildt 2018 | facts (paper itself CC BY-NC-ND) | Decomposition algorithm (§2.2), restated in our own code and words |

Not usable without legal review or a contract: botok-data (tsikchen, Monlam-derived mgd lists,
modern_botok pack), Monlam data, Derge Kangyur e-text (licence not stated), BDRC copyrighted items.
Not usable at all: Byro syllable guardian (AGPL), Sambhota (GPL), termatype (GPL),
christiansteinert dictionary app (GPL code, third-party data), basebodyig (AGPL).

