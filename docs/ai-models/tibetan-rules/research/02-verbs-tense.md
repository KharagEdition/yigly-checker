# 02 — Verbs, tense, aspect, evidentiality, negation (rule research for Yigly)

Status: research draft for the deterministic rule layer that runs after the model.
Everything marked UNVERIFIED must be checked by our native reviewer before it ships.
Companion data: `02-verb-stems.json` (verb table).

Source keys used below:

- [GEI25] Geissler, *Why Tibetan consonants have five genders* (NAAHoLS 2025 abstract), https://cageissler.github.io/files/NAAHoLS_2025_abstract.pdf — tables of onset / prefix / coda gender in rtags kyi 'jug pa.
- [TIL] Tillemans & Herforth, *Agents and Actions in Classical Tibetan* (ÖAW), ch. IX–XII, https://austriaca.at/0xc1aa5572%200x003dc44d.pdf and https://verlag.oeaw.ac.at/api/download/content/9783700188834_kapitel_325_382.pdf — bdag/gzhan, prefix roles.
- [ATL] *A Comparative Study of the Inflected Forms of Tibetan and English Verbs*, https://www.atlantis-press.com/article/125912050.pdf — prefix of the past is བ; present ག/ད/འ.
- [WIKI] Wikipedia, *Modern Standard Tibetan grammar*, https://en.wikipedia.org/wiki/Modern_Standard_Tibetan_grammar — copula/auxiliary paradigm and negatives (red→ma red, yin→min, yod→med, 'dug→mi 'dug, yod red→yod ma red), volitional/non-volitional restriction.
- [ZEI] Zeisler, *Development II* (Tübingen, 2001) — "the negated Simple Present/Future is the standard form of the Prohibitive in Classical Tibetan and all Modern Tibetan languages" (except Purik/Balti). https://uni-tuebingen.de (Bettina Zeisler, development_II_09-11-2001.pdf)
- [HILL-V] Hill, papers on *-pa yin* vs *-byung* (volitional vs non-volitional), citing Tournadre 1996; and Hill's verb lexicon (CC0 source file now inside TVD). Cross-check only.
- [TVD] Tibetan Verbs Database (CC0), https://github.com/eroux/tibetan-verbs-database — present/past/future/imperative from TDC (Tshig mdzod chen mo), GT, PH, KN. Used to machine-check our own stem table.
- [GAR] Garfield, *Evidentials* handout, https://jaygarfield.org/wp-content/uploads/2014/01/garfield_evidentials.pdf — 'dug / shag / song as direct evidentials.
- [T&D] Tournadre & Sangda Dorje, *Manual of Standard Tibetan* (2003) — used only as a fact reference from general knowledge; no text copied. Points that depend only on it are marked UNVERIFIED.

---

## 0. Check of the team spec

Spec file: `teamdoc/spec.txt` §4 "Negation" (lines 122–125) and §5 "Tagjugpa" (lines 126–143), plus the three extra claims.

