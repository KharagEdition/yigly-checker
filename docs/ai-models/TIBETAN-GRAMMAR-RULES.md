# Tibetan grammar rules: the rule layer after the AI

**Status:** research done 2026-11-09; **not yet checked by a native Tibetan speaker** (questions in section 8).
**Audience:** the Tibetan reviewer, the team member researching rules, and engineers / AI tools building the engine.
**Builds on:** [TIBETAN-GRAMMAR-ENGINE.md](TIBETAN-GRAMMAR-ENGINE.md) (what already ships) and the team's
"Tibetan Rule-Based Grammar Engine Reference & Specification" (Google Doc, checked in section 3).

Detail for every rule (sources, more examples, false-positive notes) is in [`tibetan-rules/research/`](tibetan-rules/research/);
the word lists are in [`tibetan-rules/data/`](tibetan-rules/data/).

## 1. Summary

| Question | Answer |
|---|---|
| Why rules? | The reviewer's test ("Yigly Errors") showed the AI misses tense, verb forms, a wrong ergative, a missing la-don and word order. Many of these follow fixed rules, so code can catch them every time. |
| Where do they run? | After the model, on its corrected text, in TypeScript (`backend/src/utils/tibetan/`). Same place as today's particle rules. No extra model call. |
| How many rules? | 23 case/particle rules, 17 verb/tense/negation rules, 15 honorific rules, 9 word-order rules, 13 punctuation rules, 18 spelling rules. |
| Can all of them change text on their own? | **No.** Each rule is marked **AUTO** (safe: shown as a normal suggestion) or **FLAG** (shown as a "possible issue" with options, because correct text can look the same). Section 2. |
| Is the team spec right? | Mostly the letter tables are right. Some rules in it would damage correct text (for example "change མ་སོང to མ་འགྲོ": མ་སོང also means "did not go"). Section 3. |
| Do we need botok / Python? | **No.** Every rule works on syllables, which our TypeScript already splits. botok's dictionary data is not cleared for commercial use. |
| Bugs found in what ships | Two, fixed in PR #173: suffix འ (དགའ་གི became དགའའི instead of དགའི) and ཀུན་ཏུ "corrected" to ཀུན་དུ. Two more to fix next: wrong pairs in the honorific list the prompt uses (ན→སྐུ་བསྙུང, where ན is mostly a particle) and "Casual: ཁྱེད" in the prompt (ཁྱེད is the polite "you"). |

## 2. How the rules run

```
user text ──► model (DeepSeek chain) ──► fixed text
                                           │
                    normalise Unicode ◄────┘  (ORTH-01/02, invisible)
                                           │
                    guards: skip quotes, courtesy formulas, Sanskrit/mantra syllables
                                           │
              AUTO rules: change the fixed text  ──►  word diff  ──►  red suggestions (as today)
              FLAG rules: add a "possible issue" with 1–3 options ──►  blue suggestions (the "clarity" style)
```

- Every suggestion still needs the user's click; nothing is applied silently. AUTO only means "confident enough to show as
  a normal correction".
- Rules run on every result, including cached ones, so a rule fix reaches users at once (relevant to the cache change).
- Every rule has an ID, a plain-English reason shown to the user, and tests with correct text that must **not** change.
- Kill switches stay: `TIBETAN_RULES_ENABLED`, plus one switch per new rule group.

## 3. Check of the team spec

| Claim in the team spec | Verdict | Correct rule |
|---|---|---|
| Genitive / ergative by final letter (ཀྱི ཀྱིས after ད བ ས; གི གིས after ག ང; གྱི གྱིས after ན མ ར ལ; འི / ས after a vowel) | Right | Already built. |
| Ergative after a vowel can be "འིས" | Wrong | Joined ས (ཁོས, དེས); ཡིས only in verse. |
| Genitive འི after any open syllable | Incomplete | Not for the imperfective གི (འགྲོ་གི་ཡོད stays). Already protected. |
| Drop the suffix འ when a particle joins (དགའི, དགས) | Right | Our code got this wrong; fixed in PR #173. |
| La-don ཏུ / དུ / སུ / ར by final letter | Right | Already built. |
| ལྷག་བཅས: དེ after ད, ཏེ after ན ར ལ ས, སྟེ after ག ང བ མ འ and vowel | Right | New rule CASE-08 (never rewrite an existing དེ: it also means "that"). |
| ཞེས after ས (not ཤེས) | Right | New rule CASE-09 (never touch ཤེས "know"). |
| ཤིག after ང ན མ འ ར ལ / vowel for commands | Wrong | ཞིག there; ཤིག only after ས. CASE-10. |
| da-drag words (ཀུན, གྱུར, ཕྱིན, བསྟན …) take ཏུ / ཅིང / ཏོ | Mostly wrong for modern text | Only fixed words keep it: ཀུན་ཏུ, ཤིན་ཏུ. The reviewed benchmark data treats ཕྱིན་ཅིང as wrong (it should be ཕྱིན་ཞིང). Accept old forms, never force them. |
| པ after ག ད ན བ མ ས, བ after ང འ ར ལ and vowel | Right for verb stems only | Adjectives and people/place words break it (དཀར་པོ, ཞིང་པ, ལྷ་ས་པ). CASE-14 uses the verb list. |
| ནས for place/time "from", ལས for "than" and "except" | Right | CASE-19 / CASE-20 with word lists. |
| Negation: མི + present/future, མ + past | Right as a start | ཡོད → མེད, ཡིན → མིན, ཡོད་རེད → ཡོད་མ་རེད, འདུག → མི་འདུག; མ་ཐུབ "couldn't" is correct. |
| "Never མ + imperative; མ་སོང, མ་ཕྱིན are wrong" | Partly wrong, dangerous | མ་སོང and མ་ཕྱིན are the normal "did not go". Only imperative-only forms (མ་བྱོས, མ་ཟོ …) in a command become མ + present. VERB-NEG-01. |
| Tense from prefix letters (བ = past, ག ད འ = present) | Wrong as a rule | Real verbs break it; tense comes from the verb table. |
| Suffix genders (ག ད ས masculine …) | Wrong | Masculine ག ད བ ས, feminine ང མ འ, neutral ན ར ལ. Not needed by code anyway. |
| Prefix tables: ག, ད, འ, མ lists | Right | — |
| Prefix བ list | Wrong | With a bare root, བ only goes before ཀ ག ཅ ཏ ད ཙ ཞ ཟ ཤ ས. ཇ ཉ ན ཛ ང only with a superscript (བརྗ, བསྙ). ར ལ are never a root after བ. |
| One version lists ཇ ཛ after prefix ག | Wrong | ག never goes before ཇ or ཛ. |
| "Flip གཀ to དཀ automatically" | Wrong | Not unique: གཀ could be དཀ or བཀ. FLAG with suggestions (ORTH-08). |
| Transitive verb: always add the ergative | Too strong | Needed with a transitive verb in the past; in the present it is often left out. FLAG only. |
| Intransitive verb: strip the ergative | Right for people, wrong for causes | ནད་ཀྱིས་ཤི "died of illness" is correct. Only for pronoun subjects, FLAG (CASE-15). |
| First person never takes an honorific verb | Right, but FLAG only | Exceptions: quotes, requests (ཁྱེད་རང་ཕེབས་རོགས་ཞུ), ང as receiver, courtesy formulas. HON-01. |
| ཟ humble = ཞུ / གསོལ་བ་བཏབ | Wrong | No humble "eat"; གསོལ་བ་འདེབས means "pray". |
| ཞབས་སྟེགས = chair, དབུ་ཁྲིད honorific | Wrong | ཞབས་སྟེགས is a footstool (chair: བཞུགས་ཁྲི); དབུ་ཁྲིད is a plain word. |
| ཉོ → གཟིགས | Unverified | Reviewer question. |
| Run botok (Python) and the sample code | Not usable | The sample calls functions botok does not have; botok's data licence is unclear; not needed. |

## 4. The reviewer's test errors and how each is caught