| # | Claim (team) | Verdict | Correction | Source |
|---|---|---|---|---|
| N1 | "མི used **strictly** with present and future stems" | PARTLY RIGHT | True for bare verbs in classical and literary style (མི་འགྲོ, མི་བྱེད). Not "strictly": (a) in modern Tibetan the negative usually sits on the **auxiliary**, not the verb (ཟ་གི་མི་འདུག, ཟ་གི་མེད, ཟ་གི་ཡོད་མ་རེད, ཟ་གི་མ་རེད); (b) མ also appears with present stems: the prohibitive (མ་འགྲོ) and some non-finite/conditional clauses (མ་བྱེད་ན, མ་འོངས་པ "future", lit. "not yet come"). | ZEI; WIKI; T&D (UNVERIFIED for (b) frequency) |
| N2 | "མ used with past stems" | VERIFIED (with scope note) | མ + past stem = negative perfective, usually with the auxiliary dropped in modern speech/writing: ཁོ་མ་ཕྱིན "he did not go", ཁོས་ཁ་ལག་མ་ཟོས "he did not eat". Also མ + present stem for prohibitive (see N3). | WIKI; Wiktionary མ (ma negates past, also prohibitive); T&D |
| N3 | "Prohibitive MUST use མ + present stem; never མ + imperative stem (correct མ་འགྲོ; invalid མ་སོང)" | Rule VERIFIED; example **WRONG** | Prohibitive = མ + present stem is right (ZEI). But **མ་སོང is not invalid**: སོང is the past stem of འགྲོ, and མ་སོང / མ་ཕྱིན are ordinary, correct "did not go". Flagging them as errors would break correct past negatives. Only flag when the clause is clearly a command (see VERB-NEG-03). | ZEI; Wiktionary མ; TVD (སོང = past of འགྲོ) |
| C1 | "Never མ + imperative; མ་སོང, མ་ཕྱིན, མ་བྱོས, མ་ཟོ must become མ་འགྲོ, མ་བྱེད, མ་ཟ" — is an automatic rewrite safe? | **WRONG as an auto-fix** | Split by whether the stem is *imperative-only*: **མ་བྱོས** (བྱོས only imperative; past is བྱས) and **མ་ཟོ** (ཟོ imperative; past is ཟོས) are safe to rewrite → མ་བྱེད, མ་ཟ. **མ་སོང, མ་ཕྱིན** must NOT be rewritten: they are the normal "did not go" (སོང and ཕྱིན are both past stems of འགྲོ "go"). Rewrite only if an imperative context marker is present (ཤོག, ཤིག/ཞིག/ཅིག after the verb, རོགས་གནང, ད་ (imperative "now"), 2nd-person addressee + sentence end), otherwise FLAG at most. Also note: in colloquial Lhasa, སོང / ཕྱིན (and honorific ཕེབས) are themselves used as imperatives "go!", so the only signal is the context, not the letters. | TVD; T&D (UNVERIFIED for imperative སོང) |
| C2a | "མི attaches to present/future stems" | VERIFIED | — | ZEI; TVD |
| C2b | "མི attaches to ཡོད" | **WRONG** | ཡོད is negated suppletively as **མེད** (never ✗མི་ཡོད). ཡོད་རེད → **ཡོད་མ་རེད** (the negative goes on རེད). གི་ཡོད → **གི་མེད**. | WIKI |
| C2c | "མི attaches to འདུག" | VERIFIED | འདུག → **མི་འདུག**. Very common spelling variant in colloquial writing: **མིན་འདུག** (reflects pronunciation *mindu*). Treat both as acceptable; do not auto-change one to the other. | WIKI; variant UNVERIFIED (usage observation) |
| C2d | "མི attaches to དགོས, ཐུབ" | VERIFIED for non-past only | མི་དགོས, མི་ཐུབ (cannot / need not). For the past "could not", **མ་ཐུབ** is standard (ང་ཡོང་མ་ཐུབ "I could not come"); also ཐུབ་མ་སོང. So a rule "ཐུབ must take མི" would create false positives. Same for ཤེས (མི་ཤེས "don't know" vs ཤེས་མ་སོང "didn't realise" UNVERIFIED). | T&D (UNVERIFIED) |
| C2e | "མ attaches to ཡིན" | VERIFIED | ཡིན → **མིན** (contraction) or literary **མ་ཡིན**. Both correct. Never ✗མི་ཡིན. | WIKI |
| C2f | "མ attaches to རེད" | VERIFIED | རེད → **མ་རེད**; ཡོད་རེད → ཡོད་མ་རེད; གི་རེད → གི་མ་རེད; པ་རེད → པ་མ་རེད (but past negative is usually མ + verb, see VERB-NEG-05). | WIKI |
| C2g | "མ attaches to བྱུང / སོང" | VERIFIED | མ་བྱུང, མ་སོང. In the negative perfective the content verb itself usually takes མ: ང་ས་མ་མཐོང "I didn't see", ཁོ་མ་ཕྱིན. | T&D (UNVERIFIED for which is preferred) |
| P1 | Prefix genders (§5.2): བ = masculine, ག/ད = neuter, འ = feminine, མ = very feminine | VERIFIED | Matches the prefix row of rtags kyi 'jug pa. | GEI25 Table 2 |
| P2 | "Prefix བ can attach **only** to neutral, feminine, very feminine and barren roots" | **WRONG** | Self-contradictory: the spec's own list then names ཀ ཅ ཏ ཙ (masculine). Correct: བ combines with **masculine** onsets (བཀ, བཅ, བཏ, བཙ) and **feminine** onsets (བག, བད, བཞ, བཟ, བཤ, བས); **never with neutral** ཁ ཆ ཐ ཕ ཚ (no ✗བཁ). Spec wrongly omits ཞ ཟ ཤ (cf. བཞི, བཟོ, བཤད) and wrongly includes plain ཇ ཛ. ང ཉ ན ར ལ occur after བ only with a superscript/stacked root (བརྙ, བསྣ, བརླ…). | GEI25 Table 1; any dictionary |
| P3 | ག-prefix list (ཅ ཏ ཙ ཇ? ད ཛ? ཉ ན ཞ ཟ ཡ ཤ ས) | MOSTLY RIGHT | Standard ག combinations: གཅ གཉ གཏ གད གན གཙ གཞ གཟ གཡ གཤ གས. Spec's ཇ ཛ after ག are not standard (✗གཇ ✗གཛ). | GEI25; standard orthography |
| P4 | ད-prefix list (ཀ པ ག བ ང མ) | VERIFIED | དཀ དག དང དཔ དབ དམ. | GEI25 (དམ/དང are "underlying clusters" outside the gender pattern) |
| P5 | འ-prefix list (ག ཇ ད བ ཛ + ཁ ཆ ཐ ཕ ཚ) | VERIFIED | — | GEI25 Table 1 |
| P6 | མ-prefix list (ཁ ཆ ཐ ཚ, ག ཇ ད ཛ, ང ཉ ན) | VERIFIED | — | GEI25 Table 1 |
| P7 | 30 root-letter genders (§5.1): ས and ཤ split between "feminine" and "barren"; ཝ ཞ ཟ འ ཡ ཤ feminine; ར ལ ས ཧ ཨ barren | CONFLICTING / UNVERIFIED | GEI25 puts **ས in feminine** with ཤ ཞ ཟ འ ཡ ཝ (12 feminine) and only **ར ལ ཧ ཨ** barren (4). Traditional school lists vary; the spec's split of ཤ (feminine) vs ས (barren) matches neither cleanly. Not needed for any verb rule — do not build a validator on it until the native reviewer picks one tradition. | GEI25 |
| P8 | Suffix genders (§5.3): masc ག ད ས; fem བ མ; neutral ང ན འ ར ལ | **WRONG** | Per rtags kyi 'jug pa coda row: **masculine ག ད བ ས; feminine ང མ འ; neutral ན ར ལ**. Spec has བ, ང, འ in the wrong class. | GEI25 Table 2 |
| P9 | "prefix → tense/voice roles" | NOT IN SPEC; the classical theory is | The spec's prefix table assigns no tense/voice. The tradition (Tagjugpa + Situ) says: **masculine བ → past (འདས་པ) and gzhan (the object/other, i.e. transitive patient focus)**; **feminine འ → bdag (agent/self) and future** in the verse, though in real verbs འ marks mostly **present** stems (འགྲོ, འདྲི, འཇོག); **neutral ག/ད → present** (both bdag and gzhan); very feminine མ → UNVERIFIED (minor role). Sources disagree on present vs future for འ. **Engineering conclusion: never infer tense from the prefix letter.** Use the verb table. E.g. བ appears in futures too (བསྒྲུབ, བཟའ), ག/ད appear in futures (གཏང, གཅད). | TIL; ATL |
| W1 | Spec gives no warning that ཕྱི་ལོ also means "CE / Gregorian year" | ADDITION | ཕྱི་ལོ་༢༠༢༤ = "in 2024 CE", not "next year". Any future-time rule must skip ཕྱི་ལོ when digits follow. Lhasa "next year" is སང་ལོ. | general knowledge (UNVERIFIED for frequency) |
| H1 | §6.4 "auto-rewrite ང + ཕེབས/གནང/གསུང to ordinary" | Out of my topic, but a warning: | ང་ + གནང is not always wrong: གནང also means "give (to me)" in requests: ང་ལ་གནང་རོགས "please give me" — the honorific is for the *giver*, not ང. Use FLAG, not auto-fix. | general knowledge (UNVERIFIED) |

**Bottom line for the spec:** §4's mi/ma split is the right *starting point* but it is written for bare classical verbs. Modern text puts the negation on the auxiliary, and has suppletive negatives (ཡོད→མེད, ཡིན→མིན). The prohibitive example is wrong (མ་སོང is a correct past negative). §5.3 suffix genders are wrong, §5.2 is wrong for the བ prefix. No part of §5 should drive an auto-fix. Tense must come from a verb table, not from prefix letters.

---

## 1. The stem system, simply

### 1.1 Four stems (བྱ་ཚིག་དུས་གསུམ + སྐུལ་ཚིག)

A classical verb can have up to four written forms:

| Stem | Tibetan name | Example "do" | Example "cut" | Example "take" |
|---|---|---|---|---|
| present | ད་ལྟ་བ | བྱེད | གཅོད | ལེན |
| past | འདས་པ | བྱས | བཅད | བླངས |
| future | མ་འོངས་པ | བྱ | གཅད | བླང |
| imperative | སྐུལ་ཚིག | བྱོས | ཆོད | ལོངས |

Many verbs have fewer distinct forms. Of the 201 verbs in our table, **137 have a past stem that differs from the present**. Those are the verbs where a stem error can be seen from letters alone. The other 64 (e.g. ཤེས, ཐོབ, མཐོང, ཉལ, ཡོང, ཕེབས) look the same in every tense, so only the auxiliary shows tense.

### 1.2 How the letters mark stems (tendencies, not rules)

Summarised from TIL, ATL and the TVD data:

- **Suffix ས = past (and often imperative).** བྱེད→བྱས, ཉོ→ཉོས, བཟོ→བཟོས, སྒྲུབ→བསྒྲུབས. This is the most reliable signal, but it fails both ways: ཤེས and ཆགས end in ས in every tense, and many pasts lack ས (བཅད, བཏང, ཕྱིན, བཞག).
- **Prefix བ = past or future of a transitive verb** (བསྒྲུབས past, བསྒྲུབ future, བཏང past, བཅད past). The tradition calls this prefix masculine and ties it to "past" and to *gzhan*.
- **Prefixes ག / ད / འ = present** (གཏོང, གཅོད, འཇོག, འདྲི). ག/ད also appear in futures (གཏང, གཅད, དགག).
- **Vowel o = imperative** (བྱོས, ལྟོས, ཐོང, ཆོད, ཞོག, ཉོན), often with ས.
- **Root-letter alternation** between aspirated and unaspirated or voiced letters (གཅོད / བཅད / ཆོད; གཏོང / བཏང / ཐོང; འདོན / བཏོན / ཐོན) and **vowel a in past/future vs o in present** (གཏོང→བཏང).
- **Suppletion:** འགྲོ / ཕྱིན / སོང; ཡོང / ཤོག; འཆི / ཤི.

Engineering consequence: **do not infer tense from letters.** Look the syllable up in `02-verb-stems.json`.

### 1.3 Letter gender (rtags) and bdag/gzhan, simply

- Thonmi's *rTags kyi 'jug pa* sorts consonants into five "genders": masculine, neuter, feminine, very feminine, barren. A letter's gender depends on its position (onset, prefix or suffix). GEI25 argues the system is really a list of which letters can combine when a prefix is added to a verb stem. For a spell-checker, the only usable output is the **list of legal prefix + root combinations** (§0, rows P2–P6). That list is an orthography question, not a tense question.
- **bdag / gzhan** ("self / other") is the tradition's way to talk about agent-side and object-side meaning. Roughly, *bdag* is the doer and the act as the doer does it (often present-tense, intransitive-like). *gzhan* is the thing acted on (often past or future, transitive). Pairs like **འགྲུབ** "get accomplished" (intransitive, *bdag*) vs **སྒྲུབ / བསྒྲུབ / བསྒྲུབས** "accomplish" (transitive, *gzhan*) show the idea. Other pairs: འཆད/གཅོད (break / cut), འབྱུང/འབྱིན (come out / take out), གྲོལ/འགྲོལ (be free / free). TIL has the full discussion. Use for the checker: **transitivity tells us whether the subject needs the ergative** (ཀྱིས/གྱིས/གིས/ས). The transitive/volitional flags in the JSON support that.

---

## 2. Verb table (`02-verb-stems.json`)

- **201 entries.** Fields: `present`, `mst_present_variants`, `past`, `mst_past_variants`, `future`, `imperative`, `transitive`, `volitional`, `honorific`, `gloss`, `verified`, `notes`.
- **Stems:** I wrote them from general knowledge, then machine-checked them against the CC0 Tibetan Verbs Database (TDC / GT / PH / KN). 185 of 201 match at least one source on past + future (+ imperative where given); `verified` names the sources. The other 16 are marked `PARTIAL` or `UNVERIFIED` (e.g. བཅར, ཐོབ, ཐོན, བརྗོད, ཤོར, ཁོལ, རྒས, རྒོད past བགད, བཟླ, འགྲེམ). Twenty of my first-draft stems were wrong and were corrected to the database form (e.g. ཞོན past **བཞོན**, འཛུགས future **གཟུགས**, ལྷུང past **ལྷུངས**, གཏོད past **གཏད**).
- **Transitive, volitional and honorific are all UNVERIFIED** (general knowledge, Tournadre-style classes). The native reviewer should check volitionality first, because rules VERB-PER-03/04 depend on it.
- **Modern Standard (MST) vs classical:** the engine must accept both. Key MST forms are in the variant fields:
  - ཟ: classical past **བཟས**, everyday past **ཟོས**.
  - འགྲོ: past **ཕྱིན** (ཕྱིན་པ་ཡིན, ཕྱིན་སོང), and **སོང** alone = "went".
  - ཉན: past often ཉན. ཁྱེར, ཁྲིད, བྲི as presents. ཤོད = "say" (present).
- **The three test verbs:** འགྲོ (ཕྱིན / སོང), ཉོ → **ཉོས**, བཟོ → **བཟོས**. All are verified in TVD.
- **Do not copy:** Hill's lexicon is now CC0 inside TVD (`verbinator.xml`). If we later want 1,000+ verbs, import TVD directly (CC0, licence-clean) rather than growing this list by hand.

---

## 3. Modern auxiliaries: stem, person, volition