| Error in the test | Rule | What happens |
|---|---|---|
| ཉོ་གི་ཡོད་ནས (bought, then…) | VERB-CONN-02 | AUTO → ཉོས་ནས. "Verb + གི་ཡོད + ནས" is never correct. |
| ཁ་སང … འགྲོ་གི་ཡོད (yesterday … goes) | VERB-TIME-03 | FLAG with ཕྱིན་སོང / སོང / ཕྱིན་པ་རེད. Not AUTO: "yesterday" can go with a past progressive, "since yesterday" (ཁ་སང་ནས) or reported speech. |
| …དེ་རིང་ཉིན་གུང་ཐུག་པ་བཟོ་གི་ཡོད (meaning "made") | none | "Today at noon" is not proof of past. Left to the model: a tense line is added to the Tibetan prompt checklist (VERB-TIME-05). |
| ཁོ་ཚོས … འགྲོ་གི་ཡོད (ergative with "go") | CASE-15 | FLAG → ཁོ་ཚོ (pronoun + intransitive verb list). |
| སློབ་གྲྭ་འགྲོ (no la-don) | CASE-17 | FLAG → སློབ་གྲྭར (place list + motion verb). |
| …འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། (time after the verb) | ORDER-01 | FLAG: "the time phrase should come before the verb". Moving it is offered as one rewrite suggestion. |

## 5. Rule catalogue

Action: **AUTO** = shown as a normal correction · **FLAG** = shown as a possible issue with options · **GUARD** = stops
other fixes from doing damage · **HINT** = goes into the model prompt, no code check. "Built" = already ships.

### 5.1 Cases and particles (detail: `research/01-cases-particles.md`)