Sources: WIKI (paradigm and negatives), HILL-V (pa yin = volitional, byung = non-volitional), GAR (song/'dug/bzhag direct), T&D (fact reference). "Ego" = egophoric: the speaker vouches from personal involvement. Mainly 1st-person statements and 2nd-person questions. "Other" = assertive or evidential, used for 3rd person.

| Construction | Stem before it | Meaning | Person (colloquial register) | Volition | Negative | Status |
|---|---|---|---|---|---|---|
| V **གི/ཀྱི/གྱི ཡོད** | present | imperfective: is doing / does (habit); also past progressive with time clauses | ego (1st; 2nd in Q) | any | V གི **མེད** | VERIFIED (WIKI) |
| V **གི ཡོད་རེད** | present | imperfective, assertive | other (2nd/3rd) | any | V གི **ཡོད་མ་རེད** | VERIFIED |
| V **གི འདུག** | present | imperfective, seen by the speaker | other; 1st only for non-volitional/sensations | any | V གི **མི་འདུག** (also spelled མིན་འདུག) | VERIFIED |
| V **གི ཡིན** | present (བྱེད་ཀྱི་ཡིན ✓, ✗བྱ་གི་ཡིན) | future / intention | ego (1st) | **volitional only** | V གི **མིན** / **མི** V | VERIFIED (WIKI); volitional-only UNVERIFIED |
| V **གི རེད** | present | future (3rd); general truth | other | any | V གི **མ་རེད** | VERIFIED |
| V **པ ཡིན** | past | perfective, ego | 1st | **volitional only** (✗མཐོང་པ་ཡིན) | **མ** V(past) | VERIFIED (WIKI, HILL-V) |
| V **པ རེད** | past | perfective, assertive | other | any | **མ** V(past) **པ་རེད** | VERIFIED (WIKI) |
| V **སོང** | past | perfective, witnessed (direct) | other; 1st with non-volitional events (ང་ན་སོང "I fell ill") | any | **མ** V(past) | VERIFIED (WIKI, GAR); 1st-person NV use UNVERIFIED |
| V **བྱུང** | past | perfective, non-volitional ego; or action directed to the speaker (ཁོས་ང་ལ་སྤྲད་བྱུང) | 1st | non-volitional for 1st | V **མ་བྱུང** / **མ** V | VERIFIED (HILL-V); negative form UNVERIFIED |
| V **བཞག** | past | perfective, inferred from traces | other | any | V **མེད་པ་རེད**? | form VERIFIED (WIKI); negative UNVERIFIED |
| V **ཡོད** | past | perfect / resultative, ego | 1st | any | V **མེད** | VERIFIED (WIKI) |
| V **ཡོད་རེད** | past | perfect, assertive | other | any | V **ཡོད་མ་རེད** | VERIFIED |
| V **འདུག** | past | perfect, seen by the speaker | other | any | V **མི་འདུག** | VERIFIED |
| V **ཚར** + སོང/བྱུང/ཡོད/པ་ཡིན | past preferred (ཟས་ཚར, བྱས་ཚར, བཟོས་ཚར) | completive "finished V-ing" | as for the following auxiliary | any | V **མ་ཚར** | UNVERIFIED (present stem also heard in speech) |
| V **བཞིན་པ** ཡིན/རེད/ཡོད | present | progressive (literary/formal) | literary: all persons | any | བཞིན་པ་མ་རེད / མིན | UNVERIFIED (general knowledge) |
| V **རྒྱུ་ཡིན** | present or future (བྱ་རྒྱུ, བྱེད་རྒྱུ both fine) | planned future / intention | 1st | volitional | རྒྱུ་**མིན** | UNVERIFIED |
| V **རྒྱུ་རེད** | present or future | planned future | other | any | རྒྱུ་**མ་རེད** | UNVERIFIED |
| V **རྒྱུ་ཡོད / མེད** | present or future | have to / there is nothing to | all | any | རྒྱུ་**མེད** | UNVERIFIED |

Connector spelling (already covered by `particles.ts`): གི after ག/ང and after vowels in MST (ཟ་གི, འགྲོ་གི). ཀྱི after ད/བ/ས (བྱེད་ཀྱི, བཟོས་ཀྱི). གྱི after ན/མ/ར/ལ (ཉན་གྱི, ཟེར་གྱི).

**Register gate (important).** The ego/other split (ཡིན/ཡོད vs རེད/ཡོད་རེད/འདུག) belongs to the **colloquial register** (ཕལ་སྐད). In **literary / news Tibetan** (ཡིག་སྐད), ཡིན/ཡོད and V་པ་ཡིན / V་ཡོད are neutral for all persons. Example: news style ཁོང་ཚོས་གྲོས་ཚོགས་འཚོགས་པ་ཡིན is fine. Person-agreement rules must therefore run **only if the document is colloquial**. Heuristic: the text contains at least one of རེད, འདུག, སོང (as a final auxiliary), ཡོད་རེད, or བྱུང before ། (UNVERIFIED heuristic; tune on our corpus).

---

## 4. Agreement rules (time words, connectives, person)

### 4.1 Time-word lists (for the TS constants)

**PAST_STRONG** (point in the past; conflicts with future auxiliaries and usually with the imperfective):
ཁ་སང, ཁ་སང་སྔ་དྲོ, ཁ་སང་ཞོགས་པ, ཁ་སང་ཉིན་གུང, ཁ་སང་དགོང་མོ, ཁ་སང་དགོང་དག, མདང་དགོང, ཁ་ཉིན (day before yesterday, UNVERIFIED), ན་ནིང, གཞི་ནིང / གཞེ་ནིང (year before last, spelling UNVERIFIED), ཞག་ཁ་ཤས་གོང་ལ / ཞག་ཁ་ཤས་སྔོན་ལ, ཟླ་བ་སྔོན་མ / ཟླ་བ་སྔོན་མར, གཟའ་འཁོར་སྔོན་མ, ད་གིན (just now), ད་ཅི (literary "just now").

**PAST_HABITUAL_OK** (past, but the imperfective is normal: "used to"): སྔོན་མ, སྔོན་ཆད, སྔར, སྔ་མོ, ཆུང་དུས, ལོ་ཆུང་དུས. Do **not** flag the imperfective with these. Do flag future auxiliaries with them.

**FUTURE_STRONG:** སང་ཉིན, སང་ཞོགས / སང་ཉིན་ཞོགས་པ, ནངས་པར (literary), གནངས་ཉིན, སང་ལོ, ཟླ་བ་རྗེས་མ / རྗེས་མར, གཟའ་འཁོར་རྗེས་མ, ལོ་རྗེས་མ, མ་འོངས་པར.
**Not future:** ཕྱི་ལོ + digits (= CE year); ཕྱི་ཉིན and རྗེས་སུ (= "the next day / later", normal in **past** narrative); རྗེས་མ alone (= "the latter"). Treat ཕྱི་ལོ without digits as weak future (flag only).

**Blockers.** These cancel a time-word rule for the clause:
- "since / until": time word + ནས / ཚུན / བར་དུ (e.g. ཁ་སང་ནས "since yesterday" + གི་ཡོད is a correct perfect-continuous).
- habitual markers: རྒྱུན་དུ, རྟག་པར, ཉིན་རེ་, ཉིན་ལྟར, ཡང་ཡང, སྐབས་སྐབས, …རེ་རེ.
- simultaneity: V + དུས / སྐབས / སྐབས་སུ / ཙམ་ན in the same sentence.
- reported speech: ཟེར, ལབ, ཞེས, གསུངས, ཟེར་གྱི before ། ; quote marks « » " " 「」.
- questions: final ཡོད་དམ / ཡོད་པས / ཡོད་ཀ / ཡིན་ནམ / རེད་པས / ཨེ prefix.

### 4.2 Clause scope

A "clause" for these rules is the span from the last of these to the next one: ། ༎ ? ! or a clause-final converb (ནས, སྟེ, ཏེ, དེ, ན "if", དུས, རྗེས, པས, སྟབས, ཙང, ཀྱང/ཡང after a verb, ཞིང/ཅིང/ཤིང). A time word applies only to auxiliaries in its own clause and in later clauses of the same sentence that have no time word of their own.

### 4.3 Connectives and stems

| Connective | Stem required | Confidence | Note |
|---|---|---|---|
| V **ནས** ("having V-ed, then") | **past** | High for verbs whose present ≠ past and present is not a common noun | ✗ཉོ་ནས → ཉོས་ནས; ✗འགྲོ་ནས → ཕྱིན་ནས / སོང་ནས; ✗ཟ་ནས → ཟས་ནས / ཟོས་ནས. Ablative ནས after nouns is unaffected, but only the verb-table hit tells them apart. Watch MST "སྡོད་ནས" (UNVERIFIED whether accepted). |
| V **གི ཡོད ནས** / V **གི ཡོད་རེད ནས** | — (malformed) | High | An imperfective auxiliary cannot be followed by the connective ནས. Rewrite as V(past) + ནས. This is the user-test case ཉོ་གི་ཡོད་ནས → **ཉོས་ནས**. |
| V **རྗེས** / V **པའི་རྗེས་སུ** / V **ཚར་རྗེས** | past | Medium-high | ཟས་རྗེས, བྱས་རྗེས་སུ. |
| V **པ་དང་** ("as soon as") | past | Medium | UNVERIFIED |
| V **སྟེ / ཏེ / དེ** (lhag bcas) | **not fixed**: present (བྱེད་དེ "doing so") and past (བྱས་ཏེ) both occur | — | The team's "verb before སྟེ/ཏེ takes past" is **not safe**. Check only the allomorph (that belongs to the particle rules). |
| V **རུ / ཕྱིར / ཆེད་དུ / བར** (purpose) | present or future | High | Never "correct" these to past: ཉོ་རུ་ཕྱིན "went to buy" is correct. |
| V **ན** ("if") | either | — | བྱས་ན / བྱེད་ན both fine. |
| V **དུས / སྐབས** ("when") | either | — | Do not check. |

### 4.4 Person (colloquial register only, see the register gate)

- 1st-person subject: ང, ངས, ང་ཚོ, ང་ཚོས, ངེད, ངེད་ཚོ, ངེད་ཚོས, ང་རང, ངས་རང. **Not** བདག / ཁོ་བོ (literary; the gate is off there anyway).
- 3rd-person subject: ཁོ, ཁོས, ཁོང, ཁོང་གིས, ཁོ་མོ, ཁོ་མོས, མོ, ཁོ་ཚོ, ཁོང་ཚོ, ཁོ་ཚོས, ཁོང་ཚོས, plus kin words ཨ་མ / ཨ་ཕ / ཨ་ཅག / ཨ་ཇོ + ས and names (names need NER, so skip them).
- Find the subject: the first such pronoun in the clause, possibly with the ergative ས / གིས.

---

## 5. Negation

| Positive | Correct negative | Typical mistakes to catch |
|---|---|---|
| bare V (non-past, literary/MST "won't") | **མི** + present: ང་མི་འགྲོ | ✗མ་འགྲོ as a statement (but མ་འགྲོ is a correct prohibitive, so only flag if a 1st-person subject is present: ✗ང་མ་འགྲོ → ང་མི་འགྲོ or ང་མ་ཕྱིན) |
| V past (perfective) | **མ** + past: མ་ཕྱིན, མ་ཉོས, མ་བྱས, མ་བཟོས | ✗**མི** + past stem: ✗མི་བྱས → མ་བྱས; ✗མི་ཉོས → མ་ཉོས |
| prohibitive | **མ** + present: མ་འགྲོ, མ་བྱེད, མ་ཟ, མ་ཡོང | ✗མ + imperative-only stem: ✗མ་བྱོས, ✗མ་ཟོ, ✗མ་ལྟོས, ✗མ་ཉོན, ✗མ་ཐོང, ✗མ་ཞོག, ✗མ་ཤོག. Not ✗མ་སོང / ✗མ་ཕྱིན / ✗མ་བྲིས (also valid past negatives) |
| ཡོད | **མེད** | ✗མི་ཡོད, ✗མ་ཡོད: but **མི = "person"** and **མ = "mother"** (ཨ་མ), so only after verb + གི, or after a verb from the table |
| ཡོད་རེད | **ཡོད་མ་རེད** | ✗ཡོད་མི་རེད, ✗མེད་རེད |
| ཡིན | **མིན** / **མ་ཡིན** | ✗མི་ཡིན: but བོད་**མི་ཡིན** = "is a Tibetan (person)". Never fix by letters. |
| རེད | **མ་རེད** | ✗མི་རེད: same "person" trap (བོད་མི་རེད "is Tibetan"). Only safe as གི་མི་རེད after a table verb. |
| འདུག | **མི་འདུག** (variant spelling མིན་འདུག) | ✗མ་འདུག (ཨ་མ་འདུག "Mother is here" is correct!). Only after a table verb or after གི. |
| དགོས / ཐུབ / ཤེས / འདོད (modals) | **མི** for non-past; **མ** for past "couldn't" (ཡོང་མ་ཐུབ) | do not flag མ་ཐུབ / མ་དགོས |
| V གི ཡིན | V གི **མིན** or **མི** V | — |
| V པ ཡིན | **མ** V(past) (ང་མ་ཕྱིན); V་པ་མིན is emphatic or literary | do not flag |
| V པ རེད | **མ** V(past) **པ་རེད** | — |
| V སོང / བྱུང | **མ** V(past) / V **མ་བྱུང** | do not flag either |

Placement: **the negative sits directly before the last verbal element it scopes over.** For compound verbs (noun + light verb), it goes before the light verb: ལས་ཀ་**མ་**བྱས, not ✗མ་ལས་ཀ་བྱས. Codable as "མ/མི immediately followed by a noun that is followed by a table verb" → FLAG (UNVERIFIED precision).

---

## 6. How the three user-test errors are caught

| Input | Rule(s) | Output |
|---|---|---|
| ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད | VERB-TIME-02: PAST_STRONG + V(present)+གི་ཡོད, no blocker; subject ཁོ = 3rd person; འགྲོ is volitional | FLAG with suggestions **ཕྱིན་སོང** / **སོང** / **ཕྱིན་པ་རེད**. Not auto-fixed: a past progressive reading is possible in principle. Confidence high in practice; we could promote it to auto-fix after corpus evaluation. |
| ཨ་མས་ཁ་སང་ཚོང་ཁང་ནས་ཤ་ཉོ་གི་ཡོད་ནས | VERB-CONN-02: V(present)+གི་ཡོད+ནས → V(past)+ནས | AUTO-FIX → **ཉོས་ནས**. The first ནས (ཚོང་ཁང་ནས) is ablative after a noun and is left alone. |
| ང་ཚོས་དེ་རིང་ཉིན་གུང་ཐུག་པ་བཟོ་གི་ཡོད | No letter-level signal: དེ་རིང "today" is tense-neutral and the error is about meaning ("made"). VERB-TIME-05 (weak): དེ་རིང + earlier part-of-day (ཞོགས་པ, སྔ་དྲོ, ཉིན་གུང) + imperfective → hint only | Send a hint to the model, or FLAG at low confidence suggesting **བཟོས་པ་ཡིན** (1st person ང་ཚོས + volitional བཟོ → པ་ཡིན) / **བཟོས་སོང** (UNVERIFIED as 1st-person ego form; པ་ཡིན is the textbook choice). Being honest: a deterministic layer cannot be sure here. |

---

## 7. Codable rules, ranked (safest first)

Legend:
- **Check:** L = letters alone · T = needs the verb table · M = needs meaning (hint to the model only).
- **FP:** false-positive risk.
- **Action:** AUTO = safe to auto-fix · FLAG = show to the user with suggestions, never apply silently · HINT = pass to the model prompt.

General guards for every rule: tokenise on tsheg (`་`). Skip text inside quotes (« » " " 「」) and code. Reset the scope at ། ༎. Never fire across a sentence boundary.

| Rank | ID | Rule (plain English) | Correct ✓ / Wrong ✗ (gloss) | Check | FP | Action |
|---|---|---|---|---|---|---|
| 1 | **VERB-NEG-01** | A prohibitive is མ + **present** stem. If མ is followed by an imperative-only stem, replace it with the present. Whitelist: བྱོས→བྱེད, ཟོ→ཟ, ལྟོས→ལྟ, ཉོན→ཉན, ཞོག→འཇོག, ཉོལ→ཉལ, ཚོལ→འཚོལ, རྒྱོབ→རྒྱག, ཀློགས→ཀློག, སློབས→སློབ; and མ་ཤོག→**མ་ཡོང**. **Typo trap:** some of these are one letter away from a past negative: མ་བྱོས / མ་བྱས, མ་ཟོ / མ་ཟོས, and ཐོང vs མཐོང (so མ་ཐོང is more likely a typo for མ་མཐོང 'didn't see'; ཐོང is left out of the whitelist). AUTO only in a command context: sentence-final, or followed by ཨ / དང / ཤོག / རོགས, and with a 2nd-person subject (ཁྱེད་རང, ཁྱོད) or no subject. Otherwise FLAG with both suggestions (prohibitive མ+present, past negative མ+past). | ✓ ཁྱེད་རང་ས་ཕྱིན་ནས་ལས་ཀ་དེ་མ་བྱེད། "don't do that work" / ✗ …མ་བྱོས། | L (+ whitelist, + context) | low in command context; medium elsewhere (typos) | **AUTO** (command context) / FLAG |
| 2 | **VERB-CONN-02** | Imperfective auxiliary + connective ནས is malformed. V(present) + གི/ཀྱི/གྱི + ཡོད(་རེད) + ནས → V(**past**) + ནས. | ✓ ཨ་མས་ཚོང་ཁང་ནས་ཤ་ཉོས་ནས་ཁྱིམ་ལ་ལོག "Mother bought meat at the shop and came home" / ✗ …ཤ་ཉོ་གི་ཡོད་ནས… | T | very low | **AUTO** (use `past`; for ཟ use ཟོས in colloquial text, བཟས in literary) |
| 3 | **VERB-NEG-02** | Wrong negative on an imperfective or future auxiliary after a table verb + གི/ཀྱི/གྱི: ✗གི་མི་ཡོད→གི་**མེད**; ✗གི་ཡོད་མི་རེད→གི་ཡོད་**མ**་རེད; ✗གི་མ་འདུག→གི་**མི**་འདུག; ✗གི་མི་རེད→གི་**མ**་རེད; ✗གི་མི་ཡིན→གི་**མིན**. | ✓ ང་ཤ་ཟ་གི་མེད "I don't eat meat" / ✗ ང་ཤ་ཟ་གི་མི་ཡོད | T (the token before གི must be a table verb, so it cannot be a genitive + noun མི "person") | low | **AUTO** |
| 4 | **VERB-NEG-03** | ཡོད་རེད negates as ཡོད་མ་རེད. ✗ཡོད་མི་རེད → ཡོད་མ་རེད (AUTO). Sentence-final ✗མེད་རེད → ཡོད་མ་རེད or མེད་པ་རེད (FLAG). | ✓ ཁོ་ཁྱིམ་ལ་ཡོད་མ་རེད "he isn't home" / ✗ ཁོ་ཁྱིམ་ལ་ཡོད་མི་རེད | L | low (ཡོད་མི = "a person who is present" is rare) | AUTO / FLAG |
| 5 | **VERB-CONN-01** | A verb directly before connective ནས ("having V-ed") takes the **past** stem. Fire only when the token is a table present whose past differs, the token is not in the noun-homograph list (བཟོ "craft", ལྟ "view", སྐྱེ, ཞུ "melt"…), and the previous token is not a place nominaliser (ས, ས་, ཁང). | ✓ ཁོ་ཁ་ལག་ཟོས་ནས་ཕྱིར་ཕྱིན "after eating he went out" / ✗ ཁོ་ཁ་ལག་ཟ་ནས་ཕྱིར་ཕྱིན | T | low–medium (ablative ནས after a noun that looks like a verb) | AUTO for a curated top-30 set (ཉོ, ཟ, བྱེད, འགྲོ→ཕྱིན, ལྟ, ཤོད→བཤད, ལེན, སྤྲོད, གཏོང, འབྲི/བྲི, ཀློག, འཐུང, བཟོ, ཉན, སློབ, འཚོལ, གཅོད, འཇོག, སྟོན, སྐྱེལ, ཁྱེར→ཁྱེར (no-op), འཁྲུད, འཚོད, སྡོད→བསྡད (UNVERIFIED: MST may accept སྡོད་ནས), རྒྱག, སྒྲིག, འཛིན, སྡུད, འདྲི, བསམ); FLAG otherwise |
| 6 | **VERB-STEM-01** | Imperfective and future auxiliaries need the **present** stem. A past-only stem + གི/ཀྱི/གྱི + ཡོད/ཡོད་རེད/འདུག/ཡིན/རེད, or + བཞིན་པ, → present + correct connector. Do not fire if the past is listed in `mst_present_variants` (བཤད, བཞག). | ✓ ཁོ་ཉིན་རེ་ཤ་ཉོ་གི་ཡོད་རེད "he buys meat every day" / ✗ ཁོ་ཉིན་རེ་ཤ་ཉོས་ཀྱི་ཡོད་རེད | T | low–medium | FLAG (AUTO after corpus eval) |
| 7 | **VERB-STEM-02** | Perfective auxiliaries སོང / བྱུང / ཚར need the **past** stem: distinct present + སོང/བྱུང → past + སོང/བྱུང. For པ་ཡིན / པ་རེད, flag only, because literary V(present)+པ་ཡིན "it is that one does" is valid. | ✓ ཁོས་ཐུག་པ་བཟོས་སོང "he made thukpa" / ✗ ཁོས་ཐུག་པ་བཟོ་སོང | T | low for སོང/བྱུང; medium for པ་ཡིན/རེད | FLAG (སོང/བྱུང could become AUTO after eval) |
| 8 | **VERB-TIME-01** | A **future** time word conflicts with a perfective/perfect auxiliary in the same clause. FUTURE_STRONG + V(past)+པ་ཡིན/པ་རེད/སོང/བྱུང/བཞག → suggest V(present)+གི་ཡིན (1st person, volitional) or +གི་རེད (others). Blockers: conditional ན, quotes, ཚར་ཡོད "will have finished", a PAST word in the same clause. | ✓ སང་ཉིན་ང་ལྷ་སར་འགྲོ་གི་ཡིན "tomorrow I'll go to Lhasa" / ✗ སང་ཉིན་ང་ལྷ་སར་ཕྱིན་པ་ཡིན | T (+ time list) | low–medium | FLAG |
| 9 | **VERB-TIME-02** | A **past** time word conflicts with a future auxiliary. PAST_STRONG or PAST_HABITUAL + V+གི་ཡིན / གི་རེད / རྒྱུ་ཡིན / རྒྱུ་རེད → suggest past forms. Blockers: reported speech (ཟེར, ལབ, ཞེས, གསུངས), a FUTURE word also present, the time word inside a relative clause (followed by -པའི/-བའི). | ✓ ཁ་སང་ང་ལྷ་སར་ཕྱིན་པ་ཡིན "yesterday I went to Lhasa" / ✗ ཁ་སང་ང་ལྷ་སར་འགྲོ་གི་ཡིན | T (+ time list) | low | FLAG |
| 10 | **VERB-TIME-03** | PAST_STRONG + **imperfective** auxiliary (V+གི་ཡོད / གི་ཡོད་རེད / གི་འདུག) with no blocker (since/until ནས/ཚུན; habitual; དུས/སྐབས; reported speech; question) → suggest perfective by person: 1st volitional → V(past)+པ་ཡིན; 1st non-volitional → V(past)+བྱུང; other → V(past)+སོང or +པ་རེད (for འགྲོ also bare **སོང**). Do not use PAST_HABITUAL words here. | ✓ ཁ་སང་ཁོ་སློབ་གྲྭར་ཕྱིན་སོང "yesterday he went to school" / ✗ ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད | T (+ time list) | medium (a real past progressive is possible) | FLAG |
| 11 | **VERB-NEG-04** | Perfective negation is མ + past, not མི + past. མི + past-only stem (✗མི་བྱས, ✗མི་ཉོས, ✗མི་ཕྱིན, ✗མི་བཟོས) → མ + past. | ✓ ཁོས་ལས་ཀ་མ་བྱས "he didn't do the work" / ✗ ཁོས་ལས་ཀ་མི་བྱས | T | medium (མི = "person": ✓ མི་ཕྱིན་སོང "the man left"; check that the token before མི is not a demonstrative or number and that ས/གིས does not follow) | FLAG |
| 12 | **VERB-PER-01** | *Colloquial gate.* 1st-person subject + **volitional** verb + "other" auxiliary (V(past)+པ་རེད, V+གི་ཡོད་རེད, V+གི་རེད, V(past)+སོང) → suggest ego form (པ་ཡིན, གི་ཡོད, གི་ཡིན, པ་ཡིན). Blockers: question, quote, embedded clause (V…པ་རེད after a nominaliser + ལ), non-volitional verb. | ✓ ངས་ཁ་ལག་བཟོས་པ་ཡིན "I cooked the food" / ✗ ངས་ཁ་ལག་བཟོས་པ་རེད | T (volitional flag UNVERIFIED) | medium | FLAG |
| 13 | **VERB-PER-02** | *Colloquial gate.* 3rd-person subject + ego auxiliary (V(past)+པ་ཡིན, V+གི་ཡིན, sentence-final V+གི་ཡོད, bare ཡོད as copula) → suggest པ་རེད / སོང, གི་རེད, གི་ཡོད་རེད / གི་འདུག, ཡོད་རེད / འདུག. Blockers: question to 2nd person, quote, literary register. | ✓ ཁོ་ཁྱིམ་ལ་ཡོད་རེད "he is at home" / ✗ ཁོ་ཁྱིམ་ལ་ཡོད (colloquial) | T | medium–high (literary style uses ཡིན/ཡོད for every person) | FLAG |
| 14 | **VERB-PER-03** | Non-volitional verbs cannot take ego-volitional པ་ཡིན or གི་ཡིན. 1st person + NV verb (མཐོང, གོ, ཤེས, ན, རྙེད, ཐོབ, བརྗེད, ཚོར, ཐུག…) + པ་ཡིན → **བྱུང** (WIKI gives པ་རེད); + གི་ཡིན → གི་རེད. | ✓ ངས་ཁོ་མཐོང་བྱུང "I saw him" / ✗ ངས་ཁོ་མཐོང་པ་ཡིན | T (volitional flag UNVERIFIED) | medium | FLAG |
| 15 | **VERB-NEG-05** | With noun + light-verb compounds, the negative goes before the light verb: ✗མ་ལས་ཀ་བྱས → ལས་ཀ་མ་བྱས. Pattern: མ/མི + a token that is not a table verb, followed by a table verb. | ✓ ལས་ཀ་མ་བྱས "didn't work" / ✗ མ་ལས་ཀ་བྱས | T | medium (མ = mother; མ་ as a noun ending) | FLAG |
| 16 | **VERB-NEG-06** | A statement with a 1st-person subject + མ + present stem is a likely error (མ + present is a prohibitive). Suggest མི + present ("won't") or མ + past ("didn't"). | ✓ ང་སང་ཉིན་མི་འགྲོ "I won't go tomorrow" / ✗ ང་སང་ཉིན་མ་འགྲོ | T + time word | medium–high (purpose and conditional clauses: ང་མ་འགྲོ་ན "if I don't go") | FLAG (only sentence-final, no ན) |
| 17 | **VERB-TIME-05** | དེ་རིང + an earlier part of the day (ཞོགས་པ, སྔ་དྲོ, ཉིན་གུང) + imperfective may mean a past event (user test 3). Cannot be decided from letters. | ✓ ང་ཚོས་དེ་རིང་ཉིན་གུང་ཐུག་པ་བཟོས་པ་ཡིན "we made thukpa at noon today" / ? …བཟོ་གི་ཡོད (OK if it is still noon) | M | high | HINT only (add a line to the Tibetan prompt checklist) |
| — | **NON-RULE** | Do **not** enforce "past stem before སྟེ/ཏེ/དེ"; present and past both occur. Do **not** rewrite མ་སོང / མ་ཕྱིན / མ་བྲིས / མ་ཐུབ; they are correct past negatives. Do **not** infer tense from prefix letters. Do **not** "fix" མི་ཡིན / མི་རེད / མ་འདུག / མི་ཡོད by letters alone (person / mother traps). | | | | — |

### 7.1 Suggested data constants for the TS engine

- `VERB_TABLE` = `02-verb-stems.json`. Build lookup maps: `presentOf[past]`, `pastOf[present]` (include the `mst_*` variants), `isPastOnly(s)` (in `past` and not in any present/future/variant), `isPresentOnly(s)`.
- `IMPERATIVE_ONLY_WHITELIST` (rule 1) and `NOUN_HOMOGRAPHS` (བཟོ, ལྟ, སྐྱེ, ཞུ, ཆོས, ཁྲུས, ཁོང, ཁོག, ཚོས, ལོངས, ཤོད, གང, ན, ཐོན, ཕོག, ཉམས…) to suppress rules 5, 6 and 11.
- `PAST_STRONG`, `PAST_HABITUAL`, `FUTURE_STRONG`, `FUTURE_WEAK` (ཕྱི་ལོ without digits), `BLOCKERS` (§4.1).
- `FIRST_PERSON`, `THIRD_PERSON` pronoun lists (§4.4), and `isColloquial(doc)` (§3 register gate).

### 7.2 Proposed test vectors (add to backend tests)

| Input | Expect |
|---|---|
| ཁྱོད་ཀྱིས་ལས་ཀ་དེ་མ་བྱོས། | VERB-NEG-01 AUTO → མ་བྱེད |
| ཁོས་ཁ་ལག་མ་ཟོ། | VERB-NEG-01 FLAG, suggest མ་ཟོས (didn't eat) / མ་ཟ (don't eat) |
| ཁོ་ཁ་སང་མ་སོང་། | no change (correct "didn't go") |
| ཁོ་མ་ཕྱིན། | no change |
| ཨ་མས་ཁ་སང་ཚོང་ཁང་ནས་ཤ་ཉོ་གི་ཡོད་ནས་ཁྱིམ་ལ་ལོག་སོང་། | VERB-CONN-02 AUTO → ཉོས་ནས; ཚོང་ཁང་ནས untouched |
| ང་ཤ་ཟ་གི་མི་ཡོད། | VERB-NEG-02 AUTO → ཟ་གི་མེད |
| ཁོ་བོད་མི་ཡིན། | no change ("he is a Tibetan") |
| ཨ་མ་འདུག | no change ("Mother is here") |
| ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད། | VERB-TIME-03 FLAG, suggestions ཕྱིན་སོང / སོང / ཕྱིན་པ་རེད |
| ཁ་སང་ནས་ཁོ་ན་གི་ཡོད་རེད། | no flag (since-blocker) |
| སྔོན་མ་ཁོ་འདིར་སྡོད་ཀྱི་ཡོད་རེད། | no flag (habitual past) |
| ཕྱི་ལོ་༢༠༢༤ ལོར་ང་ཕྱིན་པ་ཡིན། | no flag (CE year) |
| སང་ཉིན་ང་ལྷ་སར་ཕྱིན་པ་ཡིན། | VERB-TIME-01 FLAG → འགྲོ་གི་ཡིན |
| ང་ཚོས་དེ་རིང་ཉིན་གུང་ཐུག་པ་བཟོ་གི་ཡོད། | no deterministic flag; HINT only |

### 7.3 Open questions for the native reviewer

1. Is སོང used with 1st-person non-volitional events (ང་ན་སོང) acceptable in written MST? Is it acceptable as a 1st-person form at all (cf. user-test suggestion བཟོས་སོང for ང་ཚོས)?
2. Negative of V+བྱུང: is ང་ས་མཐོང་མ་བྱུང or ང་ས་མ་མཐོང preferred in writing?
3. Is སྡོད་ནས (present + ནས) acceptable in colloquial writing, or always བསྡད་ནས?
4. ཚར: past stem only (ཟས་ཚར) or both (ཟ་ཚར)?
5. Volitional flags in the JSON, especially ངུ, སླེབ, ཐོན, འཕུར.
6. Root-letter gender list (§0 P7): which tradition should we follow, if any?
7. Is the colloquial-register heuristic (§3) good enough, or should register come from the model's output?