| ID | Rule | Example (✓ right / ✗ wrong) | Action |
|---|---|---|---|
| CASE-01/02/03 | Genitive, ergative, la-don by final letter | ✓ བོད་ཀྱི ✗ བོད་གྱི | Built |
| CASE-04 | Drop the suffix འ when a particle joins | ✓ དགའི, མཐར ✗ དགའའི, མཐའར | Fixed (#173) |
| CASE-05 | Imperfective གི is not a genitive | ✓ ཟ་གི་ཡོད ✗ ཟའི་ཡོད | Built |
| CASE-06/11/12 | Concessive, sentence-final, question particles | ✓ བྱས་ཀྱང, ཡིན་ནོ, ཡིན་ནམ | Built |
| CASE-07 | Connective ཅིང / ཞིང / ཤིང | ✓ ལེགས་ཤིང ✗ ལེགས་ཞིང | Built (FLAG: ཞིང་ཁ field, ཤིང wood) |
| CASE-08 | སྟེ / ཏེ / དེ by final letter | ✓ བྱས་ཏེ, བཤད་དེ ✗ བྱས་སྟེ | AUTO (never rewrite an existing དེ) |
| CASE-09 | ཅེས after ག ད བ, ཞེས elsewhere (also after ས) | ✓ ཡིན་ཞེས ✗ ཡིན་ཅེས | AUTO (never touch ཤེས) |
| CASE-10 | ཅིག / ཞིག / ཤིག after a noun | ✓ མི་ཞིག, དེབ་ཅིག ✗ མི་ཤིག | AUTO for nouns (exceptions ལྷན་ཅིག, སྐད་ཅིག, ཞིག་རལ) |
| CASE-13 | Fixed da-drag words | ✓ ཀུན་ཏུ, ཤིན་ཏུ | Built (#173) |
| CASE-14 | པ / བ after a verb stem | ✓ སོང་བ, བྱེད་པ ✗ སོང་པ | AUTO (verb list only) |
| CASE-15 | No ergative with an intransitive verb | ✓ ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ ✗ ཁོ་ཚོས་… | FLAG (pronouns only) |
| CASE-16 | No ergative before a copula | ✓ ཁོ་སློབ་ཕྲུག་ཡིན ✗ ཁོས་… | FLAG |
| CASE-17 | La-don on a destination | ✓ སློབ་གྲྭར་འགྲོ ✗ སློབ་གྲྭ་འགྲོ | FLAG (place + motion lists) |
| CASE-18 | ལ on a clock time | ✓ ཆུ་ཚོད་བརྒྱད་ལ་འགོ་འཛུགས | FLAG (not durations) |
| CASE-19/20 | ལས for "than", ནས for "from" a place | ✓ ང་ལས་ཆེ, ལྷ་ས་ནས་ཡོང | FLAG |
| CASE-21 | Possessor takes ལ, not the ergative | ✓ ང་ལ་དངུལ་ཡོད ✗ ངས་དངུལ་ཡོད | FLAG |
| CASE-22/23 | Verse ཡི / ཡིས in prose; genitive written for ergative | ✗ ཁོང་གི་བྲིས་སོང | FLAG (style / meaning) |

### 5.2 Verbs, tense and negation (detail: `research/02-verbs-tense.md`)

| ID | Rule | Example | Action |
|---|---|---|---|
| VERB-CONN-02 | "Verb + གི་ཡོད + ནས" → past stem + ནས | ✓ ཉོས་ནས ✗ ཉོ་གི་ཡོད་ནས | AUTO |
| VERB-NEG-02 | Negative on the auxiliary after verb + གི | ✓ ཟ་གི་མེད ✗ ཟ་གི་མི་ཡོད | AUTO |
| VERB-NEG-03 | ཡོད་རེད → ཡོད་མ་རེད | ✗ ཡོད་མི་རེད | AUTO |
| VERB-NEG-01 | "Don't" = མ + present stem | ✓ མ་བྱེད ✗ མ་བྱོས | AUTO in a command; else FLAG (མ་བྱོས may be a typo for མ་བྱས) |
| VERB-CONN-01 | Verb before "having done" ནས takes the past stem | ✓ ཟོས་ནས ✗ ཟ་ནས | AUTO for 30 common verbs, else FLAG |
| VERB-STEM-01/02 | Past stem with སོང / བྱུང; present stem with གི་ཡོད | ✓ བཟོས་སོང ✗ བཟོ་སོང | FLAG |
| VERB-TIME-01/02/03 | Time word agrees with the tense | ✓ ཁ་སང་…ཕྱིན་སོང ✗ ཁ་སང་…འགྲོ་གི་ཡོད | FLAG, with blockers: ཁ་སང་ནས "since", habitual words, quotes, questions, ཕྱི་ལོ + year |
| VERB-NEG-04/05/06 | མ (not མི) + past; negative before the light verb; ང + མ + present | ✓ ལས་ཀ་མ་བྱས ✗ མ་ལས་ཀ་བྱས | FLAG |
| VERB-PER-01/02/03 | I/we with ཡིན / ཡོད, he/she with རེད / འདུག; involuntary verbs take བྱུང | ✓ ངས་ཁོ་མཐོང་བྱུང | FLAG, everyday style only (literary Tibetan uses ཡིན / ཡོད for everyone) |
| VERB-TIME-05 | Tense from meaning ("made" today) | — | HINT |
| Never | Rewrite མ་སོང / མ་ཕྱིན / མ་ཐུབ; fix མི་ཡིན / མི་རེད / མ་འདུག by letters (མི "person", མ "mother": བོད་མི་ཡིན, ཨ་མ་འདུག); require past before སྟེ / ཏེ | — | — |

### 5.3 Honorifics (detail: `research/03-honorifics-order.md`)

| ID | Rule | Example | Action |
|---|---|---|---|
| HON-15 | Fix our honorific list: remove ན→སྐུ་བསྙུང, ལྟད→གཟིགས, ལྟ→མཇལ, སྦྱོང→གནང; move ཕུལ / འབུལ to a humble list; fix "Casual: ཁྱེད" in the prompt | — | Data fix, first |
| HON-07/10/11/12/14 | Guards: never replace a content verb with bare གནང (V + གནང); never make hearsay ཟེར or the auxiliaries ཡོང / སོང / བྱུང honorific; leave quotes alone; never flag courtesy formulas (ཐུགས་རྗེ་ཆེ, བཀྲ་ཤིས་བདེ་ལེགས་ཞུ …) | ✗ ཡི་གེ་གནང for ཡི་གེ་སྦྱོང | GUARD |
| HON-08 | Honorific noun + plain light verb → གནང | ✓ ཞལ་པར་གནང ✗ ཞལ་པར་བཏང | AUTO |
| HON-05 | Writer's own body part / belonging stays plain | ✓ ངའི་མགོ ✗ ངའི་དབུ | AUTO |
| HON-04 | Respected person's body part / belonging is honorific | ✓ ཁོང་གི་དབུ ✗ ཁོང་གི་མགོ | AUTO (checked nouns) |
| HON-01 | Writer's own action without honorific verb | ✓ ང་ལྷ་སར་ཕྱིན ✗ ང་ལྷ་སར་ཕེབས | FLAG (offer plain and humble) |
| HON-02 | Writer giving to a respected person: ཕུལ, not གནང | ✓ ངས་རྒན་ལགས་ལ་…ཕུལ | FLAG |
| HON-03/06/09/13 | Respected subject + plain verb; ཁྱོད with an honorific verb; plain noun with གནང; humble verb on a respected doer | ✓ རྒན་ལགས་…ཕེབས་སོང | FLAG |

### 5.4 Word order and punctuation (detail: `research/03-honorifics-order.md`)

| ID | Rule | Example | Action |
|---|---|---|---|
| PUNCT-01/02 | No tsheg before a shad, except after ང | ✓ ཡིན། སོང་། | Built |
| PUNCT-09/10 | No space before a shad (except after ག/ཀ); no stray shad at the start | ✗ ཡིན ། | AUTO |
| PUNCT-03 | No shad after a final ག / ཀ (traditional) | ✓ ཡག་པོ་འདུག ཁོ… | FLAG, as a style setting (reviewer to decide the default) |
| PUNCT-04/11/12 | Missing shad between sentences; Western ? . in Tibetan; shad before a particle | ✗ ཡིན་ནམ? | FLAG |
| PUNCT-05/06/07/08/13 | Clause shad, double shad, ༑ and special marks are accepted, never "corrected" | — | GUARD |
| ORDER-01 | Nothing after the final verb/auxiliary before the shad | ✗ …འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། | FLAG |
| ORDER-02/04 | Negative on the auxiliary; inside a noun + verb compound | ✓ འགྲོ་གི་མ་རེད, ལས་ཀ་མི་བྱེད | FLAG / AUTO for listed compounds |
| ORDER-05/06 | Numeral and genitive order | — | Not coded (too many correct exceptions) |

### 5.5 Spelling within a syllable (detail: `research/04-orthography-tools.md`)

| ID | Rule | Example | Action |
|---|---|---|---|
| ORTH-01/02 | Normalise Unicode and mark order before anything else | ཀ ི ྱ → ཀྱི | AUTO, invisible |
| ORTH-03/04 | Doubled vowel; double tsheg; wrong tsheg code point | ལུུས → ལུས | AUTO |
| ORTH-07 | Syllable validator from the CC0 syllable lists the keyboards already use | ✗ གཀར, བཇ, ཡིནས | FLAG |
| ORTH-08/16/18 | Suggestions for an impossible syllable (prefix, missed subjoined letter) | སཀད → སྐད, དཅིག → གཅིག | FLAG with ranked options |
| ORTH-12 | Sanskrit / mantra syllables are exempt | ཧཱུྃ, བཛྲ | GUARD |
| ORTH-05/06/09–11/13/15/17 | Look-alike characters, suffix and post-suffix errors, merged syllables, digits, Wylie leftovers | བཀྲཤིས → བཀྲ་ཤིས | FLAG |

## 6. Build order

Each step is its own PR with tests (right text that must not change, plus the wrong text it must catch) and the
734-case ground-truth check.

1. **Live fixes.** PR #173 (done). Next: HON-15 (honorific list and prompt wording).
2. **Letters-only AUTO rules:** ORTH-01/02/03/04, PUNCT-09/10, CASE-08, CASE-09, CASE-10 (nouns).
3. **Rules with word lists (AUTO):** VERB-CONN-02, VERB-NEG-01/02/03, VERB-CONN-01 (30 verbs), CASE-14, HON-04/05/08,
   ORDER-04, plus all GUARD rules. Needs the verb table and honorific list as TypeScript data.
4. **FLAG channel:** a "possible issue" suggestion with options (the blue "clarity" style the web editor already has),
   wired through the API, web, Android, iOS and desktop. Then: CASE-15/16/17/21, VERB-TIME-01/02/03, VERB-STEM-01/02,
   HON-01/02/03, ORDER-01, ORTH-07/08/16.
5. **Prompt:** add tense, intransitive-ergative, destination la-don and word order to the Tibetan checklist (HINT rules).
6. **Measure:** new benchmark cases for these error types once the reviewer has checked the answer keys.

## 7. Data and licences

| File | What | Source / licence |
|---|---|---|
| `data/02-verb-stems.json` | 201 verbs: present, past, future, imperative, transitive, volitional, honorific | Stems checked against the CC0 Tibetan Verbs Database (185 match; 16 marked unverified). Labels need the reviewer. |
| `data/01-verb-classes.json` | 175 verbs: transitive / intransitive / both | Textbook knowledge; all need the reviewer. |
| `data/03-honorifics.json` | 273 plain → honorific (→ humble) pairs | 174 verified, 75 likely, 24 unverified. |
| `data/03-register-examples.json` | 8 sentences in simple / standard / formal / academic / shorter / longer | For the rewrite (tone) prompt examples; reviewer to check. |
| Syllable validator | Generated from eroux/tibetan-spellchecker lists | CC0; already used by the iOS and Android keyboards. |

Usable for a closed-source product: the eroux lists and verb database (CC0), `tibetan-ewts-converter` (Apache-2.0),
lucene-bo rules (Apache-2.0), the ACTib corpus (CC-BY 4.0, attribution). **Not usable** without a legal review or contract:
botok's dictionary data, Monlam data. **Not usable at all:** GPL/AGPL tools (Sambhota, termatype, Byro's validator).

## 8. Questions for the native reviewer

Cases and particles
1. In today's writing, is it ཅེས after ག ད བ (ཡོད་ཅེས), or ཞེས everywhere?
2. After an open verb in a command: ཞིག or ཤིག?
3. Is the ergative required with a transitive verb in the present tense in written prose?
4. Which old da-drag words are still written with ཏུ / ཅིང / ཏོ besides ཀུན་ཏུ and ཤིན་ཏུ?

Verbs
5. Can the first person take སོང (ང་ན་སོང; ང་ཚོས་ཐུག་པ་བཟོས་སོང)?
6. Negative of verb + བྱུང: ང་ས་མཐོང་མ་བྱུང or ང་ས་མ་མཐོང?
7. Is སྡོད་ནས acceptable, or always བསྡད་ནས?
8. With ཚར: past stem only (ཟས་ཚར) or both (ཟ་ཚར)?
9. Check the "voluntary / involuntary" labels in `02-verb-stems.json` (especially ངུ, སླེབ, ཐོན, འཕུར).

Honorifics
10. ཕྱག་རྟགས: gift or signature?
11. Honorific of ན "be ill": སྙུང, སྐུ་ཁམས་མ་བདེ, or both? Is སྐུ་བསྙུང a real form?
12. ཉོ → གཟིགས in written Tibetan?
13. ཧ་གོ → མཁྱེན or ཐུགས་ལ་ཆུད?
14. Shoes: ཞབས་ལྷམ or ཕྱག་ལྷམ? House: གཟིམ་ཤག?

Punctuation and style
15. No shad after a final ག: at every sentence end, or only at line end? What should Yigly do by default?
16. Is bare ཡོད with "he/they" acceptable in written standard (ཁོ་ཚོ་…འགྲོ་གི་ཡོད)?
17. The register example sentences marked "low" in `03-register-examples.json`.
