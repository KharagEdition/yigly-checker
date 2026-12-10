# Yigly Tibetan rule base: the full report

*Status as of 2026-11-14. Branch `feat/tibetan-rule-engine`, PR #186 (open, targets `main`). Written from the code, the tests, the benchmark files and the research documents; every section was checked against its sources by a second reader, then checked for gaps by a third. Nothing here has been checked by a native Tibetan speaker yet.*

**How to read this document.** Start with the executive summary. Sections 1–8 are the detail: where the work came from, every rule, every benchmark, how rules and AI work together, the limits, the prompt history, and what to do next. The appendix lists the places where sections count the same thing differently, and why.

**Contents**
1. Background and sources (the reviewer's test, the team's document, our research, licences, PR timeline)
2. The rules, part 1: spelling, punctuation, particles, numbers, sentence checks
3. The rules, part 2: case, verbs, honorifics, word order, the model check
4. Benchmarks: rules only, AI only, both
5. How the rules help the AI
6. Where we are not at 100%, and why
7. Changes to the Tibetan AI prompt
8. How to improve further, with sources
9. Status, size, and reading guide
10. Appendix: consistency notes

> **Cost update (2026-12-09):** measured prices, prompt-cache rates, rules-first and gate pipelines and a shorter
> Tibetan prompt are in [`TIBETAN-COST-ACCURACY.md`](TIBETAN-COST-ACCURACY.md).

## Executive summary

1. **Very little of this work is live yet.** Production runs the 27 Oct prompt (version 1, which still has the wrong honorific pairs and calls ཁྱེད "casual"), the old particle and shad rules with the PR #173 suffix-འ fix, the cache fix (#183) and the font fix (#172). The rule engine, the model veto and prompt versions 2 and 3 are all in PR #186, which is still open.
2. **#184 and #185 never reached `main` on their own.** GitHub shows them as merged, but into the branch `fix/tibetan-rules-a-suffix`, after #173 had already gone to `main`. PR #186 now targets `main` and carries both, so they go live when #186 is merged.
3. **What the rules are based on.** The team's spec and 6 research files, checked claim by claim. The letter tables in the spec were mostly right. Its "always do X" rules would damage correct text, so many of our rules flag instead of fixing.
4. **Size of the engine.** About 109 rule IDs in 9 areas, using a 201-verb table and a 273-pair honorific table. Only VERIFIED data may drive an auto fix.
5. **Rules alone, no AI:** 78.4% of 2,481 planted errors fixed (81.4% on the 734 reviewed cases), against 52.4% for the old rules. No correct text was ever changed. It costs $0 and takes about 1.5 ms per text.
6. **AI alone** (DeepSeek v4.1 flash 1017): 63.0% fixed (66.1% reviewed), and it changed 13 of 174 correct texts.
7. **AI then rules** (what the app will do): 86.7% fixed (89.7% reviewed), 74.4% of cases fully correct, precision 94.9%, harm 12. Running the rules first as well gives 87.5% and harm 10.
8. **The two sides complement each other.** The AI almost never fixes particle forms (sentence-final 6.7%, concessive 18.6%), and the rules fix 98–100% of them. The AI is better wherever meaning decides: missing ergative 64% against 4.5%, missing la-don 75% against 0%.
9. **What is still not fixed** (reviewed set, 207 errors): 72 the rules flag but do not change on purpose, 68 need meaning, 33 the AI changed into something else, 21 are answer-key problems, 7 have no rule yet, and 6 come from one failed AI answer.
10. **Bugs found while writing this report are fixed.** In the full engine the particle rule wrongly joined a second particle (ངའི་གི → ✗ ངའིའི, ཁོང་གི་གི → ✗ ཁོང་གིའི), and a spelling flag could hide a sure fix (ཟའ → གཟའ). All are guarded and tested in PR #186.
11. **Prompt changes.** We changed only the Tibetan grammar prompt. Version 2 fixed the honorific list. Version 3 stopped the model rewriting pronouns (66 such edits in the first run, 0 now) and limited when it adds an ergative. The tone and translation prompts are unchanged.
12. **Other models (added 2026-11-14, from saved answers, $0).** Monlam's Melong is a better corrector alone (77–81% against 66–71%), but with the rules DeepSeek wins (89.7% against 84.0% on the reviewed set) and changes far fewer correct texts (2 against 28 of 67). DeepSeek with the production prompt (version 1) plus the rules scores about the same as version 3 (90.1%): most of the gain comes from the rules, not the prompt. See Section 4.5.
13. **Every number is optimistic.** Rules were tuned on the reviewed cases, the 571 draft cases are unreviewed, the four-way run used one model, and no setup was run twice to measure run-to-run noise. Next steps: native review (40 questions), show flags on mobile and desktop, track precision per rule in production, and build a verb-frame table.

---

## Glossary

| Word | Meaning |
|---|---|
| **Auto (auto fix)** | A rule that is sure enough to write its fix into the text. The user sees a normal correction and still clicks to accept it. |
| **Flag / possible issue** | The rule points at the words and offers 1–3 options plus "Keep as is", but does not change the text. It is used when correct Tibetan can look the same as the mistake. On the web it is shown as a blue card; Android, iOS and desktop do not show it yet. |
| **Gold / answer key** | For each test case, the corrected text and the list of planted errors (wrong form → right form) that the score is checked against. |
| **Reviewed vs draft** | Reviewed: the 734 cases (2,005 errors) checked by the Tibetan reviewer (the repo says "Tibetan reviewer", not "native"). Draft: 571 cases (476 errors) written during the rule work and not checked by anyone yet. |
| **Harm** | A text that was already correct and came back changed. It is counted on 174 such texts. 0 is the goal. |
| **Precision** | Of all the changes a setup made, the share that were really needed. |
| **La-don (ལ་དོན)** | The "to / at / in" particles: ལ, སུ, ཏུ, དུ, ར, རུ, ན. |
| **Ergative (བྱེད་སྒྲ)** | The marker on the doer of an action: ས, གིས, ཀྱིས, གྱིས (ངས, ཁོས). |
| **Tsheg (་)** | The dot between syllables. |
| **Shad (།)** | The vertical stroke that ends a clause or sentence. |
| **Honorific (ཞེ་ས)** | Respectful words used for a respected person's actions, body and belongings (མགོ → དབུ, འགྲོ → ཕེབས). Humble words (ཕུལ, ཞུས) are the writer's own actions toward that person. |
| **In-sample** | The rules or prompt were tuned on the same cases they are scored on, so the score looks better than it will on new text. |

---

## 1. Background: why we built a Tibetan rule base, and what it is based on

This section explains where the rule work started, which documents it is based on, and what each pull request changed.

*(Terms: see the Glossary at the top of this document.)*

### 1. The reviewer's test document "Yigly Errors"

The native reviewer tested the web app and wrote down what went wrong. The file has five screenshots and short notes. It was created on 2026-11-07 and last changed on 2026-11-08.

| # | What the reviewer reported | Tibetan example (from the screenshot or note) | What the app did |
|---|---|---|---|
| 1 | "Once the wrong sentences is written and then checked by the application, it won't check again even if the wrong is written." | ང་བོད་པ་ཡོད། ང་སང་ཉིན་ལྷ་ས་འགྲོ་གི་ཡོད། ངའི་ཨ་མ་ཚོང་ཁང་ནས་ཤ་དང་འབྲས་ཉོས་སོང་། … | It showed "No suggestions". The cause was the server cache, which kept and reused the first AI answer. Fixed in PR #183. |
| 2 | Rewrite in another tone: "Same sentence with minimum word change or no change at all is suggested." | མི་ཚེ་ནི་ལམ་ཡུན་རིང་པོ་ཞིག་དང་འདྲ་བ་ཡིན། … (the "Formal" rewrites were almost the same as the original) | Tone rewrites came back nearly unchanged. Since PR #183, rewrites are no longer cached. |
| 3 | "Still not suggesting properly for past tense." Note: "Yesterday" with འགྲོ་གི་ཡོད should be སོང་. | ✗ ཁ་སང་ང་ཚོ་ཚོང་ཁང་དུ་འགྲོ་གི་ཡོད། ✓ …སོང་ (the reviewer's word) | The app made 3 other suggestions and missed the tense. |
| 4 | "Not able to properly understand the sentence." Notes: "The present form ཉོ་གི་ཡོད is used for a past event before ནས. Use the past form: ཉོས་ནས." and "The present progressive is used for 'made'. Use the past: བཟོས་སོང་." | ✗ ངའི་ཨ་མ་ཁ་སང་ཚོང་ཁང་ནས་ཤ་དང་ཚལ་མང་པོ་ཉོ་གི་ཡོད་ནས། ང་ཚོ་དེ་རིང་ཉིན་གུང་ལ་ཐུག་པ་བཟོ་གི་ཡོད། ✓ ངའི་ཨ་མས་ཁ་སང་ཚོང་ཁང་ནས་ཤ་དང་ཚལ་མང་པོ་ཉོས་ནས། ང་ཚོས་དེ་རིང་ཉིན་གུང་ལ་ཐུག་པ་བཟོས་ཡིན། | The app only suggested མ → མས (the ergative). It missed both verbs. The note says བཟོས་སོང་, but the reviewer's corrected sentence ends བཟོས་ཡིན. Both are shown here. |
| 5 | "Not suggesting correct grammar particles (འཕྲད་དང་ལ་དོན།) and not able to properly arrange sentences." | ✗ ཁོ་ཚོས་ཉིན་རེར་སློབ་གྲྭ་འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། ✓ 1) ཁོ་ཚོ་ཉིན་རེར་ཆུ་ཚོད་བརྒྱད་ལ་སློབ་གྲྭར་འགྲོ་གི་ཡོད། ✓ 2) ཁོ་ཚོ་ཉིན་ལྟར་ཆུ་ཚོད་བརྒྱད་པར་སློབ་གྲྭར་འགྲོ་གི་ཡོད། | The app only suggested a tsheg-before-shad fix. It missed three errors: the ergative ཁོ་ཚོས with "go", the missing la-don on སློབ་གྲྭ, and the time phrase placed after the verb. |
| 6 | Not written in the notes, but seen in screenshots 3–5 | — | The Tibetan text in the suggestion cards was very small. Fixed in PR #172. |

Source: `C:\Users\tashi\Downloads\Yigly Errors.docx` (text from `word/document.xml`; Tibetan copied by hand from enlarged screenshots image1–image5). Row 6 is from the description of PR #172.

**How the rules now handle the errors in rows 3–5** (from section 4 of TIBETAN-GRAMMAR-RULES.md):

| Error | Rule | What the rule does |
|---|---|---|
| ཉོ་གི་ཡོད་ནས | VERB-CONN-02 | AUTO → ཉོས་ནས. "Verb + གི་ཡོད + ནས" is never correct. |
| ཁ་སང … འགྲོ་གི་ཡོད | VERB-TIME-03 | FLAG with ཕྱིན་སོང / སོང / ཕྱིན་པ་རེད. It is not AUTO because "yesterday" can also go with a past progressive, with ཁ་སང་ནས ("since yesterday") or with reported speech. |
| …དེ་རིང་ཉིན་གུང་ལ་ཐུག་པ་བཟོ་གི་ཡོད ("made") | none (HINT VERB-TIME-05) | "Today at noon" does not prove the past tense, so this is left to the AI. The rules document plans a tense line for the Tibetan prompt checklist (build step 5). **That line is not in the prompt yet.** The checklist in `grammar.prompt.ts` (on `main` and in the `tib-engine` branch) covers honorifics, the ergative, particles and tsheg/shad only. |
| ཁོ་ཚོས … འགྲོ་གི་ཡོད | CASE-15 | FLAG → ཁོ་ཚོ (a pronoun with a verb from the "intransitive" list, meaning a verb with no object, like "go"). |
| སློབ་གྲྭ་འགྲོ | CASE-17 | FLAG → སློབ་གྲྭར (a word from the place list + a motion verb). |
| …འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། | ORDER-01 | FLAG: "the time phrase should come before the verb". |

Source: `tib-rules-doc/docs/ai-models/TIBETAN-GRAMMAR-RULES.md`, sections 4 and 6; `backend/src/modules/grammar/grammar.prompt.ts` (`GRAMMAR_TIBETAN_ADDENDUM`).

### 2. The team's research document (spec.txt)

A team member wrote "Tibetan Rule-Based Grammar Engine Reference & Specification" with an AI tool. We read it from the text copy `spec.txt`. It proposed:

- **Pipeline:** split text at tsheg and shad, group the syllables into words with **botok** (a Python word splitter from OpenPecha), then break each syllable into its 7 parts (prefix, superscript, root, subscript, vowel, suffix, post-suffix).
- **Pass 1, particle rules (Sum cu pa):** fix every particle by the last letter of the syllable before it. This covers the genitive, ergative, la-don, ནས / ལས, and the six dependent particle groups (sentence-final, concessive ཀྱང, ལྷག་བཅས སྟེ/ཏེ/དེ, connective ཅིང/ཞིང/ཤིང, question, ནི/དང).
- **Pass 2, Tagjugpa:** check prefix + root pairs using the "gender" of letters, and check verb tense stems.
- **Pass 3, honorifics and case frames:** use transitivity (whether a verb takes an object) to require or remove the ergative, apply honorific noun prefixes and honorific / humble verbs, and block honorific verbs after "I" (§6.4).
- **Python sample code** using botok.

**Every claim we checked.** The verdict and correction come from section 3 of TIBETAN-GRAMMAR-RULES.md. The column "In spec.txt?" shows whether we found the claim in this copy of the team document. Research file 04 (and one row in section 3) also refers to an "other version" of the team document, which we do not have as text.

| Claim in the team document | In spec.txt? | Our verdict | Correct rule / what we did |
|---|---|---|---|
| Genitive / ergative by final letter (ཀྱི ཀྱིས after ད བ ས; གི གིས after ག ང; གྱི གྱིས after ན མ ར ལ; འི / ས after a vowel) | Yes (§3 table) | Right | Already built. |
| Ergative after a vowel can be "འིས" | Yes (§3, case 3 list) | Wrong | Use joined ས (✓ ཁོས, དེས). ཡིས only in verse. |
| Genitive འི after any open syllable | Yes (§3 table) | Partly (incomplete) | Not for the imperfective གི: ✓ འགྲོ་གི་ཡོད stays. Already protected. |
| Drop the suffix འ when a particle joins | Yes (§3 note) | Right | ✓ དགའི, དགས ✗ དགའའི. Our code got this wrong; fixed in PR #173. |
| La-don ཏུ / དུ / སུ / ར by final letter | Yes (§3) | Right | Already built. |
| ལྷག་བཅས: དེ after ད; ཏེ after ན ར ལ ས; སྟེ after ག ང བ མ འ and a vowel | Yes (§4) | Right | New rule CASE-08. It never rewrites an existing དེ, because དེ also means "that". |
| ཞེས after ས (not ཤེས) | Yes (§4 table) | Right | New rule CASE-09. It never touches ཤེས ("know"). |
| ཤིག after ང ན མ འ ར ལ / a vowel for commands | Yes (§4, "classical style") | Wrong | ཞིག there; ཤིག only after ས. CASE-10. |
| Da-drag words take ཏུ / ཅིང / ཏོ. (Da-drag is an old hidden ད after ན ར ལ.) | Partly. spec.txt names ཀུན, གྱུར, རྩལ; our table also lists ཕྱིན, བསྟན, which are not in spec.txt | Mostly wrong for modern text | Only fixed words keep it: ✓ ཀུན་ཏུ, ཤིན་ཏུ. The reviewed benchmark treats ✗ ཕྱིན་ཅིང as wrong (✓ ཕྱིན་ཞིང). Accept old forms, never force them. |
| པ after ག ད ན བ མ ས; བ after ང འ ར ལ and a vowel | Yes (§4) | Partly (right for verb stems only) | Adjectives and people / place words break it: ✓ དཀར་པོ, ཞིང་པ, ལྷ་ས་པ. CASE-14 uses the verb list. |
| ནས for "from" a place or time; ལས for "than" and "except" | Yes (§3) | Right | CASE-19 / CASE-20, with word lists. |
| Negation: མི + present/future, མ + past | Yes (§4) | Right as a start | ཡོད → མེད, ཡིན → མིན, ཡོད་རེད → ཡོད་མ་རེད, འདུག → མི་འདུག; ✓ མ་ཐུབ ("couldn't") is correct. |
| "Never མ + imperative; མ་སོང, མ་ཕྱིན are wrong" | Partly. spec.txt names only མ་སོང | Partly wrong, dangerous | ✓ མ་སོང and ✓ མ་ཕྱིན are the normal "did not go". Only imperative-only forms in a command (✗ མ་བྱོས, མ་ཟོ) become མ + present. VERB-NEG-01. |
| Tense from prefix letters (བ = past, ག ད འ = present) | Not found. File 02 marks it "NOT IN SPEC"; it is the classical theory | Wrong as a rule | Real verbs break it. Tense comes from the verb table. |
| Suffix "genders" (ག ད ས masculine …) | Yes (§5.3) | Wrong | Masculine ག ད བ ས, feminine ང མ འ, neutral ན ར ལ. The code does not need this. |
| Prefix tables for ག, ད, འ, མ | Yes (§5.2) | Right (but ཇ ཛ after ག is wrong, next rows) | — |
| Prefix བ list | Yes (§5.2) | Wrong | With a bare root, བ only goes before ཀ ག ཅ ཏ ད ཙ ཞ ཟ ཤ ས. ཇ ཉ ན ཛ ང only with a superscript (✓ བརྗ, བསྙ). ར ལ are never a root after བ. |
| ཇ ཛ allowed after prefix ག | Yes (§5.2) | Wrong | ག never goes before ཇ or ཛ. |
| "Flip གཀ to དཀ automatically" | Not found in spec.txt (file 04 §1.1 lists it as a team claim) | Wrong | Not unique: གཀ could be དཀ or བཀ. FLAG with suggestions (ORTH-08). |
| A transitive verb always needs the ergative | Yes (§6.1) | Partly (too strong) | Needed with a transitive verb in the past; in the present it is often left out. FLAG only. |
| An intransitive verb: strip the ergative | Yes (§6.1) | Partly (right for people, wrong for causes) | ✓ ནད་ཀྱིས་ཤི ("died of illness") is correct. FLAG for pronoun subjects only (CASE-15). |
| "I" never takes an honorific verb | Yes (§6.4) | Right, but FLAG only | Exceptions: quotes, requests (✓ ཁྱེད་རང་ཕེབས་རོགས་ཞུ), ང as the receiver, courtesy formulas. HON-01. |
| Humble form of ཟ = ཞུ / གསོལ་བ་བཏབ | Yes (§6.3) | Wrong | There is no humble "eat". གསོལ་བ་འདེབས means "pray". |
| ཞབས་སྟེགས = chair; དབུ་ཁྲིད is honorific | Yes (§6.2) | Wrong | ཞབས་སྟེགས is a footstool (chair: བཞུགས་ཁྲི). དབུ་ཁྲིད is a plain word. |
| ཉོ → གཟིགས | Not found (file 03 lists it as team mapping M8) | Unverified | File 03 rates it "VERIFIED (likely)" from Goldstein's dictionary, but section 3 keeps it as reviewer question 12. |
| Run botok (Python) and the sample code | Yes (§1, §7) | Wrong (not usable) | The sample calls functions botok does not have (`StackedTok`, `token.to_suffix`). The licence of botok's dictionary data is unclear. Our syllable rules do not need it. |

Source: `tib-rules-doc/docs/ai-models/TIBETAN-GRAMMAR-RULES.md` section 3; `spec.txt` (team doc text); `research/02-verbs-tense.md` row P9; `research/03-honorifics-order.md` row M8; `research/04-orthography-tools.md` §1.1 and §1.4.

One more finding from file 02 is not in the section-3 table. The team document's root-letter "genders" (§5.1) disagree with Geissler 2025. The team puts ས among the "barren" letters and ཤ among the feminine ones, but Geissler puts ས among the feminine letters. File 02 (row P7) marks this "CONFLICTING / UNVERIFIED" and says not to build a validator on it until the native reviewer decides.

**Main lesson:** the letter tables in the team document are mostly right. Its "always do X" rules would damage correct text (for example, changing ✓ མ་སོང་ to མ་འགྲོ). So many rules became FLAG, not AUTO.

### 3. Our own research files 01–06

| File | What it covers | Rules | Data files next to it |
|---|---|---|---|
| `01-cases-particles.md` | The 8 cases, every particle by final letter, when la-don is needed, the ergative, common confusions. Found the two live bugs fixed in PR #173. | 23 (CASE-01…23) | `01-verb-classes.json` (175 verbs: 81 transitive, 85 intransitive, 9 both) |
| `02-verbs-tense.md` | The 4 verb stems (present, past, future, imperative), auxiliaries (ཡིན ཡོད རེད འདུག སོང བྱུང), time words, connectives, person, negation | 17 (VERB-CONN / NEG / PER / STEM / TIME) | `02-verb-stems.json` (201 verbs) |
| `03-honorifics-order.md` | Honorifics (ཞེ་ས): 3 levels, honorific nouns and verbs, guards; word order; sentence punctuation | 37 (15 HON, 9 ORDER, 13 PUNCT) | `03-honorifics.json` (273 pairs), `03-register-examples.json` (8 sentence sets) |
| `04-orthography-tools.md` | Spelling inside one syllable (prefix, superscript, subscript, suffix), Unicode clean-up, and a review of existing tools and their licences | 18 (ORTH-01…18) | — |
| `05-new-rules.md` (2026-11-11) | Gaps not in the catalogue: 14 false alarms or wrong fixes found by running the live code, plus particles, numbers and dates, more verb rules, spelling, punctuation, sentence-level checks | 120 rows: 6 guard, 27 particle, 25 number, 25 verb, 12 spelling, 15 punctuation, 10 sentence. 2 rows only point to another rule, so PR #186 counts **118 new rules**. | 8 JSON files: guards, particles, numbers, auxiliaries, homophones (141 sets), fixed spellings (136 + 14 + 14), legal stacks, abbreviations (93 of 306 pairs) |
| `06-hindi-sanskrit-design.md` (2026-11-11) | What Hindi and Sanskrit grammar software can teach us: Pāṇini's rule ordering, the "verb frame" (kāraka chart), shallow checker pipelines, Tibetan open data and licences | No new rule IDs. It gives the engine design (stages, rule format, verb frame table). | — |

Source: headings and ID counts of each file (counted with `grep`); `05-new-rules.md` §7.1; the PR #186 description; `TIBETAN-GRAMMAR-RULES.md` §1 and §7.

The research verdicts are marked VERIFIED, WRONG, PARTIAL or UNVERIFIED. **No native speaker has checked any of the files yet.** Section 8 of TIBETAN-GRAMMAR-RULES.md has 17 questions for the reviewer, and file 06 adds 5 more.

**Main sources, by topic** (all found inside the files; "from memory" means the file says the book was not opened):

*Tibetan grammars (traditional and modern)*
- Yangchen Drubpé Dorje, *Magical Wish-fulfilling Tree* (a Sum rtags commentary), tr. Adam Pearcey, Lotsawa House: https://www.lotsawahouse.org/tibetan-masters/yangchen-drubpe-dorje/magical-wish-fulfilling-tree (files 01 and 05)
- Wikipedia, *Modern Lhasa Tibetan grammar*: https://en.wikipedia.org/wiki/Modern_Lhasa_Tibetan_grammar (file 01), and *Modern Standard Tibetan grammar*: https://en.wikipedia.org/wiki/Modern_Standard_Tibetan_grammar (files 02, 05)
- Dharma Library grammar pages: https://dharmalibrary.uk/tibetan-grammar/fourteen-grammar-particles/ (file 05)
- THL grammar reference, question particles: https://nod-subjects.utm.utoronto.ca/features/5283 (file 05)
- MSU *Basic Tibetan* open textbook: https://openbooks.lib.msu.edu/basictibetan/ (the pages returned an error; only search snippets were seen)
- Zhang Liansheng 1986, *The puzzle of da-drag*: https://libmast.utm.my/Record/ntu-10356%2F178878
- DeLancey, *"Optional" "Ergativity"*: https://rune.une.edu.au/web/handle/1959.11/15895 (abstract only); Tournadre 1991 on the ergative (cited, not read)
- Geissler 2025, *Why Tibetan consonants have five genders*: https://cageissler.github.io/files/NAAHoLS_2025_abstract.pdf
- Tillemans & Herforth, *Agents and Actions in Classical Tibetan*: https://austriaca.at/0xc1aa5572%200x003dc44d.pdf
- *Comparative Study of Inflected Forms of Tibetan and English Verbs*: https://www.atlantis-press.com/article/125912050.pdf
- Zeisler, *Development II* (Tübingen 2001); Garfield, *Evidentials*: https://jaygarfield.org/wp-content/uploads/2014/01/garfield_evidentials.pdf
- Wikipedia, *Tibetan numerals*: https://en.wikipedia.org/wiki/Tibetan_numerals, and *Tibetan calendar* (file 05)
- Books: Tournadre & Sangda Dorje, *Manual of Standard Tibetan* (from memory); Goldstein, *The New Tibetan-English Dictionary of Modern Tibetan* (from memory); Tournadre on the ten cases: https://escholarship.org/uc/item/94d0447c (abstract only)

*Verb databases*
- Tibetan Verbs Database (CC0), with Nathan Hill's "verbinator" file: https://github.com/eroux/tibetan-verbs-database. Our 201 verb stems were machine-checked against it: 185 match; the other 16 are not fully confirmed (14 unverified, 2 only partly matched).
- tibetan-nlp *lexicon-of-tibetan-verb-stems*: https://github.com/tibetan-nlp/lexicon-of-tibetan-verb-stems (has no licence file)
- SOAS POS lexicon: https://zenodo.org/records/574876; tibcg3 constraint grammars: https://github.com/tibetan-nlp/tibcg3; Faggionato & Garrett 2019: https://ep.liu.se/ecp/168/003/ecp19168003.pdf

*Honorific lists*
- Kyoto University Linguistic Research 42 (2023): https://repository.kulib.kyoto-u.ac.jp/dspace/bitstream/2433/287601/1/kulr_42_59.pdf
- "Emergence of the honorific register in Tibetic languages": https://benjamins.com/catalog/ltba.23010.bia
- The verb "give" (gnang / phul): https://www.jbe-platform.com/content/books/9789027260154-cal.29.07eri
- Wikibooks *Tibetan/Nouns* (which has typos): https://en.wikibooks.org/wiki/Tibetan/Nouns; THL ཞེ་ས pages: https://subjects.kmaps.virginia.edu/features/264
- Walter & Taube honorific manual (catalogue entry only): https://sources.mandala.library.virginia.edu/node/125333

*Spelling, punctuation and spell-checker data*
- Roux & Hildt 2018, syllable checking algorithm: https://escholarship.org/uc/item/70z8069f
- eroux/tibetan-spellchecker (CC0 syllable lists, already used by our keyboards): https://github.com/eroux/tibetan-spellchecker; hunspell-bo: https://github.com/eroux/hunspell-bo
- lucene-bo: https://github.com/buda-base/lucene-bo; ewts-js: https://github.com/rogerespel/ewts-js; botok: https://github.com/OpenPecha/Botok; botok-data: https://github.com/Esukhia/botok-data
- TiSpell: https://arxiv.org/abs/2505.08037
- DigitalTibetan formatting: https://digitaltibetan.github.io/DigitalTibetan/docs/tibetan_formatting.html; r12a notes: https://r12a.github.io/scripts/tibt/bo.html; Unicode line breaking: https://www.unicode.org/L2/L2005/05073-tibetan-linebreak.html
- BabelStone contractions: https://babelstone.co.uk/Tibetan/Contractions.html

*Hindi / Sanskrit papers (file 06)*
- Bharati & Sangal 1993, Paninian parsing: https://aclanthology.org/P93-1015.pdf
- Gill & Lehal 2008, Punjabi grammar checker (76.79% precision, 87.08% recall on 1,000 sentences): https://aclanthology.org/C08-3002.pdf and https://aclanthology.org/I08-2138.pdf
- Bopche & Dhopavkar 2012, Hindi checker: https://bioinfopublication.org/files/articles/3_1_5_JISC.pdf
- Goyal, Kulkarni, Behera, *Computer Simulation of Aṣṭādhyāyī*: https://sanskrit.uohyd.ac.in/faculty/amba/PUBLICATIONS/papers/AmbaSimulationEdited4.pdf
- Rajpopat thesis: https://www.repository.cam.ac.uk/handle/1810/332654; "Reparsing Pāṇini": https://journals.akademicka.pl/cis/article/view/7558
- Vidyut: https://github.com/ambuda-org/vidyut; Saṃsādhanī (GPL): https://github.com/samsaadhanii/scl; Ambati et al. 2010: http://www.lrec-conf.org/proceedings/lrec2010/pdf/673_Paper.pdf

### 4. Data and licences

Yigly is a paid, closed-source app, so we may only ship data whose licence allows that.

| Group | Resource | Licence | What we use it for |
|---|---|---|---|
| **Can use** | eroux/tibetan-spellchecker syllable lists, hunspell-bo | CC0 | Syllable validator (the keyboards already use it) |
| **Can use** | Tibetan Verbs Database (incl. Hill's verbinator) | CC0 | Verb stems. Its verb frames and volition are not used yet (file 06). |
| **Can use** | tibetan-ewts-converter (ewts-js), buda-base ewts-converter, lucene-bo | Apache-2.0 | Wylie checks, normalisation ideas |
| **Can use, with credit** | ACTib corpus | CC-BY 4.0 | Word frequencies |
| **Can use, with credit** | SOAS POS lexicon; classical-tibetan-corpus | CC BY 4.0 | Closed word classes; a test set for verb frames |
| **Can use** (rules only) | tibcg3 rules | MIT | Ideas to port. The CG-3 engine itself is GPL: not usable. |
| **Not without legal review or a contract** | botok-data (includes Monlam- and Steinert-derived lists), Monlam data, Derge Kangyur e-text, BDRC copyrighted items | unclear / proprietary | — |
| **Unclear** | tibetan-nlp verb-stem lexicon | no licence file | Format guide only; build from the CC0 file |
| **No** (for anything we ship) | modern-tibetan-corpus | some texts CC BY-NC-ND | Reading only |
| **Never** | Sambhota, termatype (GPL-3.0); Byro syllable guardian, basebodyig (AGPL-3.0); christiansteinert dictionary (GPL); Saṃsādhanī (GPL) | GPL / AGPL | — (Byro also sells a paid licence. Without one, it is not usable.) |

Our own data files, all written by us and all waiting for the reviewer:

| File | Contents | Status |
|---|---|---|
| `02-verb-stems.json` | 201 verbs | 185 match the CC0 database; 16 not fully confirmed (14 unverified, 2 partly matched) |
| `01-verb-classes.json` | 175 verbs (81 transitive, 85 intransitive, 9 both) | Textbook knowledge; all need the reviewer |
| `03-honorifics.json` | 273 plain → honorific (→ humble) pairs | 174 verified, 75 likely, 24 unverified. Only verified pairs drive AUTO fixes (PR #186). |
| `03-register-examples.json` | 8 sentences in 6 styles | For the rewrite (tone) prompt |

Source: `TIBETAN-GRAMMAR-RULES.md` §7; `research/04-orthography-tools.md` §3 and §5; `research/06-hindi-sanskrit-design.md` §1.3 and §4.2; the PR #186 description; the data files themselves (counted with Python).

### 5. Timeline of PRs #172–#186

| PR | Date (opened → merged) | Status | What it fixed or added |
|---|---|---|---|
| #172 | 11-09 → 11-10 | Merged | Web: Tibetan in the suggestion cards and the document list now uses the Tibetan font at a readable size. The CSS rule had only applied inside the editor. |
| #173 | 11-09 → 11-10 | Merged | Rules: drop the suffix འ when a particle joins (✓ དགའི ✗ དགའའི; ✓ མཐར ✗ མཐའར), and keep ✓ ཀུན་ཏུ (it had been "corrected" to ཀུན་དུ). |
| #174 | 11-09 → 11-10 | Merged | Docs: TIBETAN-GRAMMAR-RULES.md, with the team-document check, a 95-rule catalogue (23 + 17 + 15 + 9 + 13 + 18), research files 01–04, the data files and 17 reviewer questions. |
| #175 | 11-10 → 11-10 | Merged | CI: fewer GitHub Actions minutes (not Tibetan). |
| #176–#181 | 11-10 → 11-10 | Merged | Dependency updates (node image, claude-code-action, vite, supertest, uuid, web packages). Not Tibetan. |
| #182 | 11-10 → 11-10 | Merged | Desktop: keep the fixes when focus leaves the field (not Tibetan). |
| #183 | 11-10 → 11-10 | Merged | Cache: reuse an AI answer only after the model gives the same answer 3 times (1 day on the server, 3 days in the browser). Rewrites are no longer cached. Fixes reviewer issue 1 ("won't check again"). |
| #184 | 11-10 → 11-10 | Merged | Tests: 571 draft cases (464 with errors, 107 correct) and a rules-only coverage report. With the old rules alone: 1,301 of 2,481 errors fixed (52.4% across both sets together; 55.1% on the 734 reviewed cases), 0 false alarms on the reviewed set, 5 on the draft set. |
| #185 | 11-10 → 11-10 | Merged | Rules: stop changing correct words (✓ ཡི་རང, ཡི་མུག, year / hearsay ལོ, ཡང་ཆེན, ཧ་གོ, སོ་སོ, ལམ) and stop making misspellings worse (ཡི་གི, ཡིནས). |
| #186 | 11-11 → — | **Open** | The full rule engine: 9 rule areas, AUTO + "possible issue" (blue cards), the HON-15 honorific list and prompt fix, a model veto, research files 05 and 06, and the four-way benchmark. Rules alone on the reviewed set: 55% → 81% fixed. AI then rules: 89.7% (reviewed), against 66.1% for AI only. |

Source: `gh pr view 172…186 --repo KharagEdition/yigly-checker` (titles, dates, descriptions); `git log origin/main..HEAD` in the `tib-engine` worktree (commits 1e7c6c1c, 65a6c858, 3e84a64e, b6bb08e9, 5ec369c2, a36eb42b, a5524d69, ac9f1c03); `benchmark/research/tibetan-engine/RULES-COVERAGE.md`; `benchmark/results/tib-4way-2026-11-13/four-way.md`.

Two numbers look different in different places, but both are correct. They count different sets of cases:

- **52% (PR #184 headline) and 55% (PR #186 "before" figure).** 52.4% counts all 1,305 cases (734 reviewed + 571 draft). 55.1% counts only the 734 reviewed cases. Both figures are in PR #184 and RULES-COVERAGE.md.
- **78.4% and 81.4% for rules alone after PR #186.** 78.4% is on all 1,305 cases. 81.4% (shown as "81%") is on the 734 reviewed cases only. Both figures are in PR #186 and in four-way.md.

The newest numbers are in `tib-4way-2026-11-13/four-way.md`.

---

## 2. The rules we have, part 1: spelling, punctuation, particles, numbers and sentence checks

### How the engine runs

1. The AI corrects the text first. Then the **model veto** undoes two of the AI's bad habits:
   - **Pronoun upgrades.** If the AI made a pronoun more polite, the veto puts back the one the writer used: ཁྱོད → ཁྱེད / ཁྱེད་རང, ཁོ → ཁོང, མོ → ཁོང, or a རང added after ཁྱོད.
   - **པ ↔ བ swaps at the end of a noun.** The veto also covers པོ ↔ བོ (✗ གྲྭ་པ → གྲྭ་བ). After a verb the letter rule is real, so the AI's change is kept there.
2. Next the rules run on that text in a fixed **priority order**: spelling, punctuation, particles, numbers, case, verbs, honorifics, word order, sentence. PUNCT-01/02 sit in `legacy.ts` with the particle rule, so they run after the other punctuation rules. When two findings cover the same letters, the earlier rule wins. The engine makes **up to 4 passes**, because one fix can make another rule apply (for example, a tsheg is added, and then the particle after it must agree).
3. **Protected text is never touched.** This means:
   - anything inside quotation marks (« », “ ”, ‘ ’, straight " ", ༼ ༽);
   - any syllable with Sanskrit or mantra marks (ཱ ཾ ཿ ྂ ྃ ྄, retroflex letters ཊ–ཎ ཥ, and so on).

   A finding that overlaps such a syllable is dropped.
4. Every finding is either **auto** or **flag**.
   - An **auto** finding is written into the text and shown as a normal correction. The user still clicks to accept it.
   - A **flag** finding does not change the text. It is sent in the API field `possibleIssues` (rule_id, error_type, original, options, start_index, end_index, explanation). The user sees it as a "possible issue" with one button per option and "Keep as is".
   - A flag that touches one of the corrections is held back until the next check. So is a flag whose words differ between the original and the corrected text.
5. The **kill switch** `TIBETAN_RULES_ENABLED=false` turns off the whole rule layer, the model veto included. Then the user gets the AI's text unchanged.

Source: `backend/src/utils/tibetan/engine.ts`, `rules/context.ts`, `rules/types.ts`, `rules/index.ts`, `model-veto.ts`, `modules/grammar/grammar.service.ts` (lines 204–235), `config/env.ts` line 76, `Web/landing/src/components/editor/ReviewPanel.tsx` (option buttons, "Keep as is").

*(Terms: see the Glossary at the top of this document.)*

**How many rule IDs are in these five areas** (I counted the IDs and actions the code emits)

| Area | File | Rule IDs | Auto only | Flag only | Mixed (auto in safe cases, flag otherwise) |
|---|---|---|---|---|---|
| Spelling | `rules/orthography.ts` | 13 | 6 | 4 | 3 (ORTH-06, ORTH-NEW-01, ORTH-11) |
| Punctuation | `rules/punctuation.ts`, `rules/legacy.ts` | 13 | 7 | 4 | 2 (PUNCT-03, PUNCT-NEW-02). PUNCT-04 is always auto; its unsafe case is reported as PUNCT-NEW-02 |
| Particles | `rules/legacy.ts` → `particles.ts` | 1 (CASE-01, with 11 sub-rules) | 1 | 0 | 0 |
| Numbers, plurals, pronouns, dates | `rules/numbers.ts` | 20 | 4 | 9 | 7 |
| Sentence | `rules/sentence.ts` | 13 | 1 | 9 | 3 |

The six unit-test files for these areas (tibetan-orth, -punct, -rules, -guards, -numbers, -sentence) have **984 tests**, and all pass. I ran them on 2026-11-14 in the `tib-engine` worktree.

**Note on the examples:** The number and sentence examples below are taken from tests that run one rule area alone. In the full engine an earlier rule sometimes gets to the text first. I ran every example through the full engine on 2026-11-14. Five of them come out differently, and three of those are wrong fixes. Each case is marked where it comes up, and the list is at the end of this part.

---

### Spelling inside a syllable (`orthography.ts`, `syllable-structure.ts`)

The **syllable validator** uses the syllable lists from eroux/tibetan-spellchecker (licence CC0). The iOS and Android keyboards use the same lists. A syllable is valid when it is a **root** from the lists plus an **ending** that root class allows. The validator only knows letters, not meaning: it can prove a syllable is wrong, but never that it is a real word.

| ID | What it checks | Example (✗ wrong → ✓ right) | Action | Why this action | Where it comes from |
|---|---|---|---|---|---|
| ORTH-06 (characters) | An invisible character inside a word, a dot from another script typed as a tsheg, or the Devanagari danda typed as a shad | ✗ ཁོ་བོད་པ་ཡིན·པ་རེད། → ✓ ཁོ་བོད་པ་ཡིན་པ་རེད། · ✗ ཁོ་ཡོང་གི་རེད। → ✓ ཁོ་ཡོང་གི་རེད། | auto | These characters never belong between Tibetan letters. A zero-width space after a tsheg is a line-break hint and is kept (✓ ང་​ཚོ་​འགྲོ།). | research 04 ORTH-06 covers the dot typed as a tsheg, and planned a flag there. The invisible characters and the danda are our own additions. |
| ORTH-06 (reversed gigu ྀ) | The reversed vowel sign ྀ in a native word | ✗ ཁོ་ཡྀན་པ་རེད། → option ཡིན | flag | ྀ is correct in Sanskrit (ཀྲྀ) and in old spelling. | research 04 |
| ORTH-01 | Precomposed characters are rewritten in the standard Unicode spelling | ཤཱི → ཤཱི (looks the same on screen) | auto | Nothing visible changes. Afterwards, search and the other rules can compare the text correctly. | research 04 (Unicode chapter 13) |
| ORTH-02 | A vowel typed before the subjoined letter | ✗ སིྤྱ་ཚོགས → ✓ སྤྱི་ཚོགས | auto | Only applied when the reordered syllable is a valid Tibetan syllable. | research 04 |
| ORTH-03 | The same vowel sign typed twice | ✗ ལུུས་པོ → ✓ ལུས་པོ | auto | A double key press has only one correct reading. Two different vowel signs are left to ORTH-08 (flag). | research 04 |
| ORTH-04 | Two or more tshegs in a row | ✗ ཁོ་ཉིན་་ཞིང → ✓ ཁོ་ཉིན་ཞིང | auto | There is only one correct reading. The non-breaking tsheg ༌ is kept when it comes first. | research 04 (Unicode) |
| ORTH-05 | Letters meant only for transliteration (ཪ ྺ ྻ ྼ) used in a native word | ✗ ཪྒྱལ་པོ → ✓ རྒྱལ་པོ | auto | They look the same. Only applied when the result is a valid syllable. | research 04 (Unicode chapter 13) |
| ORTH-NEW-01 | A wrong spelling of a very common word, from a hand-made list: 43 words with 53 sure wrong forms, plus 2 "suspect" forms that are only flagged | ✗ སློབ་གྲ → ✓ སློབ་གྲྭ · ✗ ཐུག་རྗེ་ཆེ → ✓ ཐུགས་རྗེ་ཆེ · ✗ གནམ་ཤིས → ✓ གནམ་གཤིས · flag: ✗ ཡི་གི → ཡི་གེ | auto; flag when the wrong form can be right somewhere else (ཡི་གི, གོན་པ) | A missing wa-zur, prefix or ས still gives a valid syllable, so the validator cannot see the error. Guards: ཡི་གེ་རྒན་པ is not a misspelt དགེ་རྒན, and བཀྲ་ཤིས is not བཀྲ་ཤི + ས. | our own testing (not in the catalogue); `data/common-words.ts` is hand-written |
| ORTH-11 | A missing tsheg: two syllables typed as one | ✗ ཕྱིརྒྱལ → ✓ ཕྱི་རྒྱལ · ✗ ལོགསར → ✓ ལོ་གསར · ✗ ཉིམ → ✓ ཉི་མ · flag: ✗ མེགསོད → མེ་གསོད / མེག་སོད | auto when only one cut gives a known word or common syllables; flag when several cuts are possible | When several cuts are possible, the rule cannot know which word was meant. | research 04 (ORTH-11). Research 04 says "never auto". We made it auto only for the one-reading case, after our own testing. |
| ORTH-16 | An impossible syllable with exactly one possible repair, and that repair is a common word | ✗ བོད་སཀད → ✓ བོད་སྐད · ✗ སཔྱི་ཚོགས → ✓ སྤྱི་ཚོགས | auto | There is one repair and no other reading. | research 04 (there: flag, and auto only with exactly one lexicon-confirmed candidate; this is what the code does) |
| ORTH-08 | An impossible syllable with several possible repairs | ✗ གཀོན → དཀོན / བཀོན / ག་ཀོན · ✗ ཡིནས → ཡིན / ཡི་ནས / ཡིན་ས · ✗ ཀིོ → ཀི / ཀོ | flag | The answer is not unique. The team doc said "flip གཀ to དཀ automatically". That is wrong, because བཀ is also possible. | research 04; team doc (checked, its verdict corrected) |
| ORTH-07 | An impossible syllable with nothing to offer | ✗ ཁོ་ིཀ་རེད། (no options) | flag | The rule can say the syllable is wrong, but it cannot suggest a fix. | team doc (prefix tables, checked); eroux CC0 syllable lists; research 04 |
| ORTH-13 | Tibetan and Western digits mixed in one number, or a digit inside a word | ✗ སྤྱི་ལོ་༢༠2༥ · ✗ ཡ2ན | flag | ✓ ངས་ 2025 ལོར (spaced) is correct. Only 1–2 digits between letters are flagged. | research 04 |
| ORTH-15 | Latin letters touching Tibetan letters (Wylie that was not converted) | ✗ བཀྲa་ཤིས | flag | ✓ ངས་ Google ནས (spaced English) is correct. | research 04 |

Source: `backend/src/utils/tibetan/rules/orthography.ts`, `rules/syllable-structure.ts`, `data/syllable-data.ts` (header: eroux lists, CC0, same tables as the keyboards), `data/common-words.ts` (43 misspelling rows / 53 wrong forms, plus 2 suspect rows, counted by script), `tests/unit/tibetan-orth.test.ts`. The research 04 verdicts are from the rule table in `04-orthography-tools.md`.

**Notes**
- ORTH-12 (Sanskrit and mantras) is a guard, not a rule.
- ORTH-18 is the way the options are ranked. The order is:
  1. cuts that give a known word
  2. repairs that give a common word
  3. cuts into common syllables
  4. other repairs and other cuts

  At most 3 options are shown.
- `data/common-words.ts` has 401 different words and a separate list of 274 single syllables (counted by script). `TIBETAN-RULE-ENGINE.md` says "about 450 everyday words". The same doc also says "450 checked look-alike words", and 450 is the number of correct phrases in the guard tests, so the two numbers were probably mixed up. The file itself is the newer and exact source.

---

### Tsheg, shad and spaces (`punctuation.ts`, and PUNCT-01/02 in `legacy.ts`)

| ID | What it checks | Example | Action | Why this action | Where it comes from |
|---|---|---|---|---|---|
| PUNCT-01 | No tsheg before a shad, except after ང | ✗ ཁོ་ཚོ་ཕྱིན་ཡོད་། → ✓ ཁོ་ཚོ་ཕྱིན་ཡོད། | auto | Fixed by letters alone; no correct text looks like this. It shipped before the engine existed. | standard rule (research 03: DigitalTibetan, Unicode) |
| PUNCT-02 | After a final ང, keep the tsheg before the shad | ✗ ཁོ་ཚོ་སོང། → ✓ ཁོ་ཚོ་སོང་། | auto | Same as PUNCT-01. | standard rule (research 03) |
| PUNCT-NEW-03 | A tsheg at the start of a text, after a space or line break, or after a shad | ✗ ་ཁོ་ཡོང་གི་རེད། → ✓ ཁོ་ཡོང་གི་རེད། | auto | A tsheg always follows a syllable. | our own testing (the draft cases call this extra_tsheg) |
| PUNCT-09 | A space before a shad | ✗ ཁོ་བོད་པ་ཡིན ། → ✓ ཁོ་བོད་པ་ཡིན། | auto | Not after ག / ཀ: the traditional "ག །" is kept. | research 03 |
| PUNCT-10 | A shad at the start of a text or a line | ✗ ། ཁོ་ཡོང་གི་རེད། → ✓ ཁོ་ཡོང་གི་རེད། | auto | The rule switches off for the whole text when it contains verse marks (། །, ༄༅, ༈, ༎, ༑, ༔), because verse lines may start with a shad. | research 03 |
| PUNCT-04 | A sentence-ending auxiliary, then a space, then a new sentence | ✗ ཁོ་ཡོང་གི་རེད ང་འགྲོ་གི་ཡིན། → ✓ ཁོ་ཡོང་གི་རེད། ང་འགྲོ་གི་ཡིན། | auto. Only after ཡིན མིན རེད ཡོད མེད སོང བྱུང དགོས, and only when the next word does not continue the same sentence (པ, ན, ཀྱང …). Otherwise PUNCT-NEW-02 flags it | ✓ ཁོ་ལ་དེབ་ཡོད པ་རེད continues the same sentence, so it is flagged instead. | research 03 (there: flag); narrowed to auto by our own testing |
| PUNCT-NEW-02 | A space inside a sentence | ✗ ཁྱེད རང → ✓ ཁྱེད་རང (auto) · ✗ ངས་ཞོགས་ཇ བཟོས → options ་ / །␣ (flag) | auto when the two syllables make a common word; otherwise flag | Elsewhere the writer may have meant a tsheg or a shad. | our own testing |
| PUNCT-NEW-01 | The last sentence of a line has no shad | ✗ ངས་ཁ་ལག་ཟས་པ་ཡིན → ✓ ངས་ཁ་ལག་ཟས་པ་ཡིན། | auto | Only after an auxiliary, a negated verb or a question particle, on a line of 3 or more syllables, and not after ག / ཀ. Titles, names and list entries (✓ སློབ་གྲྭ, ✓ ཁོ་ཡོང་ན) stay as they are. | reviewed data (its explanations say "The sentence must end with a shad") |
| PUNCT-03 | No shad after a final ག / ཀ (the traditional rule) | ✗ ལྗོན་ཤིང་ཆེན་པོ་ཞིག་འདུག། → ✓ …ཞིག་འདུག · flag: ✗ འདི་ནི་ངའི་སློབ་ཕྲུག། → option ག | auto after a verb or auxiliary ending in ག; flag after a noun | After a noun, the shad may be a clause or list shad (✓ ཀ། ཁ། ག།). | standard rule (research 03), plus reviewed data: 0 of 137 sentence ends in ག have a shad, and the answer keys remove it 31 times |
| PUNCT-12 | A shad before a particle | ✗ ཁོས་ཁ་ལག་ཟ། གི་ཡོད། → option ་ | flag | After a finished sentence, a word can look like a particle: ✓ …སོང་། ནས་དང་གྲོ ("barley and wheat"). | research 03 |
| PUNCT-NEW-05 | A shad right after a genitive | ✗ ང་ཚོའི། སློབ་གྲྭ… → option ་ | flag | A verse line may end in a genitive (✓ དཀོན་མཆོག་གསུམ་གྱི། །), so the rule only looks at a single shad with text after it. (If such a line is the whole text, NEW-SENT-02 still flags it as unfinished.) | our own testing |
| PUNCT-NEW-04 | A double shad inside a sentence | ✗ ཨ་མས།། ཡི་གེ་བྲིས་སོང་། → ་ / །␣ | flag | ། ། and ༎ at the end of a verse or paragraph are correct. | our own testing |
| PUNCT-11 | Western ? ! . , ; in a Tibetan sentence | ✗ ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ? → option ། | flag | URLs, 1.5 and ༡.༥, and mixed English are correct. The colon is not checked because forms use "མིང་:". | research 03 |

Source: `backend/src/utils/tibetan/rules/punctuation.ts`, `rules/legacy.ts`, `tests/unit/tibetan-punct.test.ts`, `tests/unit/tibetan-rules.test.ts`. The PUNCT-03 numbers (0 of 137, 31 removals) are from the code comment in `punctuation.ts` and from `TIBETAN-RULE-ENGINE.md` §4.

**Open question for the reviewer:** PUNCT-03 is still on the native-reviewer list (question 15 in `TIBETAN-GRAMMAR-RULES.md`: "at every sentence end, or only at line end?"). The plans did not agree:
- The catalogue (`TIBETAN-GRAMMAR-RULES.md` §5.4) planned it as a flag behind a style setting.
- Research 03 proposed auto only in a "traditional" style setting.

The code made it auto after verbs, with no style setting, because the reviewed data is so clear.

---

### Particles by the letter before them (CASE-01: `legacy.ts` → `particles.ts`)

In the code, all particle rules have one ID, **CASE-01**. The table shows each sub-rule, with the catalogue ID in brackets. All of them are **auto**, but only when the finding is not marked "risky".

| Sub-rule | What it checks | Example | Why auto is safe | Where it comes from |
|---|---|---|---|---|
| Genitive (CASE-01) | གི after ག ང · ཀྱི after ད བ ས · གྱི after ན མ ར ལ · joined འི after an open syllable | ✗ དཔེ་མཛོད་གི → ✓ དཔེ་མཛོད་ཀྱི · ✗ ཁོ་ཀྱི → ✓ ཁོའི | The form follows the letter. Look-alike words are guarded (see the guard list). | standard grammar (Sum cu pa); team doc ("Right"); reviewed data uses the same rules |
| Ergative (CASE-02) | གིས / ཀྱིས / གྱིས by the same letters; joined ས after an open syllable | ✗ ང་ཚོ་ཀྱིས་ལས་ཀ་བྱས། → ✓ ང་ཚོས་ལས་ཀ་བྱས། | Same reason. | standard grammar; team doc ("Right"). The team doc's "འིས after a vowel" is wrong. |
| La-don (CASE-03) | ཏུ after ག བ · དུ after ད ང ན མ ར ལ · སུ after ས · joined ར after an open syllable | ✗ རྒྱལ་ཏུ → ✓ རྒྱལ་དུ · ✗ ལྷ་ས་དུ → ✓ ལྷ་སར | A wrong སུ is risky (སུ "who"), so it is not fixed here. | standard grammar; team doc ("Right") |
| Concessive (CASE-06) | ཀྱང after ག ད བ ས · ཡང after ང ན མ ར ལ and open syllables (འང is also accepted there) | ✗ ཡོད་ཡང → ✓ ཡོད་ཀྱང | ཡང that starts a word is guarded. | standard grammar (Sum cu pa) |
| Connective (CASE-07) | ཅིང after ག ད བ · ཞིང after ང ན མ ར ལ / open syllables · ཤིང after ས | ✗ ཆུང་ཅིང → ✓ ཆུང་ཞིང | Only a wrong ཅིང is fixed here. A wrong ཞིང / ཤིང is risky (ཞིང "field", ཤིང "wood") and is left to the case rules. | standard grammar |
| Sentence-final particle (CASE-11) | གོ ངོ དོ ནོ བོ མོ འོ རོ ལོ སོ by the letter before it | ✗ ཁོས་བྲིས་དོ། → ✓ ཁོས་བྲིས་སོ། | Only after a verb, auxiliary or adjective stem (NEW-GUARD-01). མོ / བོ are risky (བུ་མོ "girl"). | standard grammar |
| Question particle (CASE-12) | གམ ངམ དམ ནམ … སམ, འམ after an open syllable | ✗ ཁྱེད་ཡིན་དམ། → ✓ ཁྱེད་ཡིན་ནམ། | Same reason. A final ལམ ("road") is never read as a particle. | standard grammar |
| Suffix འ drops (CASE-04) | When a particle joins, the suffix འ goes away | ✗ ཁོ་དགའ་གི་ཁང་པ་རེད། → ✓ ཁོ་དགའི་ཁང་པ་རེད། · ✗ མཐའ་དུ → ✓ མཐར | One correct form. | team doc ("Right"). Our code had this wrong (it wrote དགའའི); fixed in PR #173. |
| Da-drag words (CASE-13) | ཀུན keeps ཏུ; every other word follows the normal rule | ✓ ཀུན་ཏུ stays · ✗ ཕྱིན་ཏུ → ✓ ཕྱིན་དུ | Reviewed data treats ཕྱིན་ཅིང as wrong, so the list is only ཀུན. ཤིན་ཏུ is a separate guard. | PR #173; team doc ("Mostly wrong for modern text") |
| Lost ས (NEW-PART-20) | The particle is right for a final ས, so the word lost its ས | ✗ མི་རྣམ་ཀྱི → ✓ མི་རྣམས་ཀྱི · ✗ ཤར་ཕྱོག་སུ → ✓ ཤར་ཕྱོགས་སུ · ✗ དེ་ལེག་སོ → ✓ དེ་ལེགས་སོ | Only for 25 words whose ས-less form never stands before a particle. Pairs where both forms exist (ལུག / ལུགས, རིག / རིགས …) are left out on purpose. | research 05 (found by running the live code, case 13) |
| Verb + ergative-shaped connector (NEW-VERB-12) | An ergative form between a verb and its auxiliary is the connector གི | ✗ ཁོ་འགྲོ་གིས་ཡོད། → ✓ ཁོ་འགྲོ་གི་ཡོད། | Only after a main verb. ✓ བླ་མས་རེད "it was the lama" is a real ergative and is not touched. | research 05 (found by running the live code, case 14) |

Source: `backend/src/utils/tibetan/particles.ts`, `rules/particle-lexicon.ts` (25 words in LOST_SA_WORDS), `rules/legacy.ts`, `tests/unit/tibetan-rules.test.ts`, `tests/unit/tibetan-guards.test.ts`. Team-doc verdicts are from `TIBETAN-GRAMMAR-RULES.md` §3, and catalogue IDs are from §5.1.

**What "risky" means:** CASE-01 never applies a risky finding, because the wrong-looking form is also a common word. Risky findings are:
- a la-don སུ
- a ཞིང / ཤིང connective
- a final particle that is མོ, བོ, བམ or མམ (or would become one)

The case rules in part 2 decide them from context.

**Known conflict:** CASE-01 runs before the number and sentence rules. After a joined འི, or after a second གི, it reads the next གི as a genitive after an open syllable and joins it. The result is a wrong fix, shown under NEW-NUM-08 and NEW-SENT-01 below.

---

### Numbers, plurals, pronouns and dates (`numbers.ts`)

| ID | What it checks | Example | Action | Why this action | Where it comes from |
|---|---|---|---|---|---|
| NEW-NUM-10 | The ten word: ཅུ after a number word ending in a consonant, བཅུ after one ending in a vowel, ཤུ only in ཉི་ཤུ | ✗ ལོ་ན་གསུམ་བཅུ་སོ་གཉིས → ✓ སུམ་ཅུ་སོ་གཉིས · ✗ གཉིས་བཅུ་རྩ་གཅིག → ✓ ཉི་ཤུ་རྩ་གཅིག · flag: སློབ་ཕྲུག་སུམ་བཅུ་ཡོད → སུམ་ཅུ | auto inside a longer number; flag when it stands alone | Alone, གསུམ་བཅུ can mean "three tens" in a times table. | research 05 (Wikipedia: Tibetan numerals); checked against the reviewed texts |
| NEW-NUM-15 | བརྒྱ "hundred" vs བརྒྱད "eight" | ✗ བརྒྱ་ཅུ → ✓ བརྒྱད་ཅུ · ✗ ཉིས་བརྒྱད → ✓ ཉིས་བརྒྱ · ✗ མི་བརྒྱད་ཐམ་པ → ✓ མི་བརྒྱ་ཐམ་པ | auto | Guards: ✓ ཉིན་བདུན་བརྒྱད ("7 or 8 days"), ✓ ལོ་བཅོ་བརྒྱད་ཐམ་པ. | research 05 (Wikipedia; general knowledge) |
| NEW-NUM-14 | 15 and 18 are བཅོ་ལྔ and བཅོ་བརྒྱད | ✗ སློབ་ཕྲུག་བཅུ་ལྔ → ✓ བཅོ་ལྔ · ✗ ལོ་བཅོ་བརྒྱ → ✓ བཅོ་བརྒྱད | auto | Guard: ✓ མི་བཞི་བཅུ་ལྔ་བཅུ་ཙམ ("forty or fifty"). | research 05 (Wikipedia) |
| NEW-NUM-16 | A round number takes ཐམ་པ | ✗ ལོ་བཅུ་ཐམས་པ → ✓ ཐམ་པ · ✗ བརྒྱ་ཐམ་བ → ✓ ཐམ་པ | auto | ཐམས་པ is not a word. ✓ ཐམས་ཅད is untouched. | research 05 (general knowledge) |
| NEW-NUM-11 | Each decade has its own linking syllable (རྩ སོ ཞེ ང རེ དོན གྱ གོ) | ✗ ལོ་སུམ་ཅུ་ཞེ་གཅིག → སུམ་ཅུ་སོ / བཞི་བཅུ་ཞེ | flag | The writer may have meant 31 or 41, so both are offered. Research 05 suggested auto; the code is stricter. | research 05 (Wikipedia) |
| NEW-NUM-12 | A unit after a ten word with no linking syllable | ✗ མི་ཉི་ཤུ་གཅིག → ཉི་ཤུ་རྩ་གཅིག / ཉེར་གཅིག | flag | It could be a list ("twenty, one"). | research 05 (Wikipedia) |
| NEW-NUM-17 | An ordinal is number + པ (never བ); "first" is དང་པོ | ✗ ལེའུ་བཞི་བ → ✓ བཞི་པ · ✗ ཉིན་དང་བོ → ✓ དང་པོ · flag: ཟླ་བ་གསུམ་གྱི་ཚེས་ལྔ → གསུམ་པའི | auto; flag when a month is written as number + genitive before ཚེས | Guards: ✓ ལུག་གསུམ་བ་གཉིས (cows), ✓ བཅུ་གཉིས་བར་དུ, ✓ ལྔ་བས་མང. | research 05 (Wikipedia, ordinals) |
| NEW-NUM-18 | གཅིག་པ means "the same"; after a heading word "first" is དང་པོ | ✗ ལེའུ་གཅིག་པ → དང་པོ | flag | ✓ སློབ་ཚན་གཅིག་པ་རེད means "it is the same lesson". | research 05 |
| NEW-NUM-01 | Two plural markers together | ✗ མི་ཚོ་རྣམས → ཚོ / རྣམས | flag | ✓ ཁྱེད་རྣམ་པ་ཚོ and ✓ དོན་དག་ཚོ are correct. | research 05 (general knowledge) |
| NEW-NUM-02 | A plural marker after a number or a quantity word | ✗ མི་གསུམ་ཚོ → གསུམ · ✗ དེབ་མང་པོ་ཚོ → མང་པོ | flag | ✓ ང་ཚོ་གསུམ (plural before the number) is correct. | research 05 |
| NEW-NUM-03 | The plural is རྣམས, with ས | ✗ མི་རྣམ་ཀྱིས → ✓ མི་རྣམས་ཀྱིས · flag: མི་རྣམ་ལ → རྣམས | auto before ཀྱི / ཀྱིས / ཀྱང; flag before ལ / ནས / ནི | ཀྱི / ཀྱིས / ཀྱང prove the ས. ✓ རྣམ་པར་དག་པ is a different word. (In the full engine the auto case is already made by CASE-01's lost-ས fix; the result is the same.) | research 05 (live run, case 13) |
| NEW-NUM-05 | ཁག "the various" has no ས | ✗ ལས་ཁུངས་ཁགས → ཁག | flag | Not yet checked by the reviewer. | research 05 (general knowledge) |
| NEW-NUM-07 | Misspelt pronouns | ✗ ཁྱེ་རང → ✓ ཁྱེད་རང · ✗ ང་ཙོ → ✓ ང་ཚོ · flag: ཁྱད་རང → ཁྱེད; ང་རངས → རང / རང་གིས | auto for forms that are not words (ཁྱེ, ཁེད, ཙོ); flag for ཁྱད ("difference") and རངས | Only non-words are changed automatically. | research 05 (general knowledge) |
| NEW-NUM-06 | ཚོ written as མཚོ "lake", འཚོ "live" or ཚོང "trade" after a pronoun | ✗ ང་མཚོ་ཚང་མ → ཚོ · ✗ ཁོ་འཚོས → ཚོས | flag | ✓ ཁོ་མཚོ་སྔོན་ལ་ཕྱིན and ✓ ང་ཚོང་རྒྱག are correct. | research 05 |
| NEW-NUM-08 | A second genitive or ergative after a joined one | ✗ ངའི་གི་དེབ → ✓ ངའི་དེབ · ✗ ངས་ཀྱིས → ✓ ངས · flag: ཁང་པའི་གི → པའི | auto on pronouns and demonstratives; flag on other words | On other words a syllable may be missing. ✓ ངས་ཀྱང ("I also") is correct. **In the full engine only ངས་ཀྱིས works as shown.** CASE-01 runs first and writes ✗ ངའིའི་དེབ and ✗ ཁང་པའིའི, which ORTH-11 then flags. | research 05 |
| NEW-NUM-21 | The day of the month is ཚེས, not ཚེ "life" | ✗ ཟླ་བ་གསུམ་པའི་ཚེ་བཅོ་ལྔ → ✓ ཚེས་བཅོ་ལྔ · ✗ ཚེས་བ་ལྔ → ✓ ཚེས་པ་ལྔ | auto | Only when a month word is in the 6 syllables before it and a month phrase stands right before it. ✓ ཚེ་གཅིག, ✓ སྐུ་ཚེ་བརྒྱད་ཅུ and ✓ ཟླ་བ་ཤར་བའི་ཚེ་གཉིས are untouched. | research 05 (general knowledge; it proposed a 4-syllable window) |
| NEW-NUM-25 | Fixed spellings of ཟླ་བ and of day and time words | ✗ ཟླ་པ་གསུམ་པ → ✓ ཟླ་བ · ✗ སངས་ཉིན → ✓ སང་ཉིན · ✗ དགོངས་མོར → ✓ དགོང་མོར · flag: ཁ་སངས → ཁ་སང | auto for ཟླ་པ when the month is counted or pointed at, and for sure pairs; flag otherwise | ཁ་སངས and ཁས་སང can be other words. (Research 05 marked ཁ་སངས as auto and དགོངས་མོ as flag; the code does the reverse. The code is newer.) | research 05 |
| NEW-NUM-22 | Weekday names after གཟའ | ✗ གཟའ་ཕུར་པ → ✓ གཟའ་ཕུར་བུ · ✗ ཟའ་ཉི་མ → ✓ གཟའ་ཉི་མ · flag: བཟའ་སྤེན་པ → གཟའ | auto, flag for བཟའ | བཟའ is "spouse / will eat" (✓ བཟའ་ཟླ). **In the full engine ཟའ་ཉི་མ is caught first by ORTH-11, which only flags it (option ཟ་འ).** | research 05 (Wikipedia: Tibetan calendar) |
| NEW-NUM-23 | ཆུ་ཚོད "hour" | ✗ ཆུ་ཚད་གསུམ་པར → ཚོད | flag | ✓ ཆུ་ཚད་མཐོ་པོ ("water level") is correct. (Research 05 planned auto for ཆུ་ཚོལ / ཆུ་ཚོན; the code flags these too.) | research 05 |
| NEW-NUM-27 | ལྷག "more than" and ཙམ "about" after a number | ✗ ལོ་བཅུ་ལྷགས → ལྷག · ✗ མི་བཅུ་ཙམས → ཙམ | flag | ✓ མི་གསུམ་ལྷགས་སོང ("three people arrived") is correct. | our own addition (not in research 05) |

Source: `backend/src/utils/tibetan/rules/numbers.ts`, `data/number-words.ts`, `tests/unit/tibetan-numbers.test.ts`. Research actions are from `docs/ai-models/tibetan-rules/research/05-new-rules.md` §2.

The number tables were checked against the reviewed texts (header of `number-words.ts`) but **not yet by a native reviewer**.

---

### Sentence checks (`sentence.ts`)

| ID | What it checks | Example | Action | Why this action | Where it comes from |
|---|---|---|---|---|---|
| NEW-SENT-01 | A particle written twice | ✗ ཁོང་གི་གི་དེབ → ✓ ཁོང་གི་དེབ · ✗ སློབ་གྲྭའིའི → ✓ སློབ་གྲྭའི · flag: ང་དང་དང་ཁོ → དང | auto for གི ཀྱི གྱི གིས ཀྱིས གྱིས ཀྱང ཏུ ནི ཏེ སྟེ ཅིང and འིའི; flag for ཞིང ཤིང ཚོ རྣམས དང | Those five are also words. ✓ ས་ཞིང་ཞིང་པ, ✓ ཚོ་ཚོ་ཆུང, ✓ ཡང་ཡང, ✓ ལ་ལ, ✓ སུ་སུ and ✓ ན་ན are correct. **In the full engine the first two examples come out differently.** CASE-01 writes ✗ ཁོང་གིའི་དེབ (a wrong fix), and སློབ་གྲྭའིའི is only flagged by ORTH-11. | research 05 (general knowledge; live run) |
| NEW-PART-11 | ག་རེ "what" has no ད | ✗ འདི་ག་རེད་རེད → ✓ ག་རེ་རེད · flag: ཁྱེད་རང་ག་རེད་བྱེད → རེ | auto before རེད; flag before another verb | ✓ ག་རེད། alone is a short "what is it?". | research 05 (Tournadre & Dorje, MSU textbook) |
| NEW-PART-19 | པས / པར / པའི after an auxiliary | ✗ ཁོ་ནད་པ་ཡིན་བས → ✓ ཡིན་པས · ✗ ཇ་མེད་བར → ✓ མེད་པར | auto | ཡིན ཡོད མེད མིན རེད འདུག all end in a letter that takes པ. ✓ ཁོ་སོང་བས is correct. | research 05 (Sum cu pa summary, Dharma Library) |
| NEW-PART-18 | "If" is གལ་ཏེ | ✗ གལ་སྟེ → ✓ གལ་ཏེ · flag: གལ་དེ → ཏེ (at the start of a clause) | auto for གལ་སྟེ; flag for གལ་དེ | གལ་སྟེ is not a word. Guard: ✓ གལ་ཆེན་པོ. (In the full engine CASE-08 makes the same fix first.) | research 05 (Sum cu pa summary: ཏེ after ལ); team doc's ལྷག་བཅས table ("Right") |
| NEW-PART-17 | A clause starting with གལ་ཏེ / གལ་སྲིད needs ན (or ཚེ) | ✗ གལ་སྲིད་ཆར་པ་བབས། ང་མི་འགྲོ། | flag (no option) | The rule cannot know where the ན belongs. | research 05 (Dharma Library) |
| NEW-SENT-07 | The same two syllables typed twice | ✗ དེབ་འདི་དེབ་འདི་ཡག་པོ་རེད → remove | flag | Repetition is often on purpose: ✓ ག་ལེ་ག་ལེ, ✓ ཡག་པོ་ཡག་པོ, ✓ བྱས་ནས་བྱས་ནས. | research 05 (general knowledge) |
| NEW-SENT-08 | The text starts with a particle | ✗ གི་དེབ་འདི་ཡག་པོ་རེད། | flag | The selection may have cut off the word before it. | research 05 |
| NEW-SENT-02 | The text ends in a genitive or ནི | ✗ ང་ཚོ་ཚང་མ་ཁོང་གི། · ✗ བོད་ཀྱི་ལོ་རྒྱུས་ནི། | flag | ✓ ངའི། (a short chat answer) and ✓ ཁོ་སང་ཉིན་ཡོང་གི། (verb + གི) are correct. | research 05 |
| NEW-SENT-04 | སུ་ཡང, གང་ཡང, ཅི་ཡང … ("(not) any") need a negative verb | ✗ ཁང་པའི་ནང་སུ་ཡང་འདུག | flag | ✓ སུ་ཡང་རུང, ✓ ཅི་ཡང་བྱས་ཀྱང and ✓ ཕྱོགས་སུ་ཡང are correct. | research 05 |
| NEW-SENT-05 | The person something is given or told to needs ལ | ✗ ངས་ཁོ་དེབ་སྤྲད → ཁོ་ལ / ཁོར | flag | ✓ ངས་ཁོ་བཏང ("I sent him") is correct. | research 05 (research 01 §3) |
| NEW-VERB-05 | A question word together with a yes / no ending (པས / གས / ངས) | ✗ ཁྱེད་རང་ག་པར་འགྲོ་གི་ཡིན་པས → drop པས | flag | An embedded question is correct (✓ ཁོང་ག་པར་ཡོད་པ་ཤེས་ཀྱི་ཡོད་པས). | research 05 (MSU, Tournadre & Dorje) |
| NEW-VERB-20 | Having something takes ཡོད / འདུག, not ཡིན / རེད | ✗ ང་ལ་དེབ་ཡིན → ཡོད / འདུག | flag | ✓ དེབ་འདི་ང་ལ་ཡིན ("this book is for me") is correct. | research 05 (Wikipedia: Modern Standard Tibetan grammar) |
| NEW-VERB-21 | Saying who someone is takes ཡིན / རེད, not ཡོད | ✗ ང་སློབ་ཕྲུག་ཡོད → ཡིན / རེད | flag | ✓ ང་ལ་སློབ་ཕྲུག་ཡོད ("I have students") is correct. | research 05 |

Source: `backend/src/utils/tibetan/rules/sentence.ts`, `tests/unit/tibetan-sentence.test.ts`. Research sources are from `05-new-rules.md` §1 (NEW-PART), §3 (NEW-VERB) and §6 (NEW-SENT).

---

### Guards: correct words the rules must never change

A guard keeps a rule from "fixing" correct Tibetan that only looks like an error. The particle guards have tests in both directions, in `tibetan-guards.test.ts`. These tests check the particle rule (CASE-01) only.

- **Correct text stays the same.** There are 450 correct phrases:
  - 66 nouns that look like final particles
  - 40 གི words
  - 40 ཡང words
  - 19 imperatives and real ergatives
  - 17 ས words
  - 87 common words, names, numbers and loanwords
  - 181 everyday sentences
- **The real error next to the guard is still fixed.** There are 72 wrong → right pairs.
- The particle word lists say: "Nothing here is taken from a benchmark sentence."

The spelling, punctuation, number and sentence guards have their own "correct text stays the same" tests in their own test files.

| Guard group | Look-alike words that stay as they are | Why |
|---|---|---|
| Nouns that end like a final particle (NEW-GUARD-01, 87 word pairs) | ཀྲུང་གོ, འཁོར་ལོ, ཁ་ལོ, ཡི་དམ, ཐུགས་དམ, བུ་རམ, མི་རོ, ཁྱི་སོ, ཞལ་ངོ, ཧ་གོ, སོ་སོ, ལོ་ངོ | A final particle only follows a verb, auxiliary or adjective. After a noun, the last syllable belongs to the word. |
| ལོ "year" and hearsay ལོ | རྟ་ལོ, ད་ལོ, ཕྱི་ལོ, དགུང་ལོ, ཡིན་ལོ ("they say it is") | ལོ here is a word or reported speech, not a wrong particle. |
| ལམ at the end | ལྷ་སར་འགྲོ་སའི་ལམ། | "Road" is much more common than a wrong question particle. |
| གི as part of a word (NEW-GUARD-02) | ཡ་གི, མ་གི, ཕ་གི, ག་གི, གི་གུ, གྱི་ལིང, ཀྱི་ཧུད, ཡི་རང, ཡི་མུག, ཡི་དྭགས | These are words, not a genitive. A longer word still gets fixed (✗ ཨ་མ་གི → ✓ ཨ་མའི). (A text that starts with གི་གུ, གྱི་ལིང or ཀྱི་ཧུད still gets the NEW-SENT-08 "starts with a particle" flag.) |
| The imperfective གི | འགྲོ་གི་ཡོད, ཡོང་གི་མ་རེད, འགྲོ་གི་ཨེ་ཡོད, spoken ང་འགྲོ་གི། | After a verb, གི marks the ongoing action. It is not a genitive. |
| ཡང at the start of a word (NEW-GUARD-03) | ཡང་སྐྱར, ཡང་རྩེ, ཡང་མེས, ཡང་ཚ, names ཡང་ཆེན / ཡང་འཛོམས / ཡང་སྒྲོན; ཡང་སྲིད only after a non-verb | Here ཡང is not "also", so it does not change with the letter before it. ✗ ཡོད་ཡང་སྲིད is still fixed. |
| The imperative གྱིས (NEW-GUARD-04) | བྱ་བ་གྱིས་ཤིག, བྱེད་པ་གྱིས།, ལས་ཀ་གྱིས་དང་། | It means "do!", not an ergative. |
| Real ergative before ཡིན / རེད | བླ་མས་རེད, ཁོང་གིས་ཡིན, རྒན་ལགས་ཀྱིས་རེད | "It was the lama." A pronoun or noun is never read as a verb. |
| La-don look-alikes | ཤིན་ཏུ, སུ "who" (སུ་ཡིན, སུ་ཞིག), དུ་བ "smoke", དུ་མ "many", རུ "horn / division" (གཡག་རུ, རུ་ཁག) | These are words, not la-dons. |
| Other fixed words | འོན་ཀྱང, ཞིང་ཁ, ཞིང་པ, ཤིང་ཏོག, ལྗོན་ཤིང, ཆག་ཡང, ཡང་པོ | Fixed words or nouns. |
| Da-drag | ཀུན་ཏུ (and ཀུན་དུ is accepted too) | An old spelling kept in fixed words. |
| Words left out of the "lost ས" rule | ལུག / ལུགས, རིག / རིགས, ཐབ / ཐབས, ལག / ལགས, གསུང / གསུངས … | Both spellings stand before particles, so the fix would not be certain. |
| Spelling guards | Sanskrit and mantras (ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ, བཛྲ), foreign letter stacks (ཧྥ་རན་སི), Chinese names (ཏུའུ), wa-zur and complete syllables (གྲྭ, ཁྱེའུ, ལ་དྭགས), real words (ཚབ, ཁབ, དགོང་དག), quotes | The syllable rules do not apply to these, or the word is real. |
| Punctuation guards (PUNCT-05/06/07/08/13) | Clause shad (…བབས་ན། ང་མི་འགྲོ།), ། ། and ༎, ༑, ༄༅, ༈, ༔, list labels ཀ། ཁ། ག།, spaced numbers (༡༩༨༥ ལོར), 1.5, URLs | These are correct traditional or modern layout. |
| Number and date guards | བཅུ་གཉིས་བཅུ་གསུམ ("12 or 13"), ཉིན་བདུན་བརྒྱད, ཐམས་ཅད, ཚེ་གཅིག, བཟའ་ཟླ, ཆུ་ཚད་མཐོ་པོ, ཁྱེད་རྣམ་པ་ཚོ | "Or" numbers and real words. |
| Sentence guards | ཡང་ཡང, ལ་ལ, སུ་སུ, ན་ན, ག་ལེ་ག་ལེ, ལགས་སོ་ལགས་སོ, སུ་ཡང་རུང, ག་རེད། alone | Repetition on purpose, and real words. |

Source: `backend/src/utils/tibetan/rules/particle-lexicon.ts` (87 pairs in FINAL_LOOKALIKE_WORDS, counted by script), `particles.ts` (`isLexicalException`), `tests/unit/tibetan-guards.test.ts` (phrase counts by script), `tests/unit/tibetan-orth.test.ts`, `-punct.test.ts`, `-numbers.test.ts`, `-sentence.test.ts`. The origin of the guards (NEW-GUARD-01…04, "verified by running the live code") is in `05-new-rules.md` §0 and `05-guards.json`.

---

### Examples that came out differently in the full engine (found 2026-11-14, now fixed)

The per-area tests passed, but production runs all areas together, and there the earlier rule used to win. This report found five such cases. All are fixed in PR #186 and covered by tests that run the full engine (`tests/unit/tibetan-guards.test.ts`):

| Input | Before the fix | Now | What changed |
|---|---|---|---|
| ངའི་གི་དེབ་རེད། | ✗ ངའིའི་དེབ་རེད། | ✓ ངའི་དེབ་རེད། (NEW-NUM-08) | CASE-01 no longer adds a particle to a syllable that already ends in a joined genitive (འི) |
| ཁང་པའི་གི་སྒོ། | ✗ ཁང་པའིའི་སྒོ། | possible issue → པའི (NEW-NUM-08) | same guard |
| ཁོང་གི་གི་དེབ་རེད། | ✗ ཁོང་གིའི་དེབ་རེད། | ✓ ཁོང་གི་དེབ་རེད། (NEW-SENT-01) | CASE-01 no longer treats a separate genitive / ergative as a word that takes another one |
| སློབ་གྲྭའིའི་དགེ་རྒན། | not fixed; a spelling flag with wrong options | ✓ སློབ་གྲྭའི་དགེ་རྒན། (NEW-SENT-01) | a sure fix now beats an earlier rule's possible issue on the same words |
| ཟའ་ཉི་མ་ཡིན། | not fixed; a spelling flag | ✓ གཟའ་ཉི་མ་ཡིན། (NEW-NUM-22) | same |

Effect on the benchmarks: none on the reviewed set (rules alone still 81.4% fixed, 0 correct texts changed); on the draft set one error moved from "flagged" to "missed" (fixed or flagged 95.0% → 94.7%), because a sure fix now replaced a flag whose option had matched the answer key.

---

## 3. The rules we have, part 2: case, verbs, honorifics, word order, and the model check

This section covers the rules that look at a whole clause, not just one letter. They decide who does the action, what the tense is, who is respected, and where words go. It also covers the "model check" (`model-veto.ts`), which undoes some AI edits that we know are wrong.

All of this code is on the rule-engine branch, in `backend/src/utils/tibetan/`.

*(Terms: see the Glossary at the top of this document.)*

**Where each rule comes from (last column of the tables):**
- **Grammar**: standard Tibetan grammar, as written up in our research files 01 (cases and particles), 02 (verbs and tense) and 03 (honorifics and word order).
- **Team doc**: the team's research document. Our verdict on each of its claims is in `TIBETAN-GRAMMAR-RULES.md` §3.
- **Reviewer test**: the six errors in "Yigly Errors.docx".
- **Reviewed data**: the 734 reviewed benchmark cases (`benchmark/data/grammar/bo.jsonl`).
- **Our testing**: a guard or limit we added after a rule fired on correct text in tests or in the benchmark.

### Case and particle rules (`rules/case.ts`, word lists in `rules/case-lexicon.ts`)

The code has 14 detectors. Some report under more than one ID: CASE-11 also reports CASE-12, CASE-15 also reports CASE-16 and CASE-21, and CASE-19 also reports CASE-20. That gives 18 IDs.

| ID | What it checks | Example (from the tests) | Action | Why this action | Comes from |
|---|---|---|---|---|---|
| CASE-03 | La-don written སུ after a letter that is not ས; also a wrong དུ before མ + verb | ✗ ཁྱིམ་སུ་བསྡད → ✓ ཁྱིམ་དུ་བསྡད; ✗ ལྷ་ས་སུ → ✓ ལྷ་སར; ✗ དུས་ཐོག་དུ་མ་འབྱོར → ✓ ཐོག་ཏུ | mixed: auto after a listed place or relator noun (ཁྱིམ, ནང, སྟེང, འོག…), after ཚང་མ, or after an ordinal; flag after other nouns (✗ རྫིང་སུ → flag དུ) | སུ is also "who" (བུ་མོ་དེ་སུ་རེད, ཁྱིམ་ལ་སུ་ཡོད), and དུ་མ is also "many". The old particle rule skipped every སུ for this reason. | Grammar (la-don by final letter; team doc "Right"); context guards from our testing |
| CASE-07 | Connective ཅིང / ཞིང / ཤིང by final letter | ✗ ཡག་ཞིང → ✓ ཡག་ཅིང; ✗ བླངས་ཞིང → ✓ བླངས་ཤིང | mixed: auto after a known verb or adjective that is not first in the clause; flag otherwise | ཞིང is also "field" and ཤིང is also "wood" (ཞིང་ཁ, མེ་ཤིང). Left alone: ཁོའི་ཞིང་ཆེན་པོ་རེད. | Grammar; research 01 |
| CASE-08 | ཏེ / སྟེ / དེ by final letter | ✗ བྲིས་སྟེ → ✓ བྲིས་ཏེ; ✗ བཤད་ཏེ → ✓ བཤད་དེ | mixed: a written ཏེ or སྟེ is auto. A written དེ is only flagged when three things are true: it comes straight after a past-only stem, an adverb or a case-marked phrase comes before that stem, and a new clause follows (…སྔ་པོ་ལངས་དེ་རི་ལ… → flag ཏེ). | དེ is also "that" (ཁང་པ་དེ, ཁ་བཏགས་དེ), so a དེ is never rewritten. | Team doc ("Right"); grammar |
| CASE-09 | ཅེས after ག ད བ, ཞེས after other letters | ✗ ཡིན་ཅེས → ✓ ཡིན་ཞེས; ✗ རེད་ཞེས → ✓ རེད་ཅེས | mixed: auto, except ཅེས after ས, which is a flag | The old grammars want ཞེས after ས, but people still write ཅེས after ས. It appears once in the reviewed data too. How ཅེས and ཞེས are used today is open question 1 for the reviewer. The rule never touches ཤེས "know". | Team doc ("Right"); research 01 |
| CASE-10 | ཅིག / ཞིག / ཤིག by final letter | ✗ དེབ་ཤིག → ✓ དེབ་ཅིག; ✗ མི་ཅིག → ✓ མི་ཞིག; ✗ ཤོག་ཤིག → ✓ ཤོག་ཅིག | mixed: auto for a wrong written ཅིག or ཤིག; flag for a written ཞིག (✗ དེབ་ཞིག → flag ཅིག) | Many writers use ཞིག after every letter, and the reviewed data has ཞིག after ག. Fixed words are skipped: ལྷན་ཅིག, སྐད་ཅིག, ཁ་ཅིག, and ཞིག་སོང "fell down". | Team doc (its ཤིག rule was wrong and we corrected it); reviewed data |
| CASE-11 | Separate འོ after a closed syllable at the sentence end | ✗ བཏབ་འོ → ✓ བཏབ་བོ | auto | Unlike བོ / མོ, a separate འོ is never the end of a noun. | Grammar; research 01 |
| CASE-12 | Question particle before a quoting word | ✗ ཡིན་དམ་ཞེས → ✓ ཡིན་ནམ་ཞེས | auto | Only checked after an auxiliary and before a quoting word (ཞེས, ཅེས, ཟེར, སྙམ), where nothing else can stand. | Grammar; research 01 |
| CASE-14 | པ / བ after a verb stem | ✗ སོང་པ་རེད → ✓ སོང་བ་རེད; ✗ བྲིས་བ་ཡིན → ✓ བྲིས་པ་ཡིན | auto | Only after a stem from the verb table. Nouns and adjectives keep their own ending: ཞིང་པ, ལྷ་ས་པ, བཟོ་པ, གསར་པ. | Team doc ("Right for verb stems only") |
| CASE-NEW-01 | Missing ergative on the doer of a finished transitive action | ✗ ང་ཁ་སང་ཁ་ལག་བཟས་པ་ཡིན → ✓ ངས་… (auto); ✗ ཨ་མ་དེ་རིང་ཐུག་པ་བཟོས་པ་རེད → flag མས | mixed: auto only for "I / we" at the clause start + a verified past transitive stem + པ་ཡིན, with no other verb between; flag for every other doer and ending | པ་ཡིན means "I did it on purpose", so "I" must be the doer. With other subjects the bare word can be the object: ཨ་མ་སྨན་ཁང་དུ་བསྐྱལ་བ་ཡིན means "(I) took mother". Present and future are not checked, because the ergative is optional there. | Reviewed data (the largest case error); research 01 §4; team doc ("too strong: only past, flag") |
| CASE-15 | Ergative on the subject of an intransitive verb | ✗ ཁོ་ཚོས་སང་ཉིན་ལྷ་སར་འགྲོ་གི་རེད → flag ཚོ | flag | Speech uses the ergative for contrast ("HE came"), and the verb labels are not reviewed yet. Causes and tools are never touched: ✓ ནད་ཀྱིས་ཤི, ✓ རླངས་འཁོར་གྱིས་ཕྱིན. | Team doc ("right for people, wrong for causes"); reviewer test |
| CASE-16 | Ergative on the subject of "X is Y" | ✗ ཁོས་སློབ་ཕྲུག་རེད → flag ཁོ | flag | Same detector as CASE-15. It checks that the word before རེད is a noun: ✓ ཁོས་བྲིས་པ་རེད is correct. | Grammar; research 01 |
| CASE-21 | Owner or needer written with the ergative | ✗ ངས་དངུལ་ཡོད → flag ང་ལ; ✗ ངས་དེབ་…དགོས → flag ང་ལ | flag | ✓ ངས་ཡི་གེ་བྲིས་ཡོད and ✓ ངས་ལས་ཀ་བྱེད་དགོས are correct (a verb comes before ཡོད / དགོས). | Grammar; research 01 |
| CASE-17 | Destination before a motion verb with no la-don; purpose clause without ར | ✗ སློབ་གྲྭ་འགྲོ → flag གྲྭར / གྲྭ་ལ; ✗ ཉོ་བ་ཕྱིན → flag བར | flag | Speech often leaves the la-don out. Left alone: སློབ་གྲྭ་འགྲོ་མཁན "those who go to school", འགྲོ་སོང "expenses". | Reviewer test; research 01 |
| CASE-18 | Clock time without ལ | ✗ ཕྱི་དྲོ་ཆུ་ཚོད་གསུམ་འཚོགས → flag གསུམ་ལ | flag | Only fires after a part of the day or with an ordinal, because ཆུ་ཚོད་གཉིས alone is "two hours". | Research 01; the reviewer's correct sentences use ཆུ་ཚོད་བརྒྱད་ལ |
| CASE-19 | ནས written for "than" | ✗ ཁོ་ང་ནས་ཆེ་བ་རེད → flag ལས | flag | ✓ ནང་ནས་ཆེ་ཤོས "the biggest among" is correct. | Team doc ("Right") |
| CASE-20 | ལས for "from" a place before a motion verb | ✗ ལྷ་ས་ལས་ཡོང → flag ནས | flag | Literary Tibetan allows ལས here (✓ ཆུ་ལས་བྱུང་བའི). | Team doc ("Right") |
| CASE-22 | Verse forms ཡི / ཡིས after a pronoun in prose | ✗ ཁོ་ཡི་དེབ → flag ཁོའི | flag | Style only. If the text has verse lines ("། །" or ༎), nothing in it is reported. | Research 01 |
| CASE-23 | Genitive written for the ergative before a past verb | ✗ ཁོང་གི་བྲིས་སོང → flag གིས; ✗ ངའི་བཟས་པ་ཡིན → flag ངས | flag | A few past stems are also nouns: ✓ ཁོའི་བཤད་པ་དེ. | Research 01 |

Source: `backend/src/utils/tibetan/rules/case.ts` (rule list at lines 1040–1055); examples from `backend/tests/unit/tibetan-case.test.ts`.

**Why the clause rules (CASE-NEW-01 and CASE-15 to CASE-23) are flags.** A native speaker has not yet reviewed the verb table's transitive and volitional labels. The file header says every rule that reads those labels must be a flag. The only exception is the "I / we + པ་ཡིན" pattern of CASE-NEW-01, which is auto.

### Verb rules (`rules/verbs.ts`, lookups in `rules/verb-lexicon.ts`)

Tense always comes from the verb table, never from the letters of a syllable. The team doc's "བ = past, ག ད འ = present" rule is wrong, as our verdict in `TIBETAN-GRAMMAR-RULES.md` §3 explains.

| ID | What it checks | Example (from the tests) | Action | Why this action | Comes from |
|---|---|---|---|---|---|
| VERB-CONN-02 | verb + གི་ཡོད / གི་འདུག (+ རེད) + ནས | ✗ ཤིང་ཏོག་ཉོ་གི་ཡོད་ནས → ✓ ཉོས་ནས; ✗ ཇ་འཐུང་གི་འདུག་ནས → ✓ འཐུངས་ནས | auto; flag when two verbs share the present (འཆད → བཤད or ཆད) | "Verb + གི་ཡོད + ནས" is never correct Tibetan. Left alone: ✓ ང་ལ་དངུལ་ཡོད་ནས. | Reviewer test (error 1); research 02 |
| VERB-CONN-01 | Present stem before "having done" ནས | ✗ ཚལ་ཉོ་ནས་…ལོག་སོང → ✓ ཉོས་ནས | mixed: checks 27 listed clear verbs. Auto only when the sentence ends in སོང / བྱུང, and never for go, look, do or hit (འགྲོ, ལྟ, བྱེད, རྒྱག), so 23 verbs can be auto. It is a flag with པ་ཡིན / པ་རེད and for those four verbs. | The present + ནས is correct for a habit, a plan or an instruction (✓ ངས་ཉིན་ལྟར་དེབ་ཀློག་ནས་ཉལ, ✓ ཤ་…གཅོད་ནས་…བླུགས་དགོས). It can also mean "while going". | Research 02; the catalogue says "30 common verbs", but the code list has 27 |
| VERB-NEG-01 | "Don't" with a command-only stem | ✗ ཤ་དེ་མ་ཟོ → ✓ མ་ཟ; ✗ མ་བྱོས → ✓ མ་བྱེད | mixed: auto in a command; flag with "he", "I" or a past time word (✗ ཁོས་ཁ་ལག་མ་ཟོ → ཟོས / ཟ) | With "he" it may be a typo for the past negative (མ་ཟོས). ✓ ཨ་མ་ཤོག "Mother, come!" is not a negative. | Team doc (its "never མ + imperative; མ་སོང is wrong" was partly wrong and dangerous; we corrected it) |
| VERB-NEG-02 | Negative on the auxiliary after verb + གི | ✗ ཟ་གི་མི་ཡོད → ✓ ཟ་གི་མེད; ✗ འགྲོ་གི་མི་རེད → ✓ འགྲོ་གི་མ་རེད | auto | It only fires after a real verb. ✓ ལྷ་སར་བོད་ཀྱི་མི་ཡོད is "there are Tibetan people". | Team doc (negation, "Right as a start") |
| VERB-NEG-03 | ཡོད་མི་རེད; sentence-final མེད་རེད | ✗ ཡོད་མི་རེད → ✓ ཡོད་མ་རེད; ✗ མེད་རེད → flag ཡོད་མ་རེད / མེད་པ་རེད | mixed: ཡོད་མི་རེད is auto; མེད་རེད is a flag | For མེད་རེད there are two correct fixes, so the writer chooses. | Team doc |
| VERB-NEG-04 | མི before a past stem | ✗ ཁོས་ལས་ཀ་མི་བྱས → flag མ་བྱས | flag | མི is also "person": ✓ ཁོས་མི་བསད་པ་རེད "he killed a man", ✓ བོད་མི་ཕྱིན་སོང. | Team doc ("མ + past") |
| VERB-NEG-05 | Negative before a noun + verb pair at the clause start | ✗ མ་ལས་ཀ་བྱས → flag ལས་ཀ་མ་བྱས | flag | At the clause start, མ can be "mother". | Research 02 |
| VERB-NEG-06 | "I" + མ + present stem as a statement | ✗ ང་སང་ཉིན་ཁྲོམ་ལ་མ་འགྲོ → flag མི་འགྲོ / མ་ཕྱིན | flag | Two meanings are possible ("won't" or "didn't"). A time word decides which option comes first. | Research 02 |
| VERB-STEM-01 | Past stem before གི + auxiliary | ✗ ཕྱིན་གྱི་ཡོད་རེད → flag འགྲོ་གི; ✗ ཉོས་ཀྱི་འདུག → flag ཉོ་གི | flag (22 listed clear past stems only) | Reviewed texts keep loose forms: ✓ གསུངས་ཀྱི་འདུག, ✓ བརྒྱབ་ཀྱི་རེད. | Research 02; reviewed data |
| VERB-STEM-02 | Present stem before སོང / བྱུང | ✗ དེབ་…ཉོ་སོང → ✓ ཉོས་སོང; ✗ ཤིང་སྡོང་གཅོད་སོང → ✓ བཅད་སོང | mixed: auto for a clear verb when the auxiliary ends the sentence; flag in the middle of a sentence | Reviewed texts keep སྐྱེལ་བྱུང and ལྷུང་སོང, where the stems differ only by silent letters. Those verbs are not in the clear list. | Research 02; reviewed data |
| VERB-AUX-01 | གི between a verb and སོང / བྱུང | ✗ ཉོ་གི་སོང → flag ཉོས་སོང | flag | ✓ ཁོང་གི་སོང can be a genitive. | Added while building the engine; no entry in the research files |
| VERB-IMP-01 | A command with དང takes the imperative stem | ✗ ལས་ཀ་འདི་བྱེད་དང → flag བྱོས | flag | དང in the middle of a sentence is "and" (✓ ལྟ་བ་དང་། སྒོམ་པ་དང་།). ✓ མ་བྱེད་དང is correct. | Added while building the engine |
| VERB-IMP-02 | Command-only stem with an auxiliary | ✗ བྱོས་པ་ཡིན → flag བྱས; ✗ ཟོ་གི་འདུག → flag ཟ་གི | flag | It could be a typo for either the past or the present stem. | Added while building the engine |
| VERB-TIME-01 | Future time word + finished-action form | ✗ སང་ཉིན་ང་ལྷ་སར་ཕྱིན་པ་ཡིན → flag འགྲོ་གི་ཡིན | flag | Blocked by "if" clauses, quotes and "tomorrow's …": ✓ སང་ཉིན་ཆར་པ་བབས་ན་…བསྡད་པ་ཡིན. | Research 02 |
| VERB-TIME-02 | Past time word + future form (གི་ཡིན / གི་རེད) | ✗ ཁ་སང་ངས་…འབྲི་གི་ཡིན → flag བྲིས་པ་ཡིན | flag | Reported speech is correct: ✓ ཁ་སང་ཁོས་ང་སང་ཉིན་འགྲོ་གི་ཡིན་ཟེར. | Research 02 |
| VERB-TIME-03 | Past time word + ongoing form (གི་ཡོད / གི་འདུག) | ✗ ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད → flag ཕྱིན་སོང / ཕྱིན་པ་རེད / སོང | flag. The options depend on who acts: "I" gets པ་ཡིན (or བྱུང for things that happen to the speaker), and a respected person gets the honorific verb + སོང (ཕེབས་སོང). | Correct texts share the pattern: "since yesterday" (✓ ཁ་སང་ནས), a question, "when I came, he was eating". | Reviewer test (error 2); research 02 |
| VERB-PER-01 | "I" with a third-person or receiver form | ✗ ངས་ཁ་ལག་བཟོས་པ་རེད → flag བཟོས་པ་ཡིན; ✗ ང་…ཕྱིན་བྱུང → flag ཕྱིན་པ་ཡིན | flag | Narrative style allows པ་རེད after a "having done" clause or when another doer is named. | Research 02 (Tournadre; Hill on པ་ཡིན vs བྱུང) |
| VERB-PER-02 | "He / she" with a first-person form | ✗ ཁོ་…ཕྱིན་བྱུང → flag ཕྱིན་སོང | flag, only in everyday style | Literary Tibetan uses ཡིན for everyone (✓ ཁོང་ཚོ་ཕྱིར་ལོག་པ་ཡིན). | Research 02 |
| VERB-PER-03 | An action that happens to the speaker | ✗ ངས་ཁོ་…མཐོང་བ་ཡིན → flag མཐོང་བྱུང; ✗ ང་སོ་ན་གི་ཡོད → flag ན་གི་འདུག | flag | Same reason as VERB-PER-01. | Research 02 |

Source: `backend/src/utils/tibetan/rules/verbs.ts`. The rule list is at lines 636–653, and the clear-verb lists are at lines 24–36. VERB-TIME-03 is reported by the VERB-TIME-02 detector, and VERB-PER-02/03 by the VERB-PER-01 detector. Examples are from `backend/tests/unit/tibetan-verbs.test.ts`.

### Word-order rules (`rules/order.ts`)

| ID | What it checks | Example (from the tests) | Action | Why this action | Comes from |
|---|---|---|---|---|---|
| ORDER-01 | A phrase after the final verb + auxiliary, before the shad | ✗ ཁོ་ལས་ཀར་འགྲོ་གི་རེད་ཆུ་ཚོད་དགུ་པར → flag ཆུ་ཚོད་དགུ་པར་ལས་ཀར་འགྲོ་གི་རེད; ✗ གཞས་གཏོང་གི་འདུག་ཡག་པོ → flag ཡག་པོ་གཏོང་གི་འདུག | flag, with the whole clause re-ordered as the option | The tail can be a second sentence with its shad missing (✓ ང་འགྲོ་གི་ཡིན་ད་ལྟ་ཁྱོད་འདིར་སྡོད), a question, or hearsay ལོ. | Reviewer test (error 6); research 03 §4 |
| ORDER-02 | མི + verb + གི + auxiliary | ✗ ཁོ་སང་ཉིན་མི་ཡོང་གི་རེད → flag ཡོང་གི་མ་རེད | flag, only when the clause already has a pronoun subject | མི is also "people": ✓ མི་ཡོང་གི་རེད "people will come". | Research 03; team doc (negation) |
| ORDER-04 | Negative before a listed noun + verb pair | ✗ ངས་དེ་རིང་མ་སློབ་སྦྱོང་བྱས → ✓ སློབ་སྦྱོང་མ་བྱས | auto, only when a pronoun subject is in the clause and the negative follows it or a time word | ✓ ཚང་མ་ལས་ཀ་བྱེད and ✓ ཨ་མ་ལས་ཀ་བྱེད are correct ("everyone", "mother"). | Research 03 |

ORDER-05 and ORDER-06 (the order of numbers and genitives) are not coded because they have too many correct exceptions.

Source: `backend/src/utils/tibetan/rules/order.ts` lines 1–9 and 175–179; examples from `backend/tests/unit/tibetan-order.test.ts`.

### Honorific rules (`rules/honorifics.ts`, word lists in `rules/honorific-lexicon.ts`)

The honorific rule reads each sentence from left to right and keeps track of **who** is acting. It knows three levels of respect:
- **Level 3**: a title or a name + ལགས, a lama, a rinpoche. These are always spoken of with honorifics, so this is the level that normally triggers an auto fix.
- **Level 2**: ཁོང, ཁྱེད་རང and the honorific kin words. They usually take honorifics, but in the reviewed texts not always (a sister, a friend), so these are flags. There are two exceptions that are auto: a body part or the name right after ཁོང་གི / ཁྱེད་རང་གི (HON-04), and a polite request to ཁྱེད་རང (HON-03).
- **Level 1**: a doctor, a leader, or a group (ཁོང་ཚོ). These are checked only when the same sentence already has an honorific verb.

| ID | What it checks | Example (from the tests) | Action | Why this action | Comes from |
|---|---|---|---|---|---|
| HON-03 | Respected doer + plain verb | ✗ རྒན་ལགས་ཁ་སང་ལྷ་སར་ཕྱིན་སོང → ✓ ཕེབས་སོང; ✗ ཁྱེད་རང་ནང་ལ་ཡོང་རོགས → ✓ ཕེབས་རོགས; ✗ ཁོང་སང་ཉིན་…འགྲོ་གི་རེད → flag ཕེབས་ཀྱི | mixed: auto for a level-3 doer with a VERIFIED pair and no clause link or quote nearby (plus the ཁྱེད་རང request); flag otherwise | Quotes, hearsay ཟེར, the auxiliary ཡོང, and a change of doer after དུས / ན all break the pattern. The code skips or only flags those cases. | Research 03; reviewed data (in-sample) |
| HON-04 | Respected owner + plain body part or belonging | ✗ རྒན་ལགས་ཀྱི་ལག་པ → ✓ ཕྱག; ✗ ཁོང་གི་མགོ་ན་གི་འདུག → ✓ དབུ་ན; ✗ བླ་མའི་ཁང་པ → flag གཟིམ་ཤག | mixed: auto right after a level-3 owner (any listed noun) or a level-2 owner (body or name only), VERIFIED pairs only; flag otherwise | Some reviewed texts keep plain words for a respected person's things (ཁྱེད་རང་གི་ལས་ཀ to an elder sister). | Research 03; reviewed data |
| HON-05 | The writer's own body part in honorific | ✗ ངའི་དབུ་ན་གི་འདུག → ✓ ངའི་མགོ; ✗ ངའི་མཚན → ✓ ངའི་མིང | mixed: auto for body parts, the name, work and life; flag for other nouns | ང་ཚོའི་ཕྱག་དཔེ can be a holy book. | Research 03; team doc (S24) |
| HON-01 | The writer's own action in honorific | ✗ ང་ཁ་སང་ལྷ་སར་ཕེབས་པ་ཡིན → flag ཕྱིན་པ / ཡོང་བ; ✗ ངས་…ཞལ་པར་གནང → flag ཁ་པར་བཏང | flag | The exceptions are quotes, requests and courtesy formulas (✓ ཁྱེད་རང་ག་ལེར་ཕེབས, ✓ ཐུགས་རྗེ་ཆེ་གནང). Guard HON-14 handles them. | Team doc ("Right, but flag only") |
| HON-02 | The writer gives, says or visits toward a respected person | ✗ ངས་རྒན་ལགས་ལ་…གནང་བ་ཡིན → flag ཕུལ་བ; ✗ ང་ཚོས་བླ་མར་ཁ་བཏགས་སྤྲད་པ་ཡིན → flag ཕུལ་བ; ✗ …ལྟ་བར → flag མཇལ | flag | The receiver's respect level is not always sure. | Team doc (S23: སྤྲོད → hon. གནང, humble འབུལ) |
| HON-13 | Humble verb on a respected doer | ✗ རྒན་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་ཕུལ་བྱུང → flag གནང | flag | Between two respected people, ཕུལ is right (a minister gives to a lama). The rule only fires for "to me / us". | Research 03 |
| HON-06 | ཁྱོད (plain "you") with an honorific verb | ✗ ཁྱོད་ཀྱིས་ག་རེ་གསུངས་པ་ཡིན → flag ཁྱེད་རང་གིས | flag | Which pronoun to use is the writer's choice. | Research 03 |
| HON-08 | Honorific noun + plain verb | ✗ ཁོང་གིས་ང་ལ་ཞལ་པར་བཏང་བྱུང → ✓ ཞལ་པར་གནང; ✗ ཁྱེད་རང་གསོལ་ཇ་འཐུང་རོགས → ✓ མཆོད་རོགས; ✗ ཞལ་ལག་ཀྱང་ཡག་པོ་ཟ་གི་འདུག → flag བཞེས་ཀྱི | mixed: auto when the verb directly follows the listed noun; flag when other words come between | If the writer is the doer, the verb is never changed: ✓ ངས་ཁོང་ལ་ཞལ་པར་བཏང is correct, and གནང there would be the HON-01 mistake. | Research 03 |
| HON-09 | Plain noun + honorific verb | ✗ ཁོང་གིས་ཁ་ལག་བཞེས་སོང → flag ཞལ་ལག | flag | After a genitive, the thing may belong to someone else. | Research 03 |

The guards (HON-07, 10, 11, 12, 14) are not separate findings. They are the `skip…` checks in the code and the quote zones:
- no bare གནང in place of a content verb
- no honorific for hearsay ཟེར or for the auxiliaries ཡོང / སོང / བྱུང
- nothing inside quotes
- nothing in courtesy formulas

HON-15 was a fix to the word list, not a rule.

Source: `backend/src/utils/tibetan/rules/honorifics.ts` lines 1–25 (rule summary) and 589–891; examples from `backend/tests/unit/tibetan-honorifics.test.ts`. The file header says: "the lists and patterns here were tuned on it, so it is in-sample".

### The verb table and the honorific table

**Verb table** (`backend/src/utils/tibetan/data/verbs.ts`). Each entry has:
- the present, past, future and imperative stems, plus extra everyday forms
- transitive yes/no and volitional yes/no (done on purpose or not)
- the honorific verb and a meaning

| Item | Count |
|---|---|
| Verbs in the table | 201 |
| Stems confirmed in the CC0 Tibetan Verbs Database (`verified: true`) | 185 |
| Not confirmed (`verified: false`) | 16 (for example "visit (humble)" བཅར, "fall (rain)" འབབ, "obtain" ཐོབ, "laugh", "dry", "appoint") |
| Transitive / intransitive labels (`VERB_CLASS`) | 174 forms: 81 transitive, 84 intransitive, 9 both |
| Source file for the labels, `01-verb-classes.json` | 175 entries: 81 transitive, 85 intransitive, 9 both |

Source: counts from `data/verbs.ts` and `docs/ai-models/tibetan-rules/data/01-verb-classes.json`. The two label counts differ by one because the JSON lists ཞུ twice, and the generated TypeScript (newer) keeps one entry.

- **Where the stems come from:** the Tibetan Verbs Database (github.com/eroux/tibetan-verbs-database). It is licensed CC0, so we can use it in a closed-source product. It includes Nathan Hill's verb lexicon, which he released under CC0. Research 02 and 04 describe it, and `TIBETAN-GRAMMAR-RULES.md` §7 says "185 match; 16 marked unverified".
- **The transitive / volitional labels come from textbooks, and a native speaker has not reviewed them.** That is why the case rules that read them are flags. Only verbs that have confirmed stems (`verified: true`) and are marked transitive and volitional can drive the one auto case of CASE-NEW-01.
- **The table is not the whole language.** Research 02 suggests importing the database directly later if we need 1,000+ verbs. Today, a verb that is missing from the table simply gets no finding.

**Honorific table** (`backend/src/utils/tibetan/data/honorific-table.ts`, made from `03-honorifics.json`).

| Item | Count |
|---|---|
| Plain → honorific (→ humble) pairs | 273 |
| VERIFIED / LIKELY / UNVERIFIED | 174 / 75 / 24 |
| Verbs / nouns / pronouns / titles / adjectives | 128 / 126 / 8 / 7 / 4 |
| Entries with a humble form | 44 |

Source: counts from `data/honorific-table.ts`; the same 273 / 174 / 75 / 24 appear in `TIBETAN-GRAMMAR-RULES.md` §7.

- **Only VERIFIED pairs may drive an auto fix.** A unit test checks this ("only lets VERIFIED table pairs drive an automatic fix").
- **Where the pairs come from:** research 03. It says the best printed references (Goldstein, Walter & Taube) are not freely online, so most verdicts rest on general grammar knowledge and need the reviewer to check them.
- **The rules use only allow-listed pairs.** `honorific-lexicon.ts` decides which table pairs a rule may look at. A pair can be right in a dictionary but unsafe in running text: ཁ "mouth" is also half of ཁ་སང "yesterday".
- **Two short lists also go into the AI prompt.** `utils/tibetan/honorifics.ts` has 41 honorific pairs and 6 humble pairs. HON-15 took these pairs out of the honorific list: ན→སྐུ་བསྙུང, ལྟད→གཟིགས, ལྟ→མཇལ and སྦྱོང→གནང. ཕུལ / འབུལ / ཞུས / མཇལ now appear only as humble words. ལྟ→མཇལ moved to the humble list, and ལྟ→གཟིགས stays in the honorific list.

### The six errors from the reviewer's test, run through the engine today

I compiled `engine.ts` with the same `npx tsc` command the four-way benchmark uses. Then I ran `runTibetanRules()` (rules only, no AI) on each pattern. The output below is copied from that run.

| # | Reviewer's error | Input | Engine output | Result |
|---|---|---|---|---|
| 1 | ཉོ་གི་ཡོད་ནས | ངའི་ཨ་མས་ཁ་སང་ཚོང་ཁང་ནས་ཤ་དང་ཚལ་མང་པོ་ཉོ་གི་ཡོད་ནས། … | **AUTO VERB-CONN-02**: ཉོ་གི་ཡོད་ནས → ཉོས་ནས | ✓ Fixed |
| 2 | ཁ་སང … འགྲོ་གི་ཡོད | ཁ་སང་ཁོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད། | **FLAG VERB-TIME-03**: options ཕྱིན་སོང / ཕྱིན་པ་རེད / སོང. With "I" (ཁ་སང་ང་ཁྲོམ་ལ་འགྲོ་གི་ཡོད) the option is ཕྱིན་པ་ཡིན. | ✓ Shown as a possible issue |
| 3 | བཟོ་གི་ཡོད meaning "made" | ང་ཚོས་དེ་རིང་ཉིན་གུང་ལ་ཐུག་པ་བཟོ་གི་ཡོད། | **nothing** | ✗ Not caught (see the note below the table) |
| 3b | the same with ཁ་སང | ཁ་སང་ཨ་མས་ཐུག་པ་བཟོ་གི་ཡོད། | **FLAG VERB-TIME-03**: བཟོས་སོང / བཟོས་པ་རེད | ✓ Caught when a past time word is present |
| 4 | ཁོ་ཚོས … འགྲོ | ཁོ་ཚོས་ཉིན་རེར་སློབ་གྲྭར་འགྲོ་གི་ཡོད། | **FLAG CASE-15**: ཚོས → ཚོ ("འགྲོ is an intransitive verb: its subject takes no ergative.") | ✓ Shown as a possible issue |
| 5 | སློབ་གྲྭ་འགྲོ | ཁོ་ཚོ་ཉིན་རེར་སློབ་གྲྭ་འགྲོ་གི་ཡོད། | **FLAG CASE-17**: གྲྭ → གྲྭར / གྲྭ་ལ | ✓ Shown as a possible issue |
| 6 | Time phrase after the verb | ཁོ་ཚོ་ཉིན་རེར་སློབ་གྲྭར་འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། | **FLAG ORDER-01**: option ཆུ་ཚོད་བརྒྱད་ལ་སློབ་གྲྭར་འགྲོ་གི་ཡོད. The ordinal form (…ཆུ་ཚོད་བརྒྱད་པར) gets the same flag. | ✓ Shown as a possible issue |
| — | The reviewer's two correct sentences | ཁོ་ཚོ་ཉིན་རེར་ཆུ་ཚོད་བརྒྱད་ལ་སློབ་གྲྭར་འགྲོ་གི་ཡོད། / ཁོ་ཚོ་ཉིན་ལྟར་ཆུ་ཚོད་བརྒྱད་པར་སློབ་གྲྭར་འགྲོ་གི་ཡོད། | **nothing** | ✓ Correct text left alone |

Source: my run of `C:\Users\tashi\AppData\Local\Temp\claude\a378da277b67ecd1\5a4bc8ee-7fa9-4543-a094-39d479c628dd\scratchpad\report-work\six-errors.mjs` on the `tib-engine` worktree. The output is in `C:\Users\tashi\AppData\Local\Temp\claude\a378da277b67ecd1\5a4bc8ee-7fa9-4543-a094-39d479c628dd\scratchpad\report-work\six-errors.out.txt`.

**What this shows:**
- **Rules alone now catch five of the six errors.** One is fixed automatically (error 1). Four are shown as possible issues with the right option (errors 2, 4, 5, 6). Before the engine, the old rules (`rule-fixes.ts`, re-run on the same inputs) caught none of the six. The reviewer reported that the app did not suggest these fixes.
- **Error 3 is still not caught, and the planned prompt fix was never added.** "Today at noon" (དེ་རིང་ཉིན་གུང) is not proof of a past action. The rules doc (`TIBETAN-GRAMMAR-RULES.md` §4) decided to leave this case to the AI, with a tense line in the prompt (VERB-TIME-05), and it says the line "is added". But the current Tibetan checklist in `grammar.prompt.ts` (lines 72–80) covers only honorifics, the ergative, particles and tsheg/shad. It has no tense line.
- **The line written in the reviewer's document, …ཐུག་པ་བཟོས་ཡིན, also gets no finding.** The reviewer recommends བཟོས་སོང.
- **When one sentence has several of these errors, the user sees one card at a time.** For ཁོ་ཚོས་ཉིན་རེར་སློབ་གྲྭ་འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། (errors 4 + 5 + 6 together), the engine shows **only CASE-17**. The reasons:
  - ORDER-01 does find the error when it runs alone. But its span overlaps CASE-17, and the rule that comes earlier in the list wins.
  - CASE-15 cannot see the main verb while the time phrase sits after it.
  - After the user accepts གྲྭར, the next check shows ORDER-01. After the time phrase is moved, the next check shows CASE-15. I tested both steps.
  - All three errors are found in the end, but one after another, not together.

### The model check: `model-veto.ts`

**What it is.** In the app, when `TIBETAN_RULES_ENABLED` is on, the order is: AI → model check → rules (`grammar.service.ts` line 209). The model check compares the user's text with the AI's text word by word. It undoes two kinds of AI edit that the answer keys almost never want. The code comment says the answer keys want them in "1 case in 1,305".

| AI edit it undoes | Example | Why |
|---|---|---|
| Pronoun "upgrade": ཁྱོད → ཁྱེད / ཁྱེད་རང, ཁོ → ཁོང, མོ → ཁོང, or རང added after ཁྱོད | AI: ང་ཁྱེད་ལ་ཁ་པར་གཏོང་གི་ཡིན → back to ང་ཁྱོད་ལ་… (my run: reverted 1) | Which pronoun to use for a person is the writer's choice. In the first four-way run (2026-11-11), the new honorific prompt line made the AI change ཁྱོད → ཁྱེད 47 times and ཁོ → ཁོང 19 times. With the old prompt it was 0 and 1. |
| པ ↔ བ (or པོ ↔ བོ) swapped at the end of a noun | AI: དགོན་པའི་གྲྭ་བ་ཚོས… → back to གྲྭ་པ (my run: reverted 1) | The AI turned གྲྭ་པ into གྲྭ་བ 13 times. |

| AI edit it keeps | Example | Why |
|---|---|---|
| པ → བ **after a verb** | ཁ་བཏགས་ཕུལ་པ་ཡིན → ཕུལ་བ་ཡིན is kept (my run: reverted 0) | After a verb stem the letter rule is real (CASE-14). Every form in the verb table counts as "a verb", plus 16 common verbs and auxiliaries. |
| An ergative the AI adds | ང་ཚོ་ཆུ་ལ་དོ་སྣང་བྱེད་ཀྱི་མེད → ང་ཚོས་… is kept | The reviewed answers also add it in some present-tense sentences, so code cannot tell a right edit from a wrong one here. Instead, the prompt now limits it ("Do not add it in the present or future"). |
| Honorific verbs, spelling and particle fixes | རྒན་ལགས་ཕྱིན་སོང → ཕེབས་སོང is kept | These are the AI's real strengths. |

**Safety check inside it.** If the word-by-word edits do not rebuild the AI's text exactly, the model check does nothing and keeps the AI's text as it is.

**History.**
- The first version (commit a5524d69) also undid an ergative added in the present and པ → བ after a verb.
- That changed 20 answer-key texts, because the reviewed answers want those edits in some sentences.
- Commit ac9f1c03 narrowed the check to the two kinds above, and the answer keys again came out correct: 734 / 734.

| Measure (AI then rules, 1,305 cases) | First four-way run (2026-11-11) | After the prompt fix + first model check (a5524d69) | Final (ac9f1c03, tib-4way-2026-11-13) |
|---|---|---|---|
| Errors fixed | 83.0% | 86.3% | 86.7% |
| Fully correct | 67.4% | 74.2% | 74.4% |
| Correct texts changed (of 174) | 24 | 8 | 12 |
| Precision | 92.5% | — | 94.9% |

Source: commit messages a5524d69 and ac9f1c03; `docs/ai-models/TIBETAN-RULE-ENGINE.md` §4; `benchmark/results/tib-4way-2026-11-13/four-way.md`.

The "8" in the middle column comes from the first, too-broad model check. The newer and correct number is **12**. It went back up because the narrowed check now keeps ergatives and verb པ → བ edits, and some of those are wrong. We accepted that trade because the broad version broke 20 correct answer keys.

There is an out-of-date comment in `grammar.service.ts` lines 207–208. It still says the model check undoes "an ergative on a present-tense subject", but the check no longer does that.

### How these rule groups score (rules alone vs AI)

This table only covers the kinds of mistake the rules in this section handle.

| Kind of mistake | Errors | Rules only | AI only | AI, then rules (the app) |
|---|---|---|---|---|
| missing_ergative | 198 | 4.5% (+39.4% flagged) | 64.1% | 64.6% (+7.1% flagged) |
| honorific_mismatch | 253 | 38.7% (+43.9% flagged) | 46.2% | 62.1% (+22.1% flagged) |
| verb_tense | 40 | 12.5% (+72.5% flagged) | 0.0% | 10.0% (+57.5% flagged) |
| verb_connective | 28 | 92.9% (+7.1% flagged) | 10.7% | 92.9% (+7.1% flagged) |
| ergative_intransitive | 17 | 0.0% (+94.1% flagged) | 17.6% | 17.6% (+70.6% flagged) |
| word_order | 17 | 5.9% (+64.7% flagged) | 29.4% | 35.3% (+11.8% flagged) |
| verb_negation | 12 | 58.3% (+41.7% flagged) | 25.0% | 75.0% (+16.7% flagged) |
| missing_ladon | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| connective_allomorph | 118 | 99.2% (+0.8% flagged) | 22.9% | 100.0% |
| final_particle | 90 | 97.8% | 6.7% | 95.6% |

Source: `benchmark/results/tib-4way-2026-11-13/four-way.md`, "all (1305 cases)" table, model deepseek/deepseek-v4.1-flash-1017.

**How to read the table:**
- "+ flagged" means the rule pointed at the error as a possible issue without changing the text.
- The verb-tense, verb + ནས (verb_connective), verb-negation, word-order, intransitive-ergative and la-don numbers come only from the 571 draft cases. A native speaker has not reviewed those cases yet.
- 224 of the 253 honorific errors are in the reviewed set, where the rules were tuned (in-sample).

**What it shows:**
- For particle forms, the rules are near perfect and the AI is weak. The same is true for verb + ནས, but only on draft cases so far.
- For the missing ergative and for honorifics, the AI fixes more. The rules mostly flag, because they cannot be sure who is acting or who is respected.
- For tense and word order, neither side fixes much on its own. The rules at least point at the error.

---

## 4. Benchmarks: rules only, AI only, and both

This section compares three ways of checking Tibetan grammar on the same test texts:

- **Rules only**: the rule engine works alone. It is code with no AI model, so it costs nothing per check.
- **AI only**: the AI model works alone.
- **Both**: the AI and the rules work together, in different orders.

**Words used in this section**

- **Case**: one test text. It has a wrong version (the input) and a correct version (the answer key, written by a person).
- **Gold error**: one planted mistake in a case, with its correct form. One case can have several.
- **Reviewed set**: `benchmark/data/grammar/bo.jsonl`. It has 734 cases and 2,005 gold errors. 67 of the cases are already correct. A Tibetan reviewer checked this set. All 734 cases were marked `review_status: "reviewed"` in commit `6bb6ddd6`, "from the Tibetan reviewer's files".
- **Draft set**: `benchmark/research/tibetan-engine/cases/grammar-bo-draft-2026-11-09.jsonl`. It has 571 cases and 476 gold errors. 107 of the cases are already correct. **No native speaker has checked it yet.** All 571 cases are marked `review_status: "draft"`.
- **Auto fix**: a rule that is safe enough to change the text by itself.
- **Flag** ("possible issue"): the rule does not change the text. It shows the user a card with one or more options. It is used when correct Tibetan can look the same as the mistake.
- **Old rules**: `rule-fixes.ts`, the rules on `main` today. They check particles and shad / tsheg only.
- **New rules**: the full rule engine (`engine.ts` + `rules/*.ts`) on the `tib-engine` branch. It has auto fixes and flags in 9 areas.

### 1. History: what the old rules did

#### 1a. Old rules on top of 41 AI models (run of 2026-10-27, reviewed set)

The 2026-10-27 run had 44 models. Three of them (hy-mt2-1.8b, hy-mt2-7b, hy-mt2-30b-a3b) only translate, so they have no grammar answers. That is why the grammar table has 41 rows.

The table shows the top 10 models. It also shows the 4 models of the app's Tibetan chain. The chain is the order the app tries models in: deepseek-v4.1-flash-1017 → deepseek-v4.1-flash → tencent/hy3 → gemini-2.5-flash-lite (`backend/src/config/models.ts`, `TIBETAN_MODEL_CHAIN`).

| # | Model | In the app's chain | Exact: AI alone → AI + old rules | Found: alone → + rules | Precision: alone → + rules | Failed | $ per 1,000 checks |
|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017 | 1st | 45.0 → **61.7** | 71.9 → **86.4** | 93.0 → 95.1 | 4 | 0.16 |
| 2 | deepseek-v4.1-flash | 2nd | 39.6 → **58.0** | 65.7 → **82.9** | 91.5 → 94.7 | 2 | 0.23 |
| 3 | deepseek-v4-pro | | 34.7 → **53.7** | 64.2 → **82.9** | 88.7 → 91.8 | 4 | 0.97 |
| 4 | gemini-3.5-flash-lite | | 42.6 → **49.6** | 75.2 → **83.0** | 89.9 → 91.5 | 0 | 1.00 |
| 5 | z-ai/glm-5.2 | | 41.7 → **47.4** | 79.3 → **84.8** | 87.9 → 89.7 | 1 | 3.05 |
| 6 | tencent/hy4-preview | | 32.0 → **51.2** | 60.5 → **80.9** | 89.2 → 93.0 | 0 | 1.91 |
| 7 | bytedance-seed/seed-2-1-turbo | | 28.9 → **50.0** | 58.5 → **80.7** | 87.1 → 92.9 | 0 | 2.62 |
| 8 | xiaomi/mimo-v2.6-pro | | 35.4 → **49.5** | 66.2 → **81.2** | 88.2 → 91.9 | 0 | 0.64 |
| 9 | gemini-3.8-flash | | 39.0 → **40.2** | 87.2 → **88.7** | 85.4 → 85.6 | 0 | 3.09 |
| 10 | gpt-5.4-mini | | 40.2 → **48.2** | 69.1 → **76.8** | 83.9 → 85.2 | 58 | 3.63 |
| 12 | tencent/hy3 | 3rd | 31.3 → **44.6** | 65.4 → **80.5** | 87.1 → 90.5 | 0 | 0.24 |
| 25 | gemini-2.5-flash-lite | 4th (last resort) | 29.3 → **39.5** | 58.5 → **72.1** | 80.6 → 85.7 | 0 | 0.23 |

Source: `benchmark/results/tib-2026-10-27/tibetan-rules-view.md`. I re-derived all 12 rows from the saved answers in `tib-2026-10-27/outputs/*/grammar-bo.jsonl`, using the old `rule-fixes.ts` from `origin/main`. Every number matches.

What the columns mean in this table:

- **Exact**: the whole answer is the same as the answer key.
- **Found**: for each case, the share of its gold errors that were fixed, then averaged over all cases with errors.
- **Precision**: the share of the answer's changes that were needed.
- A failed answer counts as 0 for both.

This "Found" is an average per case. The four-way benchmark below counts every error in one total instead, so the two "Found" numbers cannot be compared directly.

What it showed:

- The old rules helped every model.
- Over all 41 models, they added 1 to 54 points of errors found and 1 to 23 points of exact answers (from `RULES-COVERAGE.md`; I re-checked this against the table: the gains run from 1.4 to 53.8 found and 1.2 to 23.0 exact).
- Weak, cheap models gained the most. For example, gpt-4o-mini went from 4.2% to 58.0% found.

#### 1b. Rules alone, no AI: old rules → new rules

Here no AI model is used. The rules run alone on the wrong text, as if the AI had missed every mistake.

I re-ran both versions myself:

- **Old rules**: the coverage script, using the old `rule-fixes.ts` compiled from `origin/main`.
- **New rules**: `npx jest tests/eval/tibetan-rules-safety.test.ts` on the branch at `ac9f1c03` (run on 2026-11-14).

| Measure | Reviewed: old → new | Draft: old → new |
|---|---|---|
| Gold errors fixed by auto rules | 1,105 / 2,005 (55.1%) → **1,632 / 2,005 (81.4%)** | 196 / 476 (41.2%) → **313 / 476 (65.8%)** |
| Gold errors the new rules point at with a flag | – → 194 (9.7%) | – → 139 (29.2%) |
| Fixed or flagged | 55.1% → **1,826 (91.1%)** | 41.2% → **452 (95.0%)** |
| Cases fully fixed (of the cases with errors) | 161 / 667 (24.1%) → **392 / 667 (58.8%)** | 188 / 464 (40.5%) → **304 / 464 (65.5%)** |
| Correct texts the rules changed (false alarms) | 0 / 67 → **0** (also 0 of the 734 answer-key texts) | 5 / 107 → **0** (also 0 of the 571 answer-key texts) |
| Flags shown on correct text | – → 14 (on the 734 answer-key texts) | – → 5 (on the 571 answer-key texts) |

Source:
- Old: `benchmark/research/tibetan-engine/RULES-COVERAGE.md` (2026-11-09), re-derived in my scratch run `report-work/oldcov.md`. They agree.
- New: my fresh safety eval, `report-work/safety.md`.

The 14 flags on correct reviewed text come from these rules: HON-03 (8), CASE-15 (2), HON-04 (2), CASE-09 (1) and CASE-10 (1). The 5 on draft text come from HON-03 (3), CASE-NEW-01 (1) and CASE-10 (1).

**By kind of mistake, both sets together (2,481 gold errors), rules alone:**

| Kind of mistake | Errors | Old rules fixed | New rules auto-fixed | New: flagged | New: missed |
|---|---|---|---|---|---|
| genitive (གི ཀྱི གྱི འི ཡི) | 382 | 380 (99.5%) | 380 (99.5%) | 0 | 2 |
| ergative form (གིས ཀྱིས གྱིས ས) | 347 | 347 (100.0%) | 347 (100.0%) | 0 | 0 |
| la-don form (ཏུ དུ སུ ར རུ) | 284 | 237 (83.5%) | 282 (99.3%) | 2 | 0 |
| honorific word (plain word for a respected person) | 253 | 0 | 98 (38.7%) | 111 | 44 |
| missing tsheg (two syllables merged) | 252 | 0 | 239 (94.8%) | 7 | 6 |
| missing ergative | 198 | 0 | 9 (4.5%) | 78 | 111 |
| shad / tsheg | 140 | 76 (54.3%) | 136 (97.1%) | 4 | 0 |
| concessive (ཀྱང ཡང འང) | 118 | 118 (100.0%) | 118 (100.0%) | 0 | 0 |
| connective (ཅིང ཞིང ཤིང ...) | 118 | 57 (48.3%) | 117 (99.2%) | 1 | 0 |
| spelling inside a syllable | 104 | 0 | 76 (73.1%) | 10 | 18 |
| sentence-final (གོ ངོ ... འོ) | 90 | 86 (95.6%) | 88 (97.8%) | 0 | 2 |
| verb tense | 40 | 0 | 5 (12.5%) | 29 | 6 |
| verb + connective | 28 | 0 | 26 (92.9%) | 2 | 0 |
| ergative with a verb that takes no object | 17 | 0 | 0 | 16 | 1 |
| word order | 17 | 0 | 1 (5.9%) | 11 | 5 |
| honorific used for oneself | 14 | 0 | 2 (14.3%) | 11 | 1 |
| verb negation | 12 | 0 | 7 (58.3%) | 5 | 0 |
| missing la-don | 12 | 0 | 0 | 12 | 0 |
| verb auxiliary | 10 | 0 | 0 | 9 | 1 |
| imperative | 9 | 0 | 0 | 7 | 2 |
| extra shad | 8 | 0 | 0 | 4 | 4 |
| ཅིག / ཞིག / ཤིག | 8 | 0 | 4 (50.0%) | 4 | 0 |
| wrong case (ལ ལས ནས) | 7 | 0 | 0 | 7 | 0 |
| mixed honorific | 7 | 0 | 4 (57.1%) | 3 | 0 |
| extra tsheg | 6 | 0 | 6 (100.0%) | 0 | 0 |
| **Total** | **2,481** | **1,301 (52.4%)** | **1,945 (78.4%)** | **333** | **203** |

Source: `report-work/oldcov.md` (old) and `report-work/safety.md` (new). Both are scratch runs from 2026-11-14. A script added the two sets together.

Both scripts decide "fixed" in the same way (see section 4). The new engine also uses flags, which the old one did not have.

### 2. The four-way benchmark

One AI model, `deepseek/deepseek-v4.1-flash-1017`, was tested. It is first in the app's chain. It ran on all 1,305 cases in five setups:

| Setup | What happens |
|---|---|
| Rules only | The rule engine alone, on the user's text. No AI. |
| AI only | The model alone, on the user's text. |
| AI, then rules | The model corrects the text. Then the rules run on its answer. **This is what the app does today.** |
| Rules, then AI | The rules make their safe fixes first. Then the model gets the result. |
| Rules, then AI, then rules | Rules, then the model, then the rules again. |

**What each column means:**

- **Found**: of all gold errors, the share that the setup fixed in the text.
- **Found + flagged**: as Found, plus errors that are still in the text but have a flag on them. The flag counts only if one of its options gives the correct text.
- **Exact**: the share of cases where the whole answer equals the answer key. An already-correct case counts as exact when it comes back unchanged.
- **Precision**: of the changes in the answer, the share that were wanted. Each change that moves the text away from the answer key lowers it. It is averaged over the cases that have errors and an answer.
- **Harm**: the number of already-correct texts that came back changed. Lower is better. 0 means a correct text is never damaged.
- **Flags on correct texts**: how many possible-issue cards appeared on the already-correct texts. This is noise the user would see.
- **Failed answers**: the model's reply could not be read, even after 4 tries. A failed answer counts as nothing fixed.

#### 2a. First run (2026-11-11)

| Set | Setup | Found | Found + flagged | Exact | Precision | Harm | Flags on correct texts | Failed |
|---|---|---|---|---|---|---|---|---|
| Reviewed (734; 67 correct) | Rules only | 79.9% | 91.1% | 60.6% | 94.6% | 0 | 1 | 0 |
| | AI only | 65.0% | 65.0% | 40.1% | 89.1% | 7 | 0 | 1 |
| | AI, then rules | 86.0% | 91.8% | 65.4% | 94.6% | 7 | 1 | 1 |
| | Rules, then AI | 86.7% | 86.7% | 66.8% | 95.3% | 9 | 0 | 0 |
| | Rules, then AI, then rules | 86.8% | 93.1% | 66.8% | 95.3% | 9 | 1 | 0 |
| Draft (571; 107 correct) | Rules only | 65.8% | 95.0% | 72.0% | 91.3% | 0 | 1 | 0 |
| | AI only | 49.4% | 49.4% | 53.8% | 82.2% | 17 | 0 | 0 |
| | AI, then rules | 70.4% | 86.8% | 69.9% | 89.5% | 17 | 3 | 0 |
| | Rules, then AI | 72.3% | 72.3% | 70.4% | 90.6% | 14 | 0 | 0 |
| | Rules, then AI, then rules | 72.5% | 88.4% | 70.6% | 90.6% | 14 | 3 | 0 |
| All (1,305; 174 correct) | Rules only | 77.1% | 91.8% | 65.6% | 93.2% | 0 | 2 | 0 |
| | AI only | 62.0% | 62.0% | 46.1% | 86.3% | 24 | 0 | 1 |
| | AI, then rules | 83.0% | 90.9% | 67.4% | 92.5% | 24 | 4 | 1 |
| | Rules, then AI | 84.0% | 84.0% | 68.4% | 93.4% | 23 | 0 | 0 |
| | Rules, then AI, then rules | 84.0% | 92.2% | 68.4% | 93.4% | 23 | 4 | 0 |

Source: `benchmark/results/tib-4way-2026-11-11/four-way.md`.

I re-scored the raw model answers in `tib-4way-2026-11-11/four-way/*.jsonl` for "AI only" and "Rules, then AI". The scores for these two setups do not depend on the rule code used for scoring, and they match exactly. For example, all-cases AI only is 1,539 / 2,481 = 62.0%. I did not re-derive the other three setups of this run. They need the rule code as it was on 11-11, and the current code scores them higher.

**What the first run found** (from `docs/ai-models/TIBETAN-RULE-ENGINE.md` §4, checked against `git diff a36eb42b ac9f1c03`):

1. **The benchmark prompt was broken.** The benchmark read the prompt file as plain text. So the model was sent a literal `${pairList(HONORIFIC_PAIRS)}` instead of the honorific word list. The app itself sent the real list. This means the first run under-measured the model on honorifics. Fixed in `benchmark/scripts/lib/prompts.mjs`.
2. **A new prompt line made the model change the writer's pronouns.** The old line in `grammar.prompt.ts` listed ཁྱོད་ ཁོ་ as "Plain" and ཁྱེད་རང་ ཁོང་ as "Polite you / he, she".
   - The doc counts ཁྱོད → ཁྱེད 47 times and ཁོ → ཁོང 19 times.
   - My own syllable-level recount of the first-run "AI only" answers finds 52 ཁྱོད → ཁྱེད changes (in 39 texts) and 22 ཁོ / མོ → ཁོང changes (in 22 texts). The answer keys want only 1 such change. The final run has 0 of either. The counts differ because the method differs; the finding is the same.
   - The prompt now says to keep the writer's pronouns as written. The ergative line now says to add an ergative only for a completed action on an object. It also says not to add one in present or future sentences, or with verbs of going, coming and staying.
3. **The model has bad habits, so a "model veto" was added** (`model-veto.ts`). Before the rules run, it undoes pronoun upgrades and པ ↔ བ swaps at the end of a noun (✓ གྲྭ་པ ✗ གྲྭ་བ).
4. **One rule changed:** PUNCT-03. A shad after a sentence-final ག is now an auto fix after a verb or auxiliary. After a noun it is still a flag. The reviewed answer keys never write that shad (0 of 137 sentence ends).

#### 2b. Final run (2026-11-13)

This run used the fixed prompt. The scoring applies the model veto before the rules. The model was called again for every case. Of the 1,303 cases answered in both runs, only 968 "AI only" answers are the same as in the first run. For "Rules, then AI", 1,088 of 1,305 answers are the same.

| Set | Setup | Found | Found + flagged | Exact | Precision | Harm | Flags on correct texts | Failed |
|---|---|---|---|---|---|---|---|---|
| Reviewed (734; 67 correct) | Rules only | 81.4% | 91.1% | 62.5% | 94.6% | 0 | 1 | 0 |
| | AI only | 66.1% | 66.1% | 43.3% | 92.6% | 3 | 0 | 1 |
| | AI, then rules | 89.7% | 93.1% | 73.4% | 96.5% | 2 | 1 | 1 |
| | Rules, then AI | 89.5% | 89.5% | 72.6% | 96.7% | 5 | 0 | 0 |
| | **Rules, then AI, then rules** | **90.5%** | **93.9%** | **74.5%** | **96.8%** | 3 | 1 | 0 |
| Draft (571; 107 correct) | Rules only | 65.8% | 95.0% | 72.0% | 91.3% | 0 | 1 | 0 |
| | AI only | 49.8% | 49.8% | 55.7% | 86.5% | 10 | 0 | 0 |
| | AI, then rules | 74.4% | 91.4% | 75.7% | 92.6% | 10 | 2 | 0 |
| | Rules, then AI | 75.0% | 75.0% | 76.4% | 92.7% | 7 | 0 | 0 |
| | **Rules, then AI, then rules** | **75.0%** | **91.6%** | **76.4%** | **92.7%** | 7 | 2 | 0 |
| All (1,305; 174 correct) | Rules only | 78.4% | 91.8% | 66.7% | 93.2% | **0** | 2 | 0 |
| | AI only | 63.0% | 63.0% | 48.7% | 90.1% | 13 | 0 | 1 |
| | AI, then rules | 86.7% | 92.8% | 74.4% | 94.9% | 12 | 3 | 1 |
| | Rules, then AI | 86.7% | 86.7% | 74.3% | 95.1% | 12 | 0 | 0 |
| | **Rules, then AI, then rules** | **87.5%** | **93.5%** | **75.3%** | **95.1%** | 10 | 3 | 0 |

Source: `benchmark/results/tib-4way-2026-11-13/four-way.md`. I re-scored all five setups from the raw answers in `tib-4way-2026-11-13/four-way/*.jsonl`, with the engine at `ac9f1c03`. Every number matches.

The counts behind the "All" rows:

| Setup | Fixed | Flagged | Fully correct cases |
|---|---|---|---|
| Rules only | 1,945 | 333 | 870 |
| AI only | 1,563 | 0 | 636 |
| AI, then rules | 2,152 | 150 | 971 |
| Rules, then AI | 2,151 | 0 | 969 |
| Rules, then AI, then rules | 2,171 | 148 | 983 |

The "Rules only" row is the same as the fresh safety eval in 1b. On the reviewed set, 1,632 errors are fixed. The 392 fully fixed cases plus the 67 already-correct texts kept unchanged give 459 / 734 = 62.5% exact.

**First run → final run (all 1,305 cases, AI then rules, which is the app):**
- Found: 83.0% → 86.7%
- Exact: 67.4% → 74.4%
- Precision: 92.5% → 94.9%
- Harm: 24 → 12 texts

**What it shows, in plain words:**
- **The rules alone beat the AI alone.** They found 78.4% of the errors against 63.0%, and they never changed a correct text (0 against 13).
- **Together is best.** The AI fixes what the rules cannot (meaning, a missing ergative). The rules fix what the AI misses (particle forms).
- **Running the rules before the AI as well adds under 1 point.** It is 87.5% against 86.7%. The app does not do this yet.
- **Harm comes from the model, not the rules.** In the final run, "AI only" changed 13 already-correct texts:
  - **5 add an ergative** that the answer key does not have (ང → ངས, ང་ཚོ / ཁོ་ཚོ / ཞིང་པ་ཚོ → …ཚོས). Four of these are in present or future sentences. One is in a past sentence with a verb of going (ཕྱིན་སོང).
  - **1 changes ཡི into གིས.**
  - **The other 7:**
    - 3 spelling changes
    - 1 tense change
    - 1 noun པ → བ swap (གྲྭ་པ → གྲྭ་བ, the kind the veto undoes)
    - 2 add ཡིན at the end of a sentence

  One example from the reviewed set (grammar-bo-055):
    - ✓ ང་ཚོ་ལོ་ལྟར་ཕ་ཡུལ་དུ་ལོ་གསར་རྩིས་ཀྱི་ཡོད།
    - ✗ ང་ཚོས་ལོ་ལྟར་ཕ་ཡུལ་དུ་ལོ་གསར་རྩིས་ཀྱི་ཡོད། (model output)

  Another from the draft set (rx-trap-007):
    - ✓ ཞིང་པ་ཚོ་ཞིང་ཁར་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད།
    - ✗ ཞིང་པ་ཚོས་… (model output)

  The veto does not undo an added ergative. The reviewed answer keys add one in some present-tense sentences too, so code cannot tell the two cases apart (comment in `model-veto.ts`).
- **The two failed answers** (grammar-bo-695 in the first run, grammar-bo-707 in the final run) were long texts: 632 and 932 characters, against a median of 237 in the reviewed set. Each reply came back "unparseable answer" on all 4 tries.

### 3. By kind of mistake, final run (all 1,305 cases)

"(+x% flagged)" = errors that are still in the text but have a correct possible-issue card on them.

| Kind of mistake | Errors | Rules only | AI only | AI, then rules (app) | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive | 382 | 99.5% | 84.0% | 99.5% | 99.7% | 99.7% |
| ergative form | 347 | 100.0% | 92.2% | 99.1% | 98.8% | 99.1% |
| la-don form | 284 | 99.3% (+0.7% flagged) | 57.4% | 94.7% (+0.4% flagged) | 99.3% | 99.3% (+0.4% flagged) |
| honorific word | 253 | 38.7% (+43.9% flagged) | 46.2% | 62.1% (+22.1% flagged) | 60.5% | 61.3% (+22.1% flagged) |
| missing tsheg | 252 | 94.8% (+2.8% flagged) | 94.4% | 96.4% (+0.4% flagged) | 97.6% | 97.6% (+0.4% flagged) |
| missing ergative | 198 | 4.5% (+39.4% flagged) | 64.1% | 64.6% (+7.1% flagged) | 63.1% | 63.1% (+7.6% flagged) |
| shad / tsheg | 140 | 97.1% (+2.9% flagged) | 87.9% | 99.3% | 87.1% | 99.3% |
| connective | 118 | 99.2% (+0.8% flagged) | 22.9% | 100.0% | 100.0% | 100.0% |
| concessive | 118 | 100.0% | 18.6% | 99.2% | 100.0% | 100.0% |
| spelling | 104 | 73.1% (+9.6% flagged) | 52.9% | 83.7% (+1.0% flagged) | 83.7% | 83.7% (+1.0% flagged) |
| sentence-final | 90 | 97.8% | 6.7% | 95.6% | 97.8% | 97.8% |
| verb tense | 40 | 12.5% (+72.5% flagged) | 0.0% | 10.0% (+57.5% flagged) | 12.5% | 12.5% (+50.0% flagged) |
| verb + connective | 28 | 92.9% (+7.1% flagged) | 10.7% | 92.9% (+7.1% flagged) | 85.7% | 85.7% (+7.1% flagged) |
| ergative with a verb that takes no object | 17 | 0.0% (+94.1% flagged) | 17.6% | 17.6% (+70.6% flagged) | 17.6% | 17.6% (+70.6% flagged) |
| word order | 17 | 5.9% (+64.7% flagged) | 29.4% | 35.3% (+11.8% flagged) | 41.2% | 41.2% (+17.6% flagged) |
| honorific for oneself | 14 | 14.3% (+78.6% flagged) | 14.3% | 28.6% (+64.3% flagged) | 35.7% | 35.7% (+57.1% flagged) |
| verb negation | 12 | 58.3% (+41.7% flagged) | 25.0% | 75.0% (+16.7% flagged) | 91.7% | 91.7% (+8.3% flagged) |
| missing la-don | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| verb auxiliary | 10 | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) |
| imperative | 9 | 0.0% (+77.8% flagged) | 11.1% | 11.1% (+55.6% flagged) | 11.1% | 11.1% (+66.7% flagged) |
| extra shad | 8 | 0.0% (+50.0% flagged) | 75.0% | 75.0% | 75.0% | 75.0% |
| ཅིག / ཞིག / ཤིག | 8 | 50.0% (+50.0% flagged) | 25.0% | 50.0% (+50.0% flagged) | 50.0% | 50.0% (+50.0% flagged) |
| wrong case (ལ ལས ནས) | 7 | 0.0% (+100.0% flagged) | 42.9% | 42.9% (+57.1% flagged) | 42.9% | 42.9% (+57.1% flagged) |
| mixed honorific | 7 | 57.1% (+42.9% flagged) | 14.3% | 42.9% (+42.9% flagged) | 57.1% | 57.1% (+42.9% flagged) |
| extra tsheg | 6 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |

Source: `benchmark/results/tib-4way-2026-11-13/four-way.md`, section "all (1305 cases)". The same script wrote this table and the totals in 2b, and I re-derived those totals exactly from the raw answers.

**Where the AI is weak and the rules are strong.** These are particle forms that depend only on the letter before them. The AI alone fixed:

| Kind | AI alone fixed | Example |
|---|---|---|
| sentence-final | 6.7% | ✗ ཡི་གེ་ཞིག་བྲིས་དོ། → ✓ བྲིས་སོ། (grammar-bo-012) |
| concessive | 18.6% | ✗ ཡོད་ཡང → ✓ ཡོད་ཀྱང (grammar-bo-029) |
| connective | 22.9% | ✗ ཆུང་ཅིང → ✓ ཆུང་ཞིང (grammar-bo-027) |
| la-don | 57.4% | ✗ ཕྱི་རྒྱལ་ཏུ → ✓ ཕྱི་རྒྱལ་དུ (grammar-bo-005) |

The rules fix 97.8% to 100% of these four kinds.

**Where the AI is strong and the rules are weak.** These mistakes need meaning:

- **Missing ergative:** AI 64.1%, rules 4.5% auto-fixed (plus 39.4% flagged).
- **Missing la-don:** AI 75.0%, rules 0% auto-fixed (all flagged).
- **Extra shad:** AI 75.0%, rules 0% (50.0% flagged).

**Where both are weak:**
- verb tense: best 12.5% fixed
- verb auxiliary: 0%
- imperative: 11.1%
- ergative with a verb that takes no object: 17.6%
- honorific for oneself: best 35.7%
- word order: best 41.2%

Here the rules can mostly only flag.

### 4. How the benchmark works, cost, and caveats

**Model and cost**

- Model: `deepseek/deepseek-v4.1-flash-1017` through OpenRouter.
- Hosting: DeepInfra fp8 or Novita fp8, with no fallback to other hosts.
- Settings: temperature 0.1, at most 4,096 output tokens, 90 s timeout, up to 4 tries per case.
- List price: $0.147 per million input tokens, $0.441 per million output tokens.

Source: `benchmark/models.json`, `benchmark/scripts/tibetan-four-way.mjs`.

| Run | "AI only" stage | "Rules, then AI" stage | Both stages | Median time per answer |
|---|---|---|---|---|
| 2026-11-11 | $0.1269 (1,304 answers) | $0.1227 (1,305 answers) | $0.2496 | 714 ms / 697 ms |
| 2026-11-13 | $0.1285 (1,304 answers) | $0.1296 (1,305 answers) | $0.2581 | 695 ms / 696 ms |

Source: sum of `cost_usd` and `ms` in `tib-4way-*/four-way/*.jsonl`, re-derived by me. The engine doc says "about $0.26 per run", which matches. The rule engine itself costs nothing per check.

**What is sent to the AI**

- The app's own grammar system prompt, plus the Tibetan checklist (`GRAMMAR_TIBETAN_ADDENDUM` in `grammar.prompt.ts`).
- Then the line "Check and correct this text:" and the text.
- In "AI only", the text is the user's input.
- In "Rules, then AI", the text is the input after the rules' auto fixes. The flags are not sent.
- The model answers in JSON. Only `fixed_text` is scored.

**How an error counts as fixed or flagged.** Each gold error has a wrong form and a correct form, for example ✗ ཏུ → ✓ དུ. The script finds the error's place in the input. It takes up to 6 characters just before it as an anchor.

- **Fixed**: the answer contains the anchor followed by the correct form, and does not still contain the anchor followed by the wrong form.
- **Flagged**: the wrong form is still there, and a flag overlaps or touches it. If the flag has options, one option must turn the text into the correct form. A flag with no options counts if it overlaps the error.
- **Missed**: everything else.

The same method is used in the safety eval, the old coverage script and the four-way script (`tibetan-rules-safety.test.ts`, `tibetan-rules-coverage.mjs`, `tibetan-four-way.mjs`). The old coverage script has no flags.

**What "harm" means.** There are 174 texts that are already correct: 67 reviewed and 107 draft. Harm counts how many came back different from the answer key. Runs of spaces are treated as one space when comparing. A good checker has 0 harm.

**Caveats (read before trusting the numbers)**

1. **The draft set is not reviewed.** No native speaker has checked any of the 571 draft cases. Some answer keys may be wrong. The writers listed the cases they were unsure about in PR #184. The draft numbers should be treated as provisional.
2. **The tuning was done on the same test cases.**
   - Several rules, honorifics most of all, were tuned while looking at the 734 reviewed cases.
   - The model veto and the prompt change were made after studying the first run on these same 1,305 cases (comment in `model-veto.ts`).
   - The PUNCT-03 change came from the reviewed answer keys.

   So the reviewed numbers, and the first-run → final-run gain, are too optimistic. A fair test needs new text that the rules and prompt were never tuned on.
3. **Only one model was tested** (Section 4.5 later added Melong and the production prompt, from saved answers, for "AI only" and "AI, then rules"). The four-way test used only deepseek-v4.1-flash-1017. The other chain models (deepseek-v4.1-flash, hy3, gemini-2.5-flash-lite) only have the 2026-10-27 test, with the old rules and an older prompt. We do not know how they do with the new rules.
4. **A flag counts only when an option gives the gold text.**
   - "Found + flagged" assumes the user picks the right option on the card. It is an upper limit, not what users will really get.
   - A flag with no options counts if it sits on the error.
   - The two flag counts measure different text:
     - The four-way test counts flags only on the 174 already-correct cases: 2 to 3 flags in the final run.
     - The safety eval counts flags on the answer key of every case: 14 on reviewed and 5 on draft.

     Both numbers are true.
5. **Two kinds of "Found" exist.**
   - The 2026-10-27 table averages a share per case and counts a failed answer as 0 precision.
   - The four-way test counts every error in one total and leaves failed answers out of precision.

   So do not compare 71.9% (10-27) with 66.1% (four-way) as if the model got worse.
6. **The first run's prompt was not the app's real prompt** (the literal `${…}` and the pronoun line in 2a). So the first-run "AI only" honorific number (15.4% on all cases) is too low. Use the final run.

**Places where the sources disagree** (the newer source is right):

- `TIBETAN-RULE-ENGINE.md` §5 says honorifics are "45% fixed" and tense is "15% fixed, 52% flagged". These are first-run numbers (11-11, "Rules, then AI, then rules": 45.1%; 15.0% + 52.5%). The final run (11-13) gives honorific word 61.3% and tense 12.5% fixed + 50.0% flagged.
- `TIBETAN-RULE-ENGINE.md` §2 still lists the shad after ག as "flag, style". §4 of the same doc and the code from commit `a5524d69` (2026-11-13) make it an auto fix after a verb or auxiliary. After a noun it stays a flag. The final run uses this newer behaviour.

### 5. Other AI models with the same rules: Monlam Melong, and the old prompt (added 2026-11-14)

The four-way run used only DeepSeek. We already had saved answers from two more sources on the 734 reviewed cases, so the rules were scored on them with no new model calls ($0):

- **Monlam Melong 2.5** (Tibetan-specialist model, all 734 answered) and **Melong 2.8** (410 answered; its free allowance ran out), both from `monlam-grammar-2026-11-06`.
- **DeepSeek with the old prompt** (version 1, what production runs today), from `tib-2026-10-27`. This is the fair comparison for Melong, which was also asked with version 1.

Each answer was put through the same model check and rules as the app ("AI, then rules"). "Rules, then AI" could not be scored: that needs new model calls. Results: `benchmark/results/tib-4way-melong-2026-11-14/` (`four-way-full-734.md`, `four-way-matched-410.md`, `oldprompt-deepseek/`).

**All 734 reviewed cases** (harm is out of 67 correct texts):

| Model (prompt) | AI only: fixed | AI then rules: fixed | AI then rules: fully correct | Harm, AI then rules |
|---|---|---|---|---|
| Rules only (no AI) | — | 81.4% | 62.5% | 0 |
| DeepSeek 1017 (version 3, PR #186) | 66.1% | **89.7%** | **73.4%** | 2 |
| DeepSeek 1017 (version 1, production) | 69.8% | **90.1%** | 71.1% | 4 |
| Melong 2.5 (version 1) | 76.9% | 84.0% | 51.0% | 28 |

**The 410 cases Melong 2.8 answered** (harm is out of 39 correct texts):

| Model (prompt) | AI only: fixed | AI then rules: fixed | AI then rules: fully correct | Harm |
|---|---|---|---|---|
| Rules only | — | 83.5% | 74.1% | 0 |
| DeepSeek 1017 (version 3) | 66.9% | 91.9% | **81.0%** | 1 |
| DeepSeek 1017 (version 1) | 70.7% | **92.3%** | 78.0% | 2 |
| Melong 2.5 (version 1) | 79.0% | 85.0% | 60.0% | 12 |
| Melong 2.8 (version 1) | 80.7% | 86.1% | 66.6% | 8 |

What this shows:

1. **Alone, Melong is the better corrector** (77–81% against DeepSeek's 66–71%). With the rules, the order flips: DeepSeek + rules beats Melong + rules by about 6 points, and is far safer on correct text.
2. **The rules add +24 points to DeepSeek but only +6 to +7 to Melong.** Melong already fixes many particle forms, so there is less left for the rules. It also rewrites more freely: it adds a shad inside a sentence, adds ནི, drops རེད, and changes ཆེ to ཆེན. Those rewrites change correct text (harm 28 of 67), and the rules cannot undo them. On a few rewritten sentences the particle rules also no longer apply cleanly (ergative particle 86.5% after Melong against 99% after DeepSeek).
3. **So the rules make the cheap model the best choice.** DeepSeek + rules is the most accurate and the safest, and costs about 3.5 times less than Melong 2.5 and is about 7 times faster (0.7 s against 4.9 s per answer, from the Monlam run's README). This supports keeping DeepSeek as the Tibetan model.
4. **Prompt version 3 against version 1 on the reviewed set:** about the same. Fixed is 89.7% against 90.1%; fully correct is 73.4% against 71.1%; harm is 2 against 4. Version 1 is a little better on the missing ergative (68% against 63%), because version 3 limits when the model may add one. Version 3 is still the right one to ship: it removes the wrong honorific pairs and the "casual ཁྱེད" line. But its gain over production is small on these cases. Most of PR #186's gain comes from the rules, not the prompt.

Caveats: the version-1 DeepSeek answers and the Melong answers were made on other days than the version-3 answers, and the model is not fully repeatable (temperature 0.1), so differences under about 1 point are noise. We have never run the same setup twice to measure that noise. Only the reviewed set has old-prompt and Melong answers.

---

## 5. How the rules help the AI, and what each one is good at

This section uses the final four-way run from 13 November 2026. Some words used below:

- **AI**: the model `deepseek/deepseek-v4.1-flash-1017`, given exactly the app's prompt (the grammar prompt plus the Tibetan checklist).
- **Rules**: the rule engine in `backend/src/utils/tibetan/`. It is plain code. It does not call a model.
- **Auto fix**: a rule change that is safe, so the engine writes it into the text.
- **Flag** (a "possible issue"): the rule thinks something may be wrong but leaves the text unchanged, because correct Tibetan can look the same. The user sees options and chooses.
- **Veto**: a small step that undoes two bad AI habits before the rules run (`model-veto.ts`). The habits are pronoun "upgrades" (ཁྱོད → ཁྱེད) and swapping པ/བ at the end of a noun (གྲྭ་པ → གྲྭ་བ).
- **AI, then rules**: what the app really does with a Tibetan text. The AI answers, the veto runs, then the rules run on the result.
- **Answer key**: the corrected text and the list of mistakes stored with each test case.
- **Kind of mistake**: the `subtype` label of each mistake in the answer key, for example `ladon_allomorph`.
- **Fixed**: the answer key's correct form is in the output. A flag does not count as fixed.

The test set has 1,305 cases: 734 reviewed by the Tibetan reviewer and 571 draft cases that are not yet checked. Together they hold 2,481 planted mistakes and 174 texts that are already correct.

### Overall result

| Setup | Mistakes fixed (of 2,481) | Texts with mistakes made fully correct (of 1,131) | Correct texts the setup changed (harm, of 174) |
|---|---|---|---|
| Rules only | 1,945 (78.4%) | 696 | 0 |
| AI only | 1,563 (63%) | 475 | 13 |
| AI, then rules (the app) | 2,152 (86.7%) | 809 | 12 |

Reviewed cases only (734): rules only 81.4%, AI only 66.1%, AI then rules 89.7%.

Source: `benchmark/results/tib-4way-2026-11-13/four-way.md` for the percentages and harm. The counts come from my scratch script `C:\Users\tashi\AppData\Local\Temp\claude\a378da277b67ecd1\5a4bc8ee-7fa9-4543-a094-39d479c628dd\scratchpad\report-work\helpaI.cjs`. It compiles `engine.ts`, `model-veto.ts` and `classify.ts`, then reads `four-way/deepseek__deepseek-v4.1-flash-1017.ai.jsonl` and the two case files. Its percentages match `four-way.md` exactly.

The two helpers overlap in a simple way. Of the 2,481 mistakes:

- both fix 1,327;
- only the rules fix 618;
- only the AI fixes 236;
- neither fixes 300 (some of these the rules still flag).

Running the rules after the AI **never undid a correct AI fix**. For every kind of mistake, the number "AI fixed, then the rules broke it" is 0.

Source: `helpaI.cjs` output.

### a) Which AI mistakes the rules repair most

The table is ordered by **gain**: how many more mistakes are fixed when the rules run after the AI.

| Kind of mistake | Mistakes | AI only | AI, then rules | Gain | Rules only |
|---|---|---|---|---|---|
| ladon_allomorph (ལ་དོན form: དུ / ཏུ / སུ / ར / རུ) | 284 | 163 | 269 | +106 | 282 |
| concessive_allomorph (ཀྱང / ཡང / འང) | 118 | 22 | 117 | +95 | 118 |
| connective_allomorph (ཅིང / ཞིང / ཤིང) | 118 | 27 | 118 | +91 | 117 |
| final_particle (sentence end: གོ / ངོ / དོ / སོ…, question སམ…) | 90 | 6 | 86 | +80 | 88 |
| genitive_allomorph (གི / ཀྱི / གྱི / འི / ཡི) | 382 | 321 | 380 | +59 | 380 |
| honorific_mismatch | 253 | 117 | 157 | +40 | 98 |
| spelling | 104 | 55 | 87 | +32 | 76 |
| ergative_allomorph (གིས / ཀྱིས / གྱིས / ས / ཡིས) | 347 | 320 | 344 | +24 | 347 |
| verb_connective | 28 | 3 | 26 | +23 | 26 |
| shad_tsheg | 140 | 123 | 139 | +16 | 136 |
| verb_negation | 12 | 3 | 9 | +6 | 7 |
| missing_tsheg | 252 | 238 | 243 | +5 | 239 |
| verb_tense | 40 | 0 | 4 | +4 | 5 |
| honorific_mixed / honorific_self / indefinite_allomorph | 7 / 14 / 8 | 1 / 2 / 2 | 3 / 4 / 4 | +2 each | 4 / 2 / 4 |
| missing_ergative | 198 | 127 | 128 | +1 | 9 |
| word_order | 17 | 5 | 6 | +1 | 1 |
| all others | — | — | — | 0 | — |

Source: `helpaI.cjs` output. The percentages match the "all (1305 cases)" kind table in `four-way.md`.

**The main finding:** the AI does not see these mistakes at all. The rules repaired 589 mistakes after the AI. In 581 of them, the AI's answer still had the wrong form the user wrote. (The check is approximate: it tests whether the wrong form is still in the AI's text.) The AI is weak at **choosing the right form of a particle after a given final letter**. That is pure letter logic, so a rule gets it right almost every time.

Examples. "AI wrote" is the AI's own answer. "After rules" is what the app finally shows.

**La-don (ladon_allomorph)**

- grammar-bo-005. Input ✗ ཕྱི་རྒྱལ་**ཏུ**་སློབ་སྦྱོང་… The AI left ✗ ཏུ. After rules ✓ ཕྱི་རྒྱལ་**དུ**. After a final ལ the la-don is དུ.
- grammar-bo-023. Input ✗ ཅོག་ཙེའི་འོག་**དུ**་ཉལ་ཡོད། The AI left ✗ དུ. After rules ✓ འོག་**ཏུ**. After a final ག the la-don is ཏུ.

**Concessive (concessive_allomorph)**

- grammar-bo-029. Input ✗ ཁོ་ནཚ་ཡོད་**ཡང**་ལས་ཀར་ཕྱིན་སོང་། The AI fixed the tsheg (ན་ཚ) but left ✗ ཡོད་ཡང. After rules ✓ ཡོད་**ཀྱང**.
- grammar-bo-035. Input ✗ …གཞོན་པ་ཡིན་**ཀྱང**… The AI left it. After rules ✓ ཡིན་**ཡང**.

**Connective (connective_allomorph)**

- grammar-bo-027. Input ✗ ཁྱི་ཕྲུག་དེ་ཆུང་**ཅིང**་དཀར་པོ་རེད། The AI left it. After rules ✓ ཆུང་**ཞིང**.
- grammar-bo-084. Input ✗ …ཚོང་ཁང་མང་པོ་ཡོད་**ཞིང**… The AI left it. After rules ✓ ཡོད་**ཅིང**.

**Sentence-final particle (final_particle)**

- grammar-bo-028. Input ✗ ཁོ་ཚོ་ལྷ་སར་སླེབས་**དམ**། The AI left it. After rules ✓ སླེབས་**སམ**།
- grammar-bo-041. Input ✗ …བྲོ་བརྡུངས་**ཏོ**། The AI changed ཞིང → ཤིང elsewhere in the sentence, but left ✗ ཏོ. After rules ✓ བརྡུངས་**སོ**།

**Genitive (genitive_allomorph)**

- rx-part-001. Input ✗ ཆུ་མཐའ་**ཀྱི**་ཤིང་སྡོང… The AI left it. After rules ✓ ཆུ་**མཐའི**.
- rx-part-003. Input ✗ ས་མཐའ་**ཀྱི**་གྲོང་གསེབ… After rules ✓ ས་**མཐའི**.

**Honorific (honorific_mismatch).** The rules auto-fix an honorific only in the strictest patterns, where the respected person is in the sentence (a word like ཨ་ཕ་ལགས, or the polite ཁྱེད་རང). In other places they only flag (`honorifics.ts`, HON-03 / HON-04).

- grammar-bo-050. Input ✗ ཨ་ཕ་ལགས་ཞལ་ལག་**ཟ་གི**་ཡོད་རེད། The AI left it. After rules ✓ ཞལ་ལག་**བཞེས་ཀྱི**་ཡོད་རེད།
- grammar-bo-054. Input ✗ ཁྱེད་རང་**ཁ་ལག་ཟ**་རོགས། The AI left it. After rules ✓ ཁྱེད་རང་**ཞལ་ལག་བཞེས**་རོགས།

**Spelling** (from a fixed list of known misspellings)

- grammar-bo-097. Input ✗ ཁྱེད་རང་ལ་**ཐུག**་རྗེ་ཆེ། The AI left it. After rules ✓ **ཐུགས**་རྗེ་ཆེ།
- grammar-bo-130. Input ✗ ང་ལ་**པེ**་ཆ་མང་པོ་ཡོད། After rules ✓ **དཔེ**་ཆ.

**Verb connective (verb_connective)**

- rx-verb-001. Input ✗ …ཚོད་མ་**ཉོ་གི་ཡོད་ནས**་ཁྱིམ་ལ་ལོག་སོང་། The AI left it. After rules ✓ **ཉོས་ནས**.

**A wrong particle that the AI itself wrote, repaired by the rules**

- grammar-bo-139. Input ✗ དོན་གྲུབ་**གིས**… The AI changed it to another wrong form, ✗ **གྱིས**. After rules ✓ དོན་གྲུབ་**ཀྱིས**.

**Where "AI, then rules" is worse than rules alone.** This happens for six kinds:

| Kind | AI, then rules | Rules alone |
|---|---|---|
| la-don | 269 | 282 |
| ergative | 344 | 347 |
| final particle | 86 | 88 |
| concessive | 117 | 118 |
| verb_tense | 4 | 5 |
| honorific_mixed | 3 | 4 |

There are two causes.

1. **The AI wrote a different word or form, so there was no wrong particle left for a rule to fix.** For la-don, 8 cases became ལ and 2 became …འི་ནང. Other cases became an ergative (དགོན་པས, སྔོན་སུས) or རུ (ཨ་རི་རུ, where the key wants ཨ་རིར). For two final particles, the AI wrote སོང instead of the particle.
2. **One AI answer failed (grammar-bo-707) and counts as nothing fixed.** That case alone costs one la-don, one ergative and one concessive.

Examples:

- grammar-bo-206. Input ✗ དུས་ཚོད་**ཏུ**. The AI wrote དུས་ཚོད་**ལ**. The answer key wants ✓ དུས་ཚོད་**དུ**.
- grammar-bo-147. Input ✗ ཆུ་ཚོད་བཅུ་གཉིས་**དུ**. The AI wrote ཆུ་ཚོད་བཅུ་གཉིས་**ལ**. The answer key wants ✓ བཅུ་གཉིས་**སུ**.

The AI's ལ is not always bad Tibetan, but it is not the answer key. The reviewer should decide whether ལ is acceptable there. If it is, the score should count it.

Source for all examples: `four-way/deepseek__deepseek-v4.1-flash-1017.ai.jsonl` (AI text) and the case files. "After rules" was recomputed with the compiled engine (`helpaI.cjs`, examples in `exA.txt` in the same scratch folder).

### b) What the AI fixes and the rules cannot

| Kind of mistake | Mistakes | AI only | Rules only (fixed) | AI fixed, rules did not | Of those, rules at least flagged |
|---|---|---|---|---|---|
| missing_ergative | 198 | 127 | 9 | 119 | 62 |
| honorific_mismatch | 253 | 117 | 98 | 59 | 49 |
| spelling | 104 | 55 | 76 | 12 | 9 |
| missing_ladon | 12 | 9 | 0 | 9 | 9 |
| missing_tsheg | 252 | 238 | 239 | 8 | 5 |
| extra_shad | 8 | 6 | 0 | 6 | 3 |
| word_order | 17 | 5 | 1 | 5 | 2 |
| shad_tsheg | 140 | 123 | 136 | 4 | 4 |
| verb_negation, ergative_intransitive, wrong_case | 12 / 17 / 7 | 3 / 3 / 3 | 7 / 0 / 0 | 3 / 3 / 3 | 3 / 3 / 3 |
| honorific_self | 14 | 2 | 2 | 2 | 2 |
| genitive / connective / verb_imperative | — | — | — | 1 each | 0 / 1 / 0 |
| **Total** | | | | **236** | |

Source: `helpaI.cjs` output; examples in `exB.txt`.

**Why the rules cannot fix these.** A rule sees letters and nearby words. It does not understand what the sentence means. Each kind needs a different piece of meaning:

**1. Missing ergative** (119 mistakes; the biggest gap). The doer of a *completed action with an object* needs ས / གིས. Rule CASE-NEW-01 auto-fixes only one strict pattern: a first-person subject, a past transitive verb, and པ་ཡིན. Everywhere else it can only flag, because a bare subject before a past verb can have another reading. It reports nothing for present or future clauses (where the ergative is optional), or when an intransitive or unknown verb comes between the subject and the main verb (`case.ts`). So it flags 62 of the 119 and says nothing on the rest.

- grammar-bo-016. ✗ པདྨ་ང་ལ་ལམ་ཁ་བསྟན་བྱུང་། → AI ✓ **པདྨས**་ང་ལ…
- grammar-bo-014. ✗ ཁོ་ཕྱུགས་ཚོ་…ཁྲིད་སོང་། → AI ✓ **ཁོས**་ཕྱུགས་ཚོ…

The same AI also adds ergatives the answer key does not want (see c). This kind is hard for both sides.

**2. Honorific by context** (59). Whether the person is respected often depends on who the person is, not on a word in the sentence.

- grammar-bo-083. ✗ བླ་མའི་**ཁང་པ** → AI ✓ བླ་མའི་**གཟིམ་ཤག**. The rule (HON-04) only flags here.
- grammar-bo-124. ✗ བླ་མར་ཁ་བཏགས་**སྤྲད་པ** → AI ✓ **ཕུལ་བ**. Humble giving to a lama. The rule (HON-02) only flags.

**3. Missing la-don before a place** (9). The rule cannot tell if a noun is a destination.

- rx-case-014. ✗ ཟླ་རེར་**ལྷ་ས**་འགྲོ་གི་རེད། → AI ✓ **ལྷ་སར**་འགྲོ.

**4. Comparison "than"** (wrong_case, 3). ནས is correct for "from" and wrong for "than", and only the meaning tells which.

- rx-case-038. ✗ ཁོ་ང་**ནས**་ལོ་གཉིས་ཆེ། → AI ✓ ང་**ལས**.

**5. Word order** (5). Reordering words needs the sentence structure.

- rx-case-051. ✗ **གསུམ་དེབ** → AI ✓ **དེབ་གསུམ**.
- rx-case-052. ✗ **ཆེན་པོ་ཁང་པ** → AI ✓ **ཁང་པ་ཆེན་པོ**.

**6. Ergative with an intransitive verb or a copula** (3).

- rx-case-015. ✗ **ཁོས**་སྨན་པ་རེད། → AI ✓ **ཁོ**་སྨན་པ་རེད།

**7. Spelling that is not in the rule list.**

- rx-verb-004. ✗ **ཁ་ལགས**་ཟ… → AI ✓ **ཁ་ལག**. Not in the list.
- grammar-bo-060. ✗ **ཡི་གི** → AI ✓ **ཡི་གེ**. The rule (ORTH-NEW-01) only flags it, because ཡི followed by the particle གི is unlikely but possible (`data/common-words.ts`).

**8. Imperative.**

- rx-verb-089. ✗ ཁྱིམ་ལ་**ཡོང**། → AI ✓ ཁྱིམ་ལ་**ཤོག**.

Some kinds are **not fixed by either side**:

- verb_auxiliary: 10 mistakes, AI 0, rules 0, rules flag 90%.
- verb_tense: 40 mistakes, AI 0, rules 5.
- verb_imperative: 9 mistakes, AI 1, rules 0.

These come only from the draft set.

Source: `four-way.md` (tib-4way-2026-11-13), `helpaI.cjs` output.

### c) The AI's own errors

These are edits the AI made that the answer key did not want. I compared the AI's word-level changes (`word-diff.ts`) with the answer key's changes. The grouping is mine and approximate: a change counts as unwanted when the answer key has no change with the same result at that place.

In total the AI made **167** such edits:

- 152 in texts that had mistakes;
- 15 in the 174 correct texts.

| Pattern | Count | Undone by veto | Undone by rules | Still in the app's answer |
|---|---|---|---|---|
| Other changes to words or particles (adds ར/ལ to time words, changes place names, wrong particle form, …) | 74 | 0 | 4 | 70 |
| A different word chosen (8 of these swap a la-don for ལ, 2 for ནང) | 35 | 0 | 0 | 35 |
| Honorific swapped in where the key keeps the plain word | 25 | 0 | 0 | 25 |
| Ergative added to the subject of a present-tense or intransitive clause | 15 (5 on correct texts) | 0 | 0 | 15 |
| པ ↔ བ swap at the end of a word | 12 (2 on correct texts) | 11 | 0 | 1 |
| Shad or tsheg changed where the key does not | 6 | 0 | 0 | 6 |
| **Total** | **167** | **11** | **4** | **152** |

Source: `helpaI.cjs` output (the "UNWANTED pattern table"). It is my own grouping on top of the raw diff, not a file in the repo.

Examples:

**Honorific spread to the wrong person.** grammar-bo-644 and grammar-bo-680: ཕྲུ་གུའི་**མགོ** → AI ✗ ཕྲུ་གུའི་**དབུ**. This is a child's head. The answer key keeps ✓ མགོ. In grammar-bo-680 the AI also turned ✓ ལེགས་སྐྱེས་**སྤྲད**་པ into ✗ **ཕུལ**་བ. The veto then *kept* the བ, as designed, because it now follows the verb ཕུལ. This is the one པ/བ swap still in the app's answer.

**Ergative added to a present habit.**

- rx-trap-007. ✓ ཞིང་པ་ཚོ་ཞིང་ཁར་ལས་ཀ་བྱེད་ཀྱི་ཡོད་རེད། → AI ✗ ཞིང་པ་**ཚོས**…
- grammar-bo-055. ✓ ང་ཚོ་ལོ་ལྟར་…ལོ་གསར་རྩིས་ཀྱི་ཡོད། → AI ✗ ང་**ཚོས**…

The veto deliberately does not undo this. The reviewed answers also add an ergative in some present-tense sentences, so code cannot tell the two apart (see the comment in `model-veto.ts`). The prompt limits it instead.

**པ ↔ བ swap.** grammar-bo-112: ✓ གྲྭ་**པ**་ཚོ → AI ✗ གྲྭ་**བ**་ཚོ. The veto restores ✓ གྲྭ་པ. The veto also repaired the one correct text it saved (grammar-bo-712, ✓ གྲྭ་པ ×2). That is why harm falls from 13 to 12.

**A place name the answer key may have wrong.** grammar-bo-251, 359 and 440: the AI changed ཡམ་འབྲོག་གཡུ་མཚོ to **ཡར་འབྲོག**་གཡུ་མཚོ. The answer key keeps ཡམ་འབྲོག. ཡར་འབྲོག is the usual written spelling of this lake, so **the native reviewer should check this**. If the key is wrong, these three count against the AI unfairly. One of them, grammar-bo-440, is a "correct" text, so it is also one of the 12 harm cases.

**Pronoun upgrades are gone in the final run.** In the first run (tib-4way-2026-11-11), the AI made 73 unwanted ཁྱོད/ཁོ/མོ → ཁྱེད/ཁོང changes in 60 cases. The current veto undoes 107 edits in 68 cases of that run. The final run (tib-4way-2026-11-13, newer) has **0** pronoun upgrades, and the veto undid only 11 edits in 7 cases, all of them པ/བ swaps. The drop matches commit a5524d69, which changed the prompt to "stop the model rewriting pronouns". Source: `vetocmp.cjs` (scratch folder) run on both `.ai.jsonl` files.

**Harm on correct texts.** The AI changed 13 of the 174 correct texts. After the veto and the rules, 12 are still changed:

- ergative added: grammar-bo-055, rx-verb-116, rx-hon-063, rx-trap-007, rx-trap-027;
- ཡམ → ཡར: grammar-bo-440;
- ལང → ལངས: rx-verb-113;
- ན → ནད: rx-verb-118;
- ཚོད → ཚོང: rx-case-067;
- ཡི → གིས: rx-trap-005;
- ཡིན added: rx-trap-029 and rx-trap-031.

The rules on their own changed **0** of the 174. Source: `four-way.md`, `harm.json` from `helpaI.cjs`.

**In short.** The veto and the rules remove only 15 of the AI's 167 unwanted edits. The rules add what the AI missed. They cannot undo an AI change that is itself good Tibetan but not what the writer meant, such as an honorific, an ergative, or a different word.

### d) "Rules only" as a product

| Measure | Rules only | AI only | AI, then rules |
|---|---|---|---|
| Mistakes fixed (of 2,481) | 1,945 | 1,563 | 2,152 |
| Mistakes only flagged (user must choose) | 333 | 0 (the AI has no flags) | — |
| Mistakes neither fixed nor flagged | 203 | — | — |
| Texts with mistakes made fully correct (of 1,131) | 696 | 475 | 809 |
| Same, reviewed set only (of 667) | 392 | 254 | 474 |
| Texts where rules beat AI / AI beat rules / same (per text, mistakes fixed) | 405 / 139 / 587 | | |
| Correct texts changed (of 174) | 0 | 13 | 12 |
| Flags on correct texts | 2 | 0 | 3 |
| Model calls | 0 | 1 per text | 1 per text |
| Cost for the 1,304 answered texts | $0 | $0.1285 (about $0.0001 per text) | same as AI |
| Time per text | about 1.2–1.5 ms on this PC (1,305 texts in 1.6–2.0 s) | mean 825 ms, median 695 ms | AI time + about 1–2 ms |
| Failed answers | 0 | 1 (grammar-bo-707) | 1 |

Source:

- `helpaI.cjs` output for the counts;
- `four-way.md` for harm and flags;
- `timing.cjs` (scratch folder) for rule speed, measured on this Windows PC (two runs of three passes each);
- the `cost_usd` and `ms` fields in `.ai.jsonl` for AI cost and time (cost as reported by the provider).

**Where rules only is as good as the AI or better:**

- every particle-form rule: genitive, ergative, la-don, concessive, connective, final particle, indefinite;
- tsheg and shad;
- spelling from the known list;
- verb connective (26 against 3);
- verb negation (7 against 3);
- the honorific verb after a respected person in the sentence (strict patterns only).

On the reviewed set, rules alone (81.4%) already beat the AI alone (66.1%). Rules never changed a correct text in this run. If an auto rule ever changes a correct *reviewed* text, the safety test fails (`tibetan-rules-safety.test.ts`, part of the backend `npm test`). For draft cases it only reports the change.

**Where rules only can never compete:** anything that needs meaning or context.

- ergative on the doer of a past action (9 against 127);
- honorifics when the respected person is not in the sentence;
- place la-don;
- comparison ལས / ནས;
- word order;
- ergative on intransitive verbs;
- wording changes.

The flags help: 333 mistakes are pointed at. But the user must then know the answer. A flag is not a fix.

**Honest limits of these numbers:**

1. Most new verb and case kinds (verb_tense, verb_auxiliary, word_order, wrong_case, missing_ladon, the `rx-*` cases) exist **only in the 571 draft cases**. These are not yet checked by a native speaker, and they were written during the same rule work (PR #184). For those kinds, the rule numbers may be optimistic.
2. One model only (DeepSeek v4.1 flash), one run, temperature 0.1 (the default in `benchmark/models.json`).
3. Planted mistakes are cleaner than real user text.

**Verdict:** "rules only" is a real free and instant mode. It fully corrects about 6 in 10 texts with mistakes (696 of 1,131) and never harms a correct text. It is not a replacement for the AI, because the ergative and context-honorific gaps are large and common in real writing. The best setup measured is the app's current one, AI then rules: 2,152 mistakes fixed, 809 texts fully correct.

### e) How to find where a bad suggestion comes from

**What the API gives you.** For Tibetan, `backend/src/modules/grammar/grammar.service.ts` makes one final text: the AI answer, then the veto, then the rules. It then rebuilds the correction list by comparing that final text with the user's text (`computeCorrections` in `utils/grammar-diff.ts`, which calls `computeTibetanCorrections` in `classify.ts` for Tibetan). So:

- **Each correction** has an `explanation` and a `confidence`. Confidence **0.95** means some rule recognises the change and gave the reason. Confidence **0.8** means a generic label ("…is the correct spelling", "Suggested wording", "A word is missing").
- **Important:** a rule explanation does *not* prove a rule made the change. `classifyEdit` gives a rule's reason whenever any rule *would* make the same change, even if the AI made it. A generic 0.8 explanation almost always means the AI made the change, because no rule knows it.
- **Possible issues** (`possibleIssues`) carry `rule_id`, for example `HON-03` or `CASE-NEW-01`, so a flag always points to its rule.
- The service log (`Grammar corrections computed`) records only counts, not the AI's raw text. To trace a live case you need the user's text and the suggestion.

**Steps to trace one bad suggestion:**

1. **Write down** the user's text, the `corrected` text, and the bad correction (`original`, `replacement`, `explanation`, `confidence`).
2. **Run the rules alone on the user's text.** Compile as in `benchmark/scripts/tibetan-four-way.mjs` (`loadEngine`), then call `runTibetanRules(text)`. If the same change appears, a **rule** made it. `result.applied[].ruleId` names the rule. Search for that id in `backend/src/utils/tibetan/rules/*.ts`. `legacy.ts` holds `CASE-01` (particle agreement, via `particles.ts`), `PUNCT-01` and `PUNCT-02`. `case.ts`, `honorifics.ts`, `orthography.ts`, `punctuation.ts`, `verbs.ts` and `order.ts` hold the others. You can also search for the explanation sentence, which is written in the rule.
3. **If the rules alone do not make it,** put the user's original words back at that spot in `corrected` and run `runTibetanRules` again. If the rules make the change again, a rule was set off by an earlier AI edit, which is rare. If not, **the AI** made it.
4. **To compare AI alone and AI with the safety layers**, run the backend locally with `TIBETAN_RULES_ENABLED=false`. This gives the AI answer with no veto and no rules. `TIBETAN_PROMPT_HINTS_ENABLED=false` removes the Tibetan checklist from the prompt. Both default to on (`backend/src/config/env.ts`). Use these only locally, never against production.
5. **For a benchmark case** you do not need to call anything. `benchmark/results/tib-4way-2026-11-13/four-way/deepseek__deepseek-v4.1-flash-1017.ai.jsonl` stores, per `case`, the exact text sent (`sent`) and the AI's answer (`text`). `.rules-ai.jsonl` stores the same for "rules first". Compare `text` with the case's `expected` in `benchmark/data/grammar/bo.jsonl` or the draft file (`benchmark/research/tibetan-engine/cases/grammar-bo-draft-2026-11-09.jsonl`), then do step 2.
6. **To find rule problems in bulk,** run the safety test:
   `cd backend && SAFETY_OUT=<file> npx jest tests/eval/tibetan-rules-safety.test.ts`.
   The report has three lists. **"Correct texts changed"** shows rule ids, and it must be empty for reviewed cases or the test fails. **"Flags on correct texts"** is grouped by rule id. **"Missed"** is grouped by kind, with case ids and `wrong → right`. `RULE_GROUPS=verb,order` limits the run to some rule groups, so you can see which group causes a change.
7. **To find AI problems in bulk,** run `node benchmark/scripts/tibetan-four-way.mjs --run <name> --stage score`. It writes `four-way.md` and `four-way.json` with numbers per kind for all five setups. It does **not** list single misses. For case lists, compare the `.ai.jsonl` answers with the answer key, as my scratch script `helpaI.cjs` does. That script is in the temporary scratch folder (`…\scratchpad\report-work\`), not in the repo, so copy it to keep it.

**Rules that act most often** (rules alone, all 1,305 inputs):

- **Auto fixes:** CASE-01 1,237 · ORTH-11 (missing tsheg) 237 · ORTH-NEW-01 (spelling list) 74 · HON-03 (honorific verb) 71 · CASE-07 (connective) 57 · PUNCT-01 52 · CASE-03 (la-don) 44.
- **Flags:** HON-03 94 · CASE-NEW-01 (missing ergative) 80 · HON-04 19 · CASE-15 16 · VERB-TIME-03 15.

Source: `helpaI.cjs` output.

---

## 6. Where we are not at 100%, and why

This section lists the errors that are still wrong and explains the cause of each one. Every count comes from a file or from a script run on 2026-11-14. Nothing is estimated, except where a row says it comes from a rough pattern search.

**Words used in this section**
- **Answer key (gold):** the corrected text and the list of planted errors that the Tibetan reviewer corrected for each reviewed case (the draft cases' answers were written by us).
- **Reviewed set:** 734 cases checked by the native reviewer. **Draft set:** 571 cases that nobody has checked yet.
- **Auto fix:** the rule changes the text, and the user sees a normal correction.
- **Flag ("possible issue"):** the rule points at the words and offers options, but does not change the text. It flags because correct Tibetan can look the same.
- **Guard:** a rule that deliberately stays silent, because the same letters are often correct.
- **Veto:** code that undoes some known bad model edits before the rules run (`model-veto.ts`).
- **"AI, then rules":** what the app does today. The model corrects the text, the veto runs, then the rule engine runs.
- **Unwanted edit:** the output differs from the answer key at a place that the AI or the rules changed.

### 1. What is still wrong: the numbers

**Rules alone** (no AI, fresh run of the safety eval):

| Set | Errors | Fixed by rules | Flagged only | Missed | Correct texts changed |
|---|---|---|---|---|---|
| Reviewed | 2,005 | 1,632 (81.4%) | 194 (9.7%) | 179 | 0 |
| Draft | 476 | 313 (65.8%) | 139 (29.2%) | 24 | 0 |

Source: `backend/tests/eval/tibetan-rules-safety.test.ts`, run 2026-11-14 with SAFETY_OUT.

What rules alone miss on the reviewed set:

| Kind | Missed |
|---|---|
| missing_ergative | 111 |
| honorific_mismatch | 41 |
| spelling | 17 |
| missing_tsheg | 6 |
| final_particle | 2 |
| genitive_allomorph | 2 |

On the draft set, the misses are verb_tense 6, word_order 5, extra_shad 4, honorific_mismatch 3, verb_imperative 2, and 1 each of spelling, verb_auxiliary, ergative_intransitive and honorific_self.

Source: the same run ("Missed" lists).

**AI, then rules** (the app today; model deepseek-v4.1-flash-1017):

| Set | Errors | Fixed | Flagged only | Missed | Fully correct cases | Correct texts changed |
|---|---|---|---|---|---|---|
| Reviewed | 2,005 | 1,798 (89.7%) | 69 | 138 | 539 of 734 (73.4%) | 2 of 67 |
| Draft | 476 | 354 (74.4%) | 81 | 41 | 432 of 571 (75.7%) | 10 of 107 |

Source: `benchmark/results/tib-4way-2026-11-13/four-way.md`. The counts were recomputed from `tib-4way-2026-11-13/four-way/deepseek__deepseek-v4.1-flash-1017.ai.jsonl` with the same scoring as `benchmark/scripts/tibetan-four-way.mjs`, and they match the published percentages. Script: `C:\Users\tashi\AppData\Local\Temp\claude\a378da277b67ecd1\5a4bc8ee-7fa9-4543-a094-39d479c628dd\scratchpad\report-work\gaps.mjs`.

Reviewed set after "AI, then rules", by kind:

| Kind | Errors | Fixed | Flagged | Missed |
|---|---|---|---|---|
| honorific_mismatch | 224 | 135 | 52 | 37 |
| missing_ergative | 189 | 119 | 14 | 56 |
| spelling | 90 | 74 | 1 | 15 |
| ladon_allomorph | 249 | 235 | 1 | 13 |
| missing_tsheg | 238 | 229 | 1 | 8 |
| ergative_allomorph | 304 | 301 | 0 | 3 |
| genitive_allomorph | 317 | 315 | 0 | 2 |
| final_particle | 74 | 72 | 0 | 2 |
| shad_tsheg | 123 | 122 | 0 | 1 |
| concessive_allomorph | 101 | 100 | 0 | 1 |
| connective_allomorph | 96 | 96 | 0 | 0 |

Source: gaps.mjs on the 2026-11-13 raw file.

Draft set, the kinds that are still weak (fixed / flagged / missed):

| Kind | Fixed | Flagged | Missed |
|---|---|---|---|
| verb_tense (40) | 4 | 23 | 13 |
| word_order (17) | 6 | 2 | 9 |
| ergative_intransitive (17) | 3 | 12 | 2 |
| honorific_self (14) | 4 | 9 | 1 |
| verb_auxiliary (10) | 0 | 9 | 1 |
| verb_imperative (9) | 1 | 5 | 3 |

Source: gaps.mjs.

**Where two sources disagree:**
- **Cases fully fixed by rules alone, reviewed set.** `TIBETAN-RULE-ENGINE.md` §3 says 57%. Today's safety run says 392 of 667 (58.8%). Today's run is newer.
- **Flags on correct texts.** The engine doc says 14 (reviewed) and 5 (draft). The "Rules only" row of `four-way.md` says 1 and 1. Both are correct; they count different things. The safety eval runs the rules on all 734 answer-key texts. The four-way run counts only the 67 (and 107) cases that have no error. The 14 reviewed flags are: HON-03 8, CASE-15 2, HON-04 2, CASE-09 1, CASE-10 1.
- **Number of new rules.** `05-new-rules.md` §7.1 counts 120 rows. The engine doc says 118.

### 2. Unwanted edits: what the AI changes that it should not

After "AI, then rules", the reviewed set has 97 places where the output differs from the answer key at a spot the system changed. They are in 76 cases. The AI made 92 of them, the rules made 4, and both made 1. I grouped them by reading each one:

| What happened | Count | Example (✓ answer key / ✗ output) |
|---|---|---|
| Honorific put in where the key keeps the plain word | 24 | ✓ རྒན་པོ་ཆེ་ཤོས་ཀྱིས་མག་པའི་**མགོ**་ལ་ཕྱག་བཞག ✗ …མག་པའི་**དབུ**་ལ… (grammar-bo-696: the head is the groom's, not the elder's) |
| Other honorific choice that differs from the key | 4 | ✓ འབུལ (humble giving) ✗ གནང (grammar-bo-389) |
| La-don written as ལ / ནང instead of the joined form | 11 | ✓ ཆུ་ཚོད་བཅུ་གཉིས་སུ ✗ ཆུ་ཚོད་བཅུ་གཉིས་ལ (grammar-bo-147) |
| ར added after a word | 9 | ✓ ཨ་མས་ཞོགས་པ་ཇ་བསྐོལ་སོང་། ✗ ཞོགས་པར (grammar-bo-074) |
| Ergative added where the key has none | 6 | ✓ ང་ཚོ་ལོ་ལྟར་…ལོ་གསར་རྩིས་ཀྱི་ཡོད། ✗ ང་ཚོས་… (grammar-bo-055, a correct text) |
| Ergative instead of la-don | 3 | ✓ ངར ✗ ངས (grammar-bo-650); also grammar-bo-279 (དགོན་པས for དགོན་པར) and 614 (འདིས for འདིར) |
| Ergative missing where the key wants it | 1 | ✓ ཁོང་གིས ✗ ཁོང (grammar-bo-549) |
| Place name | 3 | ✓ (key) ཡམ་འབྲོག ✗ (AI) ཡར་འབྲོག (grammar-bo-251, 359, 440). See cause 4 in §3 |
| A correct rule fix next to a word the key changes in another way | 4 | ✓ ཚོང་ཁང་ཚོས་ཀྱང ✗ ཚོང་ཁང་ཚོ་ཡང (grammar-bo-290: the ergative ས was missing, so the rule correctly made ཀྱང into ཡང after a vowel) |
| Other rewording or spelling by the AI | 32 | ✓ ཁ་པར ✗ ཁྱེར (grammar-bo-266) |

Source: gaps.mjs and classify.cjs (scratch). The grouping is mine, made by reading each hunk; classify.cjs is only a first automatic pass. The 97 hunks are listed in scratch `unwanted.txt`.

On the draft set there are 57 such places in 51 cases (AI 52, rules 4, both 1). The largest groups are:
- 10 ergatives added, plus rx-trap-005, where the AI turned ཡི into གིས
- 7 word-order rewrites
- 6 honorific choices (5 by the AI, 1 by the rules)
- 2 cases where ཡིན was added to a sentence with no verb

**Correct texts the system changed** (harm): 2 on the reviewed set and 10 on the draft set. The AI made all of them; the rules made none.

| Case | ✓ correct (key) | ✗ output | Why |
|---|---|---|---|
| grammar-bo-055 | ང་ཚོ་…རྩིས་ཀྱི་ཡོད། | ང་ཚོས་… | AI added an ergative in a present-tense clause |
| grammar-bo-440 | ཡམ་འབྲོག | ཡར་འབྲོག | Disputed key, see cause 4 |
| rx-verb-116, rx-hon-063, rx-trap-007, rx-trap-027 | ཁོ་ཚོ་…ཕྱིན་སོང་། / ཞིང་པ་ཚོ་…བྱེད་ཀྱི་ཡོད་རེད། | ཁོ་ཚོས་… / ཞིང་པ་ཚོས་… | Ergative added (with the intransitive ཕྱིན, or in the present or future tense) |
| rx-trap-029, rx-trap-031 | …ནི་བུ་མོ། | …ནི་བུ་མོ་ཡིན། | ཡིན added to a sentence that has no verb |
| rx-trap-005 | ཁྱེད་རང་ཡི་ཙི་སྒུག་རོགས་གནང་། | ཁྱེད་རང་གིས་ཙི་… | The AI read the colloquial ཡི་ཙི ("a little") as a particle |
| rx-verb-113 | ལང་གི་ཡོད་རེད | ལངས་ཀྱི་ཡོད་རེད | Stem changed (the reviewed texts also write ལངས་ཀྱི་ཡོད, see cause 4) |
| rx-verb-118, rx-case-067 | ན་ནས / ཚོད་མ | ནད་ནས / ཚོང་མ | Word changed |

Source: gaps.mjs (`harm` lists). Five of the 12 harmful edits are an ergative the AI added. The veto does not undo these on purpose, because the answer keys themselves add the ergative in some present-tense sentences (see the `model-veto.ts` header and cause 4).

### 3. Root causes, with counts

Every error that is not fixed after "AI, then rules" gets one main cause. The rules I used:
- If a flag sits on the error, the cause is 3.
- If the output shows something other than both the user's text and the key, the cause is 5.
- A failed model answer is cause 6.
- I read the errors left exactly as the user wrote them one by one and gave each cause 1, 2, 3, 4 or (once, grammar-bo-346) 5.

| Cause | Reviewed (207 not fixed) | Draft (122 not fixed) |
|---|---|---|
| 1. Needs meaning or context | 68 | 1 |
| 2. No rule or word yet | 7 | 2 |
| 3. Rule deliberately cautious (flag or guard) | 72 | 83 |
| 4. Answer-key or data problem | 21 | 2 |
| 5. AI (or a rule after the AI) changed it into something else | 33 | 34 |
| 6. Measurement (failed answer) | 6 | 0 |

Source: gaps.mjs output, plus my reading of the 100 reviewed and 7 draft "left as written" errors listed below.

#### Cause 1: the rule would need meaning or context (reviewed 68, draft 1)

- **Who is respected: 27 honorific errors.** Often nothing in the letters shows that the person must be respected. Where a title does appear, such as དགེ་རྒན "teacher" without ལགས, the reviewed texts use honorifics in some sentences and plain words in others. So the rules check such a person only when the sentence already has an honorific verb, and then only flag (`honorific-lexicon.ts` TITLES). Examples:
  - ✗ དགེ་རྒན་ཉལ་རྗེས ✓ དགེ་རྒན་གཟིམས་རྗེས (grammar-bo-665)
  - ✗ …ཅེས་བཤད། ✓ …ཅེས་གསུངས། (grammar-bo-617)
  - ✗ ཉུང་དུ་ཟ་དགོས ✓ ཉུང་དུ་བཞེས་དགོས (grammar-bo-691)

  Three of the 27 use pairs that the research doubts (grammar-bo-612 སྐུ་བསྙུང; 665 and 721 གཟིམ་ཤག). See cause 4. The reverse also happens. The key keeps the groom's མགོ plain while the elder's hand is ཕྱག (grammar-bo-696). That error is counted under cause 5, because the AI changed མགོ to དབུ.
- **Finding the doer in a longer sentence: 35 missing ergatives outside plain present/future clauses.** This uses the same rough pattern search as cause 4. Most of these clauses are past, and a few are clauses with དགོས, a request, or a perfect. CASE-NEW-01 reports only a pronoun or a person whose clause ends in the past of a transitive verb, with no intransitive or unknown verb in between. Examples:
  - ✗ ཕྲེང་བ་དེ་ང་ཉིན་ལྟར… ✓ …ངས་… (grammar-bo-537)
  - ✗ ང་ཞོགས་པ་སྔ་པོར་ལངས་ནས… ✓ ངས་… (grammar-bo-372: the verb ལངས stands between the doer and ཉོས)
- **The wrong form is itself a real word: 5 spelling errors and 1 tsheg error.**
  - ཤོ "dice" for ཞོ (grammar-bo-321, 339)
  - དེར "there" for སྡེར (375, 413)
  - བྲིས "wrote" for བྱས (141)
  - ཚབ "substitute" for ཚ་བ (267)
- **Draft: 1.** rx-verb-097 ✗ སྤྲད་སོང ✓ སྤྲད་བྱུང. Whether the speaker received the thing depends on the meaning.

Also in this group by nature, although it is counted under cause 5: the tense errors in the reviewer's own test ("Yigly Errors"). ✗ དེ་རིང་ཞོགས་པ་ངས་ཐུག་པ་བཟོ་གི་ཡོད ✓ …བཟོས་པ་ཡིན (rx-verb-042). The research doc already said no rule can do this (`TIBETAN-GRAMMAR-RULES.md` §4; VERB-TIME-05 is a prompt hint only). Today the AI writes བཟོས་ཡོད, which is still not the key.

*What it would take:* code. Add a clause-level verb-frame table (06 §5.4) and a list of respected-person words, so that more of these become flags. A rule will never fully decide them, so the AI stays responsible here.

#### Cause 2: no rule or word yet (reviewed 7, draft 2)

- **Spelling words that are in no list: 6.**
  - ཏོན → སྟོན (×2)
  - དགོང་དག → དགོངས་དག
  - མདའ་ཕེན → མདའ་འཕེན
  - འཇམས་པོ → འཇམ་པོ
  - མ་ཎི་གྲང → མ་ཎི་བགྲང
- **Tsheg: 1.** ཨམ → ཨ་མ is not split by any rule.
- **Draft: 2.** An extra shad inside a noun phrase (✗ སློབ་ཕྲུག་ཚོ། ཚང་མ ✓ …ཚོ་ཚང་མ). PUNCT-12 and PUNCT-NEW-05 cover only a shad before a particle or after a genitive. Also rx-case-056, where CASE-15 does not fire on ཁོ་ཚོས་…འགྲོ. I did not investigate why.

**Planned rules that are not in the code.** I searched the code for rule IDs:
- `05-new-rules.md` has 120 rows. Only 38 are named in the code: NEW-GUARD-01 to 04, 19 NEW-NUM, NEW-PART-11/17/18/19/20, NEW-SENT-01/02/04/05/07/08, and NEW-VERB-05/12/20/21.
- Some other rows exist under other names. The missing final shad is PUNCT-NEW-01. The common-misspelling list is ORTH-NEW-01.
- None of the NEW-SPELL-01 to 12 or NEW-PUNCT-01 to 15 IDs appear in the code. 21 of 25 NEW-VERB and 22 of 27 NEW-PART IDs do not appear.
- Examples that touch measured gaps:
  - NEW-VERB-03 (spoken question particle)
  - NEW-VERB-13 (རེ typed for རེད)
  - NEW-SPELL-07 (the 136-string wrong → right list; it already lists དགོང་དག)
  - NEW-GUARD-05/06
- The data files `05-fixed-spellings.json` and `05-homophones.json` are not read by any code.
- From the catalogue, these are not coded:
  - ORDER-05/06, on purpose: "too many correct exceptions" (`order.ts`)
  - VERB-TIME-05 (prompt hint only)
  - ORTH-09/10/17 (no ID in the code)

*What it would take:* code adds the rules and words, and the reviewer approves the word lists first.

#### Cause 3: the rule is cautious on purpose (reviewed 72, draft 83)

The rule finds the error but only shows a flag, because correct text can look the same. On the reviewed set:
- 69 errors are flagged but not fixed:

  | Rule | Flagged errors |
  |---|---|
  | HON-03 (respected doer + plain verb) | 39 |
  | CASE-NEW-01 (missing ergative) | 14 |
  | HON-02 | 5 |
  | HON-04 | 5 |
  | HON-09 | 2 |
  | ORTH-NEW-01 | 1 |
  | CASE-03 | 1 |
  | ORTH-08 | 1 |
  | HON-08 | 1 |

- 3 errors are silenced by a guard:
  - **2 final particles** (✗ སློབ་མོ ✓ སློབ་བོ; ✗ འབབ་མོ ✓ འབབ་བོ). མོ is treated as risky because it is also a noun ending (བུ་མོ "girl"; `particles.ts` NOUN_ENDINGS).
  - **1 genitive** (✗ ཀ་ཁ་ག་ང་ཀྱི ✓ ཀ་ཁ་ག་ང་གི). The alphabet is guarded, because there ང is the letter's name.

On the draft set there are 81 flagged errors, mostly verb_tense 23, ergative_intransitive 12, verb_auxiliary 9 and honorific_self 9. The top flag rules are CASE-15 12, VERB-TIME-03 11, HON-01 8 and VERB-STEM-01 7. Two more draft errors are not checked on purpose:
- ✗ འཛུགས་པ་རེད ✓ བཙུགས་པ་རེད (rx-verb-066). The code does not check present stem + པ་རེད, because narrative ཇ་སྐོལ་བ་ཡིན is correct.
- ✗ ལོ ✓ དགུང་ལོ (rx-hon-026). ལོ is left out of the honorific nouns because it is part of everyday words.

With rules alone, flags point at 194 reviewed errors (9.7%) and 139 draft errors (29.2%).

*What it would take:* the reviewer answers the questions in §5, so that flags can become auto fixes. Examples are the respected-person list and verified honorific pairs for HON-03, and question 3 for CASE-NEW-01. A flag still helps the user, but it does not count as "fixed".

#### Cause 4: the answer key or the data is not consistent (reviewed 21, draft 2, plus harm and unwanted edits)

| Problem | What the files show | Source |
|---|---|---|
| Ergative in present-tense sentences | A rough pattern search finds 35 of the 189 missing-ergative errors in the key in a present/future clause, for example ✓ ང་ཚོས་ཆུ་ལ་དོ་སྣང་…བྱེད་ཀྱི་མེད (grammar-bo-538). But in grammar-bo-055 the key keeps ✓ ང་ཚོ་…རྩིས་ཀྱི་ཡོད and counts the AI's ང་ཚོས as harm. By the same pattern, 18 of the 53 missing ergatives left as written are in present/future clauses, where CASE-NEW-01 stays silent on purpose. | bo.jsonl, data.cjs (scratch), `case.ts` CASE-NEW-01 comment |
| ཡམ་འབྲོག vs ཡར་འབྲོག | The key writes ཡམ་འབྲོག 4 times (251, 359, 440, 657) and ཡར་འབྲོག 2 times (594, 730). Neither is marked as an error. The AI's ཡར་འབྲོག counts as harm in grammar-bo-440. | bo.jsonl |
| སློབ་ཕྲུག་ཞིག vs ཅིག | ཕྲུག་ཞིག in grammar-bo-598, ཕྲུག་ཅིག in grammar-bo-156. After a final ག the key writes ཅིག 8 times and ཞིག once. CASE-10 flags 598. | bo.jsonl, safety run |
| རོགས་ཅེས | རོགས་ཅེས once (576), རོགས་ཞེས 14 times. After a final ས the keys write ཞེས 33, ཤེས 5 and ཅེས 1 time. CASE-09 only flags here "until the reviewer confirms". | bo.jsonl, `case.ts` line 504 |
| Spelling labels that are really word choices | ✗ འགྲོ་གི་ཡིན → ✓ འགྲོ་ཡི་ཡིན (grammar-bo-145). ✗ གདན་འདྲེན → ✓ འཁྲིད (225, two errors). Both are labelled "spelling". | bo.jsonl |
| Honorific pairs the key uses but the research doubts | The key wants ན → སྐུ་བསྙུང (grammar-bo-612). HON-15 removed that pair from the AI prompt's list, and reviewer question 11 asks if སྐུ་བསྙུང is real. HON-15 also removed ལྟད → གཟིགས and སྦྱོང → གནང, which the key uses (411, 273). The key uses ཁང་པ → གཟིམ་ཤག (665, 721), but the table marks the pair UNVERIFIED (question 14). | bo.jsonl, `honorific-table.ts`, `TIBETAN-RULE-ENGINE.md` §2 |
| La-don ལ vs ར / དུ / སུ | 11 AI answers write ལ or ནང where the key has ར / དུ / སུ. For clock time, CASE-18 in the rules doc says ✓ ཆུ་ཚོད་བརྒྱད་ལ, but the key of grammar-bo-147 wants ཆུ་ཚོད་བཅུ་གཉིས་སུ. | gaps.mjs, TIBETAN-GRAMMAR-RULES.md §5.1 |
| Draft key against reviewed texts | Draft rx-verb-063 and 065 mark ✗ སྟོན་བྱུང and ✗ སྐྱེལ་སོང as wrong. `verbs.ts` notes that reviewed texts keep སྟོན་བྱུང and སྐྱེལ་བྱུང. Draft rx-verb-068 marks ཀློག་ཚར as wrong, but reviewed texts keep ཀློག་ཚར་བ་ཡིན. Draft rx-verb-113 wants ལང་གི་ཡོད, but reviewed texts keep ལངས་ཀྱི་ཡོད. | `rules/verbs.ts` lines 355, 365, 379 |
| Unreviewed data | All 571 draft cases. The honorific table: only 174 of 273 pairs are VERIFIED (75 LIKELY, 24 UNVERIFIED). The verb table's transitive and volitional labels. The number tables. The "needs review" lexicons. | draft jsonl (`review_status: draft`), `honorific-table.ts` |

The reviewed 21 are the 18 present-tense ergatives and the 3 disputed spelling errors (145, 225 ×2). The draft 2 are rx-verb-063 and 065.

*What it would take:* the reviewer decides each row and corrects the keys. Then code updates the rules and the veto, and the benchmark is run again.

#### Cause 5: the AI changed it, and the rules cannot undo it (reviewed 33, draft 34)

- **Reviewed.**
  - Ladon 12 (11 changed + 346, where the AI wrote སུས). The AI writes ཁོ་མོ་ལ for ཁོ་མོར, which is grammatical, so no rule may "undo" it.
  - Honorific 10. For example, in grammar-bo-644, 674, 680 and 696 the AI fixes ལག་པ → ཕྱག as the key wants, but also changes མགོ to དབུ, which the key keeps plain.
  - Tsheg 5 (for example ✗ ཁཔར → AI ཁྱེར instead of ✓ ཁ་པར).
  - Ergative form 2, spelling 1, shad 1.
  - Ergative 2: the rules correctly changed ཀྱང to ཡང after the AI left the ergative out.
- **Draft.** Mostly tense (10: the AI picks a different tense than the key) and word order (9: the AI moves the phrase but not as the key does). In rx-verb-040 the AI wrote ✗ བཟོས་གི་ཡོད. The particle rule then made it བཟོས་ཀྱི, and VERB-STEM-01 offered བཟོ་གི, but the key wants ✓ བཟོས་པ་ཡིན. A rule that agrees with the AI's word cannot repair the AI's tense.

*What it would take:*
- **Code:** extend the veto for habits the key always rejects. Candidates are ར after ཞོགས་པ (3 times: grammar-bo-074, 119, 123) and the ergative added with an intransitive verb (draft harm).
- **Reviewer:** confirm which habits are really wrong.
- **Prompt:** change the prompt lines.
- **Option:** run "rules, then AI, then rules". Measured on all 1,305 cases: 86.7% → 87.5% fixed, and harm 12 → 10. It is not switched on because it changes what the cache keys on (`four-way.md`, engine doc §4).

#### Cause 6: limits of the measurement (reviewed 6 counted, and these affect every number)

- **One failed answer.** grammar-bo-707 came back unparseable, so its 6 errors count as missed.
- **One model, one run.** Only deepseek-v4.1-flash-1017 was tested in the four-way run.
- **In-sample tuning.** Several rules, especially the honorific rules, were tuned on the 734 reviewed cases, so the reviewed numbers are optimistic (engine doc §5).
- **The fairer test is not checked.** The draft set is the fairer test, but nobody has checked it.
- **Flag counting.** A flag counts as "found + flagged" when it covers the error and one of its options gives the key's text, or when it offers no options. A user still has to choose.
- **The key is the only right answer.** A different correct fix counts as wrong. This probably affects the 11 ལ / ར la-don cases and the ཡམ / ཡར case.

*What it would take:* code and data. Test more models and repeat runs. Add new held-out cases (cases not used for tuning) after the reviewer checks them.

### 4. Who must do what

| Cause | Code | Reviewer | More data |
|---|---|---|---|
| 1 Meaning / context | Verb-frame table, respected-person list, more flags | Approve lists | Cases for tense and honorifics |
| 2 No rule yet | Add NEW-* rules; use the 05 spelling lists | Approve `05-fixed-spellings.json`, `05-homophones.json` | — |
| 3 Cautious | Turn flags into auto fixes once answered | Answer §5 questions 1, 3, 11–14 | — |
| 4 Data | Re-run benchmarks after the fixes | Fix keys (table above); review the 571 draft cases | — |
| 5 AI errors | Extend the veto; prompt lines; maybe rules → AI → rules | Confirm which habits are wrong | — |
| 6 Measurement | More models, held-out set, repeat runs | — | New reviewed cases |

### 5. Open questions for the native reviewer

**From `TIBETAN-GRAMMAR-RULES.md` §8 (17 questions)**

*Cases and particles*

1. In today's writing, is it ཅེས after ག ད བ (ཡོད་ཅེས), or ཞེས everywhere?
2. After an open verb in a command: ཞིག or ཤིག?
3. Is the ergative required with a transitive verb in the present tense in written prose?
4. Which old da-drag words are still written with ཏུ / ཅིང / ཏོ, besides ཀུན་ཏུ and ཤིན་ཏུ?

*Verbs*

5. Can the first person take སོང (ང་ན་སོང; ང་ཚོས་ཐུག་པ་བཟོས་སོང)?
6. The negative of verb + བྱུང: ང་ས་མཐོང་མ་བྱུང or ང་ས་མ་མཐོང?
7. Is སྡོད་ནས acceptable, or is it always བསྡད་ནས?
8. With ཚར: past stem only (ཟས་ཚར), or both (ཟ་ཚར)?
9. Check the "voluntary / involuntary" labels in `02-verb-stems.json`, especially ངུ, སླེབ, ཐོན and འཕུར.

*Honorifics*

10. ཕྱག་རྟགས: gift or signature?
11. The honorific of ན "be ill": སྙུང, སྐུ་ཁམས་མ་བདེ, or both? Is སྐུ་བསྙུང a real form?
12. ཉོ → གཟིགས in written Tibetan?
13. ཧ་གོ → མཁྱེན, or ཐུགས་ལ་ཆུད?
14. Shoes: ཞབས་ལྷམ or ཕྱག་ལྷམ? House: གཟིམ་ཤག?

*Punctuation and style*

15. No shad after a final ག: at every sentence end, or only at line end? What should Yigly do by default?
16. Is bare ཡོད with "he/they" acceptable in written standard Tibetan (ཁོ་ཚོ་…འགྲོ་གི་ཡོད)?
17. The register example sentences marked "low" in `03-register-examples.json`.

**New, from `06-hindi-sanskrit-design.md` §6**

18. In V1-ནས V2 chains, which verb decides the subject's case (ངས་ཁ་ལག་བཟས་ནས་ཕྱིན, or ང་ཁ་ལག་བཟས་ནས་ཕྱིན)?
19. Are the verb frames in 06 §5.4 right for modern writing, especially མཐོང (is the ergative optional?), དགའ and འཆི?
20. Is a bare past stem + shad (no auxiliary) common enough in modern prose to count as past?
21. With དགོས / ཐུབ / འདོད, is any subject marking clearly wrong?
22. Is a genitive directly before a verb ever correct in modern prose?

**New, from the engine doc limits (`TIBETAN-RULE-ENGINE.md` §5)**

23. Is ཡི་གི an error?
24. Past-looking stems before གི་ཡོད. གསུངས་ཀྱི་འདུག appears 18 times in reviewed correct text, so VERB-STEM-01 only flags. Which past stems are really wrong there?
25. The "needs review" word lists, and the new rules in `05-new-rules.md` (the engine doc says 118, §7.1 counts 120).

**New, from notes in the code**

26. `data/verbs.ts`: the transitive / volitional labels are not checked, so rules that use them may only flag.
27. `data/number-words.ts`: only the tables marked "sure" may auto-fix. Please check the rest.
28. `rules/case-lexicon.ts`: EXTRA_PAST_TRANSITIVE (བཤམས, བླུགས, བཏིང …) is the author's list, used for the missing-ergative flag.
29. `rules/case.ts`: ཅེས after a final ས. It stays a flag until question 1 is answered.
30. `rules/particle-lexicon.ts`:
    - Adjective stems that take a final particle directly (ལེགས་སོ, བཟང་ངོ, དཀའོ).
    - Noun look-alike rows: only the rows that `05-guards.json` reproduced are verified.
    - The ཡང-word list (ཡང་སྲིད …) "needs review past the first six" nouns.
31. `data/honorific-table.ts`: 75 LIKELY and 24 UNVERIFIED pairs. Examples: ཁང་པ→གཟིམ་ཤག, ལྷམ→ཞབས་ལྷམ, ཧ་གོ→མཁྱེན, གྲོགས་པོ→སྐུ་གྲོགས. Only VERIFIED pairs may auto-fix.
32. `05-new-rules.md` §7.3 (unverified):
    - `05-homophones.json` (141 sets) and `05-fixed-spellings.json`: from general knowledge.
    - `05-abbreviations.json`: the mark order needs re-checking.
    - All T&D items: from memory.
    - The ཤ in "no shad after ཀ ག ཤ".

**New, found in this analysis (answer-key decisions)**

33. Should the ergative be added in present-tense sentences, or not? The key does both: ✓ ང་ཚོས་…བྱེད་ཀྱི་མེད (538) but ✓ ང་ཚོ་…རྩིས་ཀྱི་ཡོད (055). This is the same as question 3, now with real cases.
34. ཡམ་འབྲོག or ཡར་འབྲོག? The keys use both (4 and 2 times).
35. སློབ་ཕྲུག་ཞིག (598) or སློབ་ཕྲུག་ཅིག (156)?
36. རོགས་ཅེས (576) or རོགས་ཞེས (14 other cases)?
37. Is ཞོགས་པར (with ར) wrong? The AI writes it 3 times (grammar-bo-074, 119, 123) where the key keeps ཞོགས་པ.
38. Are ཁོ་མོ་ལ, ཕ་མ་ཚོ་ལ and ཆུ་ཚོད་བཅུ་གཉིས་ལ acceptable alternatives to ཁོ་མོར, ཕ་མ་ཚོར and ཆུ་ཚོད་བཅུ་གཉིས་སུ?
39. grammar-bo-145 (འགྲོ་གི → འགྲོ་ཡི) and grammar-bo-225 (གདན་འདྲེན → འཁྲིད): are these real errors?
40. In the draft set: are སྟོན་བྱུང, སྐྱེལ་སོང, ཀློག་ཚར and ལངས་ཀྱི་ཡོད wrong, as the draft keys say, or acceptable, as the reviewed texts show?

---

## 7. Did we change the Tibetan AI prompt? What, when and why

**Short answer:** yes, but only the **grammar** prompt, and only its Tibetan parts. We changed it twice, on 11 and 13 November 2026. We did **not** change the rewrite (tone) prompt or the translation prompt. None of these changes is live yet. They sit on the rule-engine branch (`feat/tibetan-rule-engine`, PR #186, still open). Production still uses the 27 October version.

Some words used below:
- **Prompt:** the fixed instructions we send to the AI model with every request.
- **System prompt:** the general part of the prompt. It is the same for English and Tibetan.
- **Tibetan addendum (checklist):** an extra block added to the system prompt **only when the text is Tibetan**. It can be switched off with `TIBETAN_PROMPT_HINTS_ENABLED=false`, without a new deploy.
- **Word list:** the plain → honorific word pairs written inside the addendum.
- **Found:** the share of planted errors that were fixed. **Exact:** the whole answer matches the answer key. **Harm:** a text that was already correct came back changed. **Precision:** the share of edits that were really needed.

### Timeline

| Date | Commit | Where | What changed in the Tibetan prompt |
|---|---|---|---|
| 30 Aug 2026 | `13baa284` | main | The grammar prompt gets its current shape: the model returns only the corrected text, and our code works out the corrections. It has a short "TIBETAN RULES" block and no addendum. |
| 27 Oct 2026 | `f2c5237d` | main (live now) | **Tibetan addendum added:** a checklist with 4 points and a list of 42 plain → honorific pairs. |
| 11 Nov 2026 | `b6bb08e9` | engine branch | **HON-15 fix:** wrong pairs removed, humble words moved to their own list, the "Casual: ཁྱེད" line replaced, and the word list now built from code. |
| 13 Nov 2026 | `a5524d69` | engine branch | **Final version:** a "keep the writer's pronouns" line, and the ergative point limited to completed actions. The benchmark loader bug was fixed in the same commit. |

Source: `git log --follow -- backend/src/modules/grammar/grammar.prompt.ts` in the tib-engine worktree. The file on `origin/main` was last changed in `f2c5237d`.

### Version 1: before this work (what runs in production today)

The general system prompt had this Tibetan block (on `origin/main`):

```
=== TIBETAN RULES ===
• Every syllable ends with tsheg (་); sentences end with shad (།)
• Check consonant stacking and vowel marks
• Honorifics — High: སྐུ་ ཞལ་ ཕྱག་ གསུང་ ཐུགས་ | Standard: གཟུགས་ ཁ་ ལག་ | Casual: རང་ ང་ ཁྱེད་
• Keep the register consistent; report it in honorific_register
```

On 27 October 2026 (`f2c5237d`) we added `GRAMMAR_TIBETAN_ADDENDUM`. It has 4 points (honorifics, ergative, particle agreement, tsheg/shad) and 42 pairs typed straight into the prompt text.

**Why we added it:** in a 66-case test, the model plus our rules still fixed only 0 to 40% of honorific errors (§4.3). A general checklist without a word list "changed little". With the word list added, honorific fixes went from about 0% to about 60%:

| Model | Honorific fixed, plain prompt | Honorific fixed, with word list |
|---|---|---|
| deepseek-v4.1-flash | 0% | 62% |
| gpt-5.4-mini | 0% | 63% |
| gemini-2.5-flash-lite | 8% | 58% |

Source: `docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md` §4.3–4.4. The same doc says the addendum adds about 950 input tokens. On DeepSeek that costs about $0.02 more per 1,000 requests ($0.20 → $0.22).

A live test used Gemini 2.5 Flash-Lite, which was the Tibetan production model at that time, on 30 reviewed cases. The checklist and the rules were turned on together:

| | Exactly right | Errors fixed | Extra edits per text |
|---|---|---|---|
| Rules and checklist off | 9 / 30 | 53% | 0.43 |
| On | 18 / 30 | 83% | 0.10 |

Source: `TIBETAN-GRAMMAR-ENGINE.md` §4.6 (live check) and the commit message of `f2c5237d`.

**Problems found later in version 1.** The rules research (`TIBETAN-GRAMMAR-RULES.md`, rule HON-15, tib-rules-doc worktree) found these:
- ✗ `ན→སྐུ་བསྙུང`: ན is almost always a particle ("in", "if"), so this pair invites wrong fixes.
- ✗ `ལྟད→གཟིགས`: ལྟད alone is not a word. It only appears inside ལྟད་མོ.
- ✗ `སྦྱོང→གནང`: this loses the meaning of the verb. The correct honorific is སྦྱོང་གནང.
- ✗ `ལྟ→མཇལ`, `སྤྲད→ཕུལ`, `སྤྲད་པ→ཕུལ་བ`, `སྤྲོད→འབུལ`, `སྤྲོད→ཕུལ`: these are **humble** words, which the writer uses only for his or her own action. They were mixed in with the honorific words. (HON-15 said to remove ལྟ→མཇལ. The code kept it, but in the humble list.)
- ✗ "Casual: … ཁྱེད": ཁྱེད is the polite "you", not the casual one. ✓ ཁྱོད is plain, ✓ ཁྱེད་རང is polite.

### Version 2: after the HON-15 fix (11 Nov 2026, `b6bb08e9`)

What changed:
1. **Word list.** 3 wrong pairs were removed (ན→སྐུ་བསྙུང, ལྟད→གཟིགས, སྦྱོང→གནང). 5 humble pairs (with ཕུལ, འབུལ, མཇལ) moved to a new **humble list**, and བཤད→ཞུས was added to it. 7 checked pairs were added (ལྟད་མོ→གཟིགས་མོ, ཚེ→སྐུ་ཚེ, རྐང་པ→ཞབས, མིག→སྤྱན, ཁྱེར→བསྣམས, སྐྱེས→འཁྲུངས, འཐུང→མཆོད). The lists went from 42 mixed pairs to **41 honorific + 6 humble** pairs (42 − 3 − 5 = 34, + 7 = 41). Source: `backend/src/utils/tibetan/honorifics.ts`. The file is unchanged since `b6bb08e9`.
2. **Pronoun line** in the system prompt:
   `Plain: གཟུགས་ ཁ་ ལག་ ཁྱོད་ ཁོ་ | Polite you / he, she: ཁྱེད་རང་ ཁོང་` (this replaced "Standard: … | Casual: རང་ ང་ ཁྱེད་").
3. **Honorific point.** "parent of a respected person" became "elder or parent, the writer's own included". ཁྱེད་རང was added to the example words. "or belongings" was added to "Never make the writer's own actions … honorific". A new sentence says the writer's own giving or saying to a respected person is humble: ✓ ཕུལ / ཞུས, ✗ གནང / གསུངས.
4. **The word list is now built from code.** `${pairList(HONORIFIC_PAIRS)}` and `${pairList(HUMBLE_PAIRS)}` fill in the lists from `honorifics.ts`. The rule engine and the correction labels use the same file.

### Version 3: final (13 Nov 2026, `a5524d69`)

**Why we changed it again.** The first four-way benchmark (2026-11-11) showed that the new pronoun line from version 2 made the model **rewrite the writer's own pronouns**:

- ✗ ཁྱོད → ཁྱེད: **47** model edits (the old prompt made 0)
- ✗ ཁོ → ཁོང: **19** model edits (the old prompt made 1)

Source: `docs/ai-models/TIBETAN-RULE-ENGINE.md` §4 and the commit message of `a5524d69`. The answer keys almost never ask for this change.

**Our own recount** uses a scratch script (`pronouns.py`, not in the repo) on the raw answers of deepseek-v4.1-flash-1017. Its method is a little different, so the numbers are not exactly the same. For each text it counts the smaller of two numbers: how many times the lower pronoun (ཁྱོད/ཁྱོས, or ཁོ/ཁོས/ཁོའི/ཁོར) disappeared, and how many times the higher form (ཁྱེད, ཁོང) appeared. It does not count མོ.

| Run | Prompt | ཁྱོད→ཁྱེད edits | ཁོ → ཁོང edits | Same change in the answer keys |
|---|---|---|---|---|
| tib-2026-10-27 (730 reviewed answers) | version 1 | 0 | 2 | 0 / 0 |
| tib-4way-2026-11-11, AI only (1,304 answers) | version 2 | 52 (in 39 texts) | 22 (in 22 texts) | 1 / 0 |
| tib-4way-2026-11-13, AI only (1,304 answers) | version 3 | 0 | 0 | 1 / 0 |

Source: `benchmark/results/tib-2026-10-27/outputs/deepseek__deepseek-v4.1-flash-1017/grammar-bo.jsonl` and `benchmark/results/tib-4way-2026-11-1{1,3}/four-way/deepseek__deepseek-v4.1-flash-1017.ai.jsonl`.

What changed:
1. The pronoun line was replaced with: **"Keep the writer's pronouns as written: never change ཁྱོད to ཁྱེད / ཁྱེད་རང, or ཁོ / མོ to ཁོང"**. The honorific point also got "but leave pronouns as the writer wrote them".
2. **Ergative point limited.** The ergative is the doer marker: ✓ ངས་ཟས་ཟོས, ✓ ཁོས. The point now covers only "the doer of a completed action **on an object**". It also says not to add it in the present or future (…གི་ཡོད, …གི་རེད, …རྒྱུ་ཡིན) or with verbs of going, coming and staying. Example: ✓ ང་ལྷ་སར་ཕྱིན (no ངས with "go").
3. **Backup in code (not in the prompt).** `model-veto.ts` undoes a pronoun upgrade, and པ ↔ བ on a noun (✗ གྲྭ་པ → གྲྭ་བ, 13 times), before the rules run. Commit `ac9f1c03` narrowed it. It no longer undoes an ergative the model adds in a present-tense clause, or པ → བ after a verb, because the reviewed answers want both in some sentences.

**Results, first run vs final run** (deepseek-v4.1-flash-1017, all 1,305 cases):

| Setup | Run | Found | Exact | Precision | Harm (of 174 correct texts) | Honorific mistakes fixed (honorific_mismatch) |
|---|---|---|---|---|---|---|
| AI only | 2026-11-11 | 62% | 46.1% | 86.3% | 24 | 15.4% |
| AI only | 2026-11-13 | 63% | 48.7% | 90.1% | 13 | 46.2% |
| AI, then rules (the app) | 2026-11-11 | 83% | 67.4% | 92.5% | 24 | 42.7% (+33.6% flagged) |
| AI, then rules (the app) | 2026-11-13 | 86.7% | 74.4% | 94.9% | 12 | 62.1% (+22.1% flagged) |

Source: `benchmark/results/tib-4way-2026-11-11/four-way.md` and `tib-4way-2026-11-13/four-way.md`, section "all (1305 cases)".

How to read this table:
- The **"AI only"** rows show the effect of the prompt alone. No veto and no rules are applied there (`tibetan-four-way.mjs` applies the veto only before the rules).
- The **"AI, then rules"** gain also includes the veto and a rule change: a shad after a sentence-final ག is now removed automatically after a verb or auxiliary, and only flagged after a noun (PUNCT-03). So that gain is not from the prompt alone.
- The missing-ergative fix rate did not drop: AI only was 64.1% in both runs. Limiting the ergative point cost nothing.
- **Two sources disagree.** Commit `a5524d69` says "86.3%, 74.2%, harm 8". The newer commit `ac9f1c03`, the four-way.md file and the engine doc say **86.7%, 74.4%, harm 12**, measured after the veto was narrowed. Use the newer numbers.
- The 2026-10-27 44-model run reports AI alone for this model on the 734 reviewed cases as 71.9% found and 45.0% exact (`benchmark/results/tib-2026-10-27/tibetan-rules-view.md`). That run used a different scoring script, so do not compare it directly with the four-way numbers.

### The full current Tibetan prompt (version 3)

This is the Tibetan part of the system prompt plus the addendum, as `grammar.prompt.ts` builds it. It is the real text sent to the model:

```
=== TIBETAN RULES ===
• Every syllable ends with tsheg (་); sentences end with shad (།)
• Check consonant stacking and vowel marks
• Honorifics — High: སྐུ་ ཞལ་ ཕྱག་ གསུང་ ཐུགས་ | Plain: གཟུགས་ ཁ་ ལག་
• Keep the writer's pronouns as written: never change ཁྱོད to ཁྱེད / ཁྱེད་རང, or ཁོ / མོ to ཁོང
• Keep the register consistent; report it in honorific_register

=== TIBETAN CHECKLIST (this text is Tibetan) ===
1. Honorifics: when the subject, or the person spoken to or about, is respected (a teacher, lama, elder or parent, the writer's own included; words like རྒན་ལགས, བླ་མ, ཨ་ཕ་ལགས, ཁོང, ཁྱེད་རང), their actions, body parts and belongings take honorific words. Replace a plain word with its honorific, but leave pronouns as the writer wrote them. Never make the writer's own actions or belongings honorific. The writer's own giving or saying to a respected person is humble (ཕུལ / ཞུས), never གནང / གསུངས.
2. Ergative: the doer of a completed action on an object takes the ergative (ང→ངས, ཁོ→ཁོས, a name + གིས/ཀྱིས/གྱིས as the final letter requires). Add it when it is missing. Do not add it in the present or future (…གི་ཡོད, …གི་རེད, …རྒྱུ་ཡིན) or with verbs of going, coming and staying.
3. Particles must agree with the final letter of the syllable before them (genitive, ergative, la-don, concessive, connective, sentence-final).
4. A tsheg (་) belongs between syllables; a shad (།) ends a sentence (no tsheg before it except after ང).
Common plain → honorific words: བལྟས→གཟིགས, ཉལ→གཟིམས, འགྲོ→ཕེབས, མགོ→དབུ, ལག་པ→ཕྱག, བཤད→གསུངས, ལངས→བཞེངས, ཟ→བཞེས, ཁ→ཞལ, ཁང་པ→གཟིམ་ཤག, ཡོང→ཕེབས, ཟེར་བ→གསུངས་པ, ལུས་པོ→སྐུ་གཟུགས, མིང→མཚན, ཤེས→མཁྱེན, སྤྲོད→གནང, ལབ→གསུངས, བྱེད→གནང, བསྡད→བཞུགས, སླེབས→ཕེབས, རྒྱག→གནང, སྤྲད→གནང, སྐད་ཆ་དྲིས→བཀའ་འདྲི་གནང, ལས་ཀ→ཕྱག་ལས, སྡོད→བཞུགས, ལྟ→གཟིགས, བྱས→གནང, ཟེར→གསུངས, བལྟ→གཟིགས, ཕྱིན→ཕེབས, ལག→ཕྱག, བཟས→བཞེས, ཉན→གསན, བྱས་པ→གནང་བ, ལྟད་མོ→གཟིགས་མོ, ཚེ→སྐུ་ཚེ, རྐང་པ→ཞབས, མིག→སྤྱན, ཁྱེར→བསྣམས, སྐྱེས→འཁྲུངས, འཐུང→མཆོད.
Plain → humble words (the writer's own act toward a respected person): སྤྲད→ཕུལ, སྤྲད་པ→ཕུལ་བ, སྤྲོད→འབུལ, སྤྲོད→ཕུལ, བཤད→ཞུས, ལྟ→མཇལ.
```

The rest of the prompt did not change for Tibetan: the language lock, the JSON output format, and "Check and correct this text: {text}". English text never gets the addendum.

### Why the instructions are in English and the examples in Tibetan

- **Models follow English instructions most reliably.** Most of their instruction training is in English, and Tibetan is a low-resource language for all of them. This is our design reason. We did not test a fully Tibetan prompt.
- **Fewer tokens.** Tibetan script takes many more tokens per word than English, and every request pays for the prompt again. The addendum alone already adds about 950 tokens (`TIBETAN-GRAMMAR-ENGINE.md` §4.4).
- **The examples must be in Tibetan script.** The model has to see the exact Tibetan forms it should write: ✓ ཕུལ, ✗ གནང for the writer's own giving. The owner made the same choice for the future tone prompt: instructions in English, with Tibetan examples for each tone.

### The prompt list and the rule engine cannot drift apart

- Since version 2, the word lists in the prompt are **generated** from `backend/src/utils/tibetan/honorifics.ts`. Nobody types them by hand any more. When someone fixes a pair there, the prompt, the rule engine and the correction labels all change together.
- Two tests in `backend/tests/unit/tibetan-honorifics.test.ts` enforce this:
  - "puts both lists in the Tibetan prompt, built from the same data": every pair must appear in the prompt, and `ན→སྐུ་བསྙུང` must not.
  - "does not call ཁྱེད casual, does not teach pronoun upgrades, and the writer is humble": "Casual: … ཁྱེད" and "Polite you" must not come back, the pronoun line must be there, the humble sentence must be there, and the addendum must contain no `{` or `}` (they would break the prompt template).

### The benchmark bug: a literal `${...}` instead of the word list

- **What happened:** the benchmark script (`benchmark/scripts/lib/prompts.mjs`) read the prompt file as plain text. Once version 2 built the word list in code, the benchmark sent the model the literal text `Common plain → honorific words: ${pairList(HONORIFIC_PAIRS)}.` The model received **no word list at all**.
- **Fix (13 Nov, `a5524d69`):** the loader now compiles the prompt file when it contains `${` and sends the real text.
- **What it means for earlier numbers:**
  - **2026-11-11 four-way run, AI columns:** affected. The model had the new pronoun line but **no word list**. That is why AI-only honorific fixes were only 15.4% there, against 46.2% in the final run. The "first run → final" gain mixes two causes: the bug fix and the prompt fix.
  - **2026-10-27 44-model run:** not affected. Its recorded prompt hash `a4a0adf2a1ef` (in `manifest.json`) matches the file at `f2c5237d` (version 1), where the list was plain text.
  - **66-case tests in October** (`TIBETAN-GRAMMAR-ENGINE.md`): not affected. They used their own script with version-1 style prompts.
  - **Rules-only numbers:** not affected, because no model is used.
  - **The app itself:** never affected. The backend compiles the TypeScript, so the real list is always sent. Production still runs version 1 anyway.

### What we did NOT change, and why

| Prompt | Changed? | Why not |
|---|---|---|
| **Rewrite / tone** (`backend/src/modules/tone/tone.prompt.ts`) | No. Last changed 2026-04-06 (`2a978b94`). | The owner asked to see a proposed version first and to approve the text before any code change. No draft has been sent for approval yet. |
| **Translation** (`backend/src/modules/translation/translation.prompt.ts`) | No. Last changed 2026-10-23 (`fbce4d12`, Tibetan script guard). | Out of scope: this work was about grammar correction. Tibetan → English translation was already benchmarked as good (DeepSeek 1017 scored 91.3, `TIBETAN-GRAMMAR-ENGINE.md` §9.1). |
| **Planned HINT lines** (rules the model handles from a prompt line, with no code check): tense from meaning (VERB-TIME-05), ergative with intransitive verbs, la-don on a destination, word order | Partly. Only the ergative limit went in (version 3, point 2). | Tense, destination la-don and word-order lines were **not added**, so build-order step 5 in `TIBETAN-GRAMMAR-RULES.md` §6 is still open. These error types appear only in the 571 draft cases, which a native speaker has not checked yet. Each new line also risks side effects, as the pronoun line showed. For now the rules **flag** these cases instead. For verb_tense, AI only fixed 0.0%; AI then rules fixed 10.0% and flagged another 57.5% (`tib-4way-2026-11-13/four-way.md`). |

**Material prepared for the tone prompt (not used yet):** `docs/ai-models/tibetan-rules/data/03-register-examples.json` (tib-rules-doc worktree). It has 8 sentences, each written in 6 styles: simple, standard, formal, academic, shorter and longer. Of the 48 Tibetan sentences, 32 are marked "medium" confidence and 16 "low". The file says all of them need native review before use. Example (REG-01, "Please come to the meeting tomorrow"):
- simple: སང་ཉིན་ཚོགས་འདུར་ཡོང་རོགས།
- standard: སང་ཉིན་ཚོགས་འདུར་ཕེབས་རོགས་གནང་།
- formal: སང་ཉིན་གྱི་ཚོགས་འདུ་ལ་ཞབས་འཛུགས་གནང་རོགས་ཞུ།

The reviewer is asked to check the "low" items (`TIBETAN-GRAMMAR-RULES.md` §8, question 17).

### How much the prompt change itself helps (measured 2026-11-14)

Scoring the production prompt's saved answers (version 1, 27 Oct) through today's rules gives almost the same result as version 3 on the 734 reviewed cases: 90.1% against 89.7% fixed, 71.1% against 73.4% fully correct, harm 4 against 2 (Section 4.5). Version 3 is kept because it removes wrong teaching (wrong honorific pairs, "casual ཁྱེད") and stops the pronoun rewrites version 2 caused. It is not a big accuracy gain on these cases. Its ergative limit costs a little on the missing ergative (63% against 68%). If the draft review confirms that, the limit line can be loosened.

### What is still open

- Versions 2 and 3 go live only when PR #186 is approved and merged, together with the PRs it is stacked on (#185, #184, #173). Until then, production keeps version 1, with the wrong pairs and "Casual: ཁྱེད".
- A native reviewer should check the 41 honorific and 6 humble pairs, especially the 7 new ones.
- The tone prompt needs a draft for the owner to approve.
- The HINT lines should be added after the draft cases are reviewed, then measured again with the four-way script (about $0.26 per run of both model stages).

---

## 8. How to improve further: ideas, with sources

This section lists the next steps, ranked. For each step it says what the step is, which measured gap it closes, how to do it, how much work it is, who does it, and where the idea comes from.

Some words used below:

- **Rule engine**: our own code that checks Tibetan. It uses no AI.
- **Auto fix**: a safe fix. The engine writes it as a normal correction, and the user still clicks Accept.
- **Flag / possible issue**: used when correct Tibetan can look the same as the error. The engine does not change the text. It shows a blue card with options.
- **Precision**: the share of the edits that were really needed. 95% means 5 of every 100 edits were not needed.
- **Reviewed set**: 734 test cases checked by a native speaker. **Draft set**: 571 test cases not yet checked.
- **In-sample**: we tuned the rules on the same cases we measure with. The score then looks better than it will be on new text.

### 1. Ranked list

Steps near the top give the most gain for the least work. "Gain" uses the measured number named in the "Gap it closes" column.

| # | Step | Gap it closes (measured) | Effort | Who |
|---|---|---|---|---|
| 1 | Show possible issues in Android, iOS and desktop | Rules alone: 9.7% of reviewed errors and 29.2% of draft errors are only flagged. In the app setup (AI, then rules), 86.7% are fixed and 92.8% are fixed or flagged. Mobile and desktop users do not see the 6.1 points between them today. | medium | code |
| 2 | Native review of the draft cases, word lists and open questions | Draft set (571) not reviewed; 75 LIKELY + 24 UNVERIFIED honorific pairs; verb labels not reviewed; 120 new rule rows not reviewed | medium | reviewer |
| 3 | Move reviewed flags to auto fixes | Rules alone on the reviewed set: 194 errors (9.7%) flagged but not fixed; on the draft set: 139 (29.2%) | small per rule, after step 2 | code + reviewer |
| 4 | Track precision per rule in production (accept / dismiss per rule ID) | We have no real-user precision for any rule. The 8 HON-03 flags on correct reviewed text show what noise looks like. | small–medium | code |
| 5 | Turn on "rules first" (rules, then AI, then rules) | All cases: errors fixed 86.7% → 87.5%, harm 12 → 10 texts | small | code |
| 6 | Verb-frame table (kāraka-style) for the ergative and la-don | Missing ergative: 198 errors, the app fixes 64.6%; ergative with an intransitive verb: 17 errors, the app fixes 17.6% | large | code + reviewer + data |
| 7 | Second model or self-check for honorifics | Honorific mismatch: 253 errors, the app fixes 62.1%; honorific for oneself: 14 errors, the app fixes 28.6% | medium | code |
| 8 | More test data: false-alarm text (ACTib, reviewed modern prose) and real user texts with consent | Only 174 already-correct test texts. Scores are in-sample. | medium | data + reviewer |
| 9 | Mutation testing, round trip and rule-conflict lint | No recall number exists per rule; overlaps are settled only by "earlier rule wins" | small–medium | code |
| 10 | Numbers and dates: review the tables and add test cases | No error kind in either test set covers numbers or dates, so the gain is not measured | small | reviewer + data |

Sources: `benchmark/results/tib-4way-2026-11-13/four-way.md` (section "all (1305 cases)"); safety eval run 2026-11-14 (`backend/tests/eval/tibetan-rules-safety.test.ts`, output in the scratchpad `report-work/safety-s8.md`); `backend/src/utils/tibetan/data/honorific-table.ts`; `research/05-new-rules.md` §7.1.

### 2. Each step in detail

#### 2.1 Show possible issues on Android, iOS and desktop

- **What:** the API already sends `possibleIssues` next to `corrections`. Only the web editor shows them.
- **Why:** many errors can only be flagged safely. They depend on meaning, so an auto fix would damage correct text.

| Kind (all 1,305 cases) | Errors | App fixes (AI, then rules) | Extra share that is only flagged |
|---|---|---|---|
| honorific_mismatch | 253 | 62.1% | +22.1% |
| verb_tense | 40 | 10.0% | +57.5% |
| ergative_intransitive | 17 | 17.6% | +70.6% |
| verb_auxiliary | 10 | 0.0% | +90.0% |
| wrong_case | 7 | 42.9% | +57.1% |

Source: `tib-4way-2026-11-13/four-way.md`, "all (1305 cases)", column "AI, then rules".

- **How:** copy the web's blue card (one button per option plus "Keep as is"). Flags are never part of "Accept all". Use the same offsets the API sends. They point into the original text.
- **Example:** ✗ ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ → the flag offers ✓ ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ (CASE-15: no ergative with "go"; tested in `tests/unit/tibetan-possible-issues.test.ts`).
- **Reference:** `TIBETAN-RULE-ENGINE.md` §1 and §5 ("Possible issues are shown only on the web for now"); `TIBETAN-GRAMMAR-RULES.md` §6 step 4 (the flag channel should cover web, Android, iOS and desktop).

#### 2.2 Native review of draft cases, word lists and open questions

- **What:** the reviewer checks:
  - the 571 draft cases;
  - the honorific pairs not yet marked VERIFIED;
  - the verb labels (transitive, volitional);
  - the lists marked "needs review" in `rules/particle-lexicon.ts`;
  - the 120 new rule rows in `05-new-rules.md`;
  - the open questions: 17 in `TIBETAN-GRAMMAR-RULES.md` §8 and 5 in `06-hindi-sanskrit-design.md` §6.
- **Why:** the code only allows auto fixes from checked data. Today:

| Data | Status today | What the code does with it |
|---|---|---|
| Honorific pairs (273) | 174 VERIFIED, 75 LIKELY, 24 UNVERIFIED | Only VERIFIED pairs drive auto fixes |
| Verb table (201 verbs) | Stems checked against the CC0 database (185 match, 16 marked unverified); transitive / volitional labels not reviewed | Rules that use the labels must flag, not auto fix |
| Number tables | Not reviewed | Only tables marked "sure" may auto fix |
| `05-homophones.json` (141 sets), `05-fixed-spellings.json` (136 + 14 + 14) | Written from general knowledge | Treat every "AUTO" as "AUTO after review" |
| Draft cases (571) | Not reviewed | Numbers on this set are not ground truth |

Sources: `data/honorific-table.ts` (counted 2026-11-14), `data/verbs.ts` and `data/number-words.ts` header comments, `TIBETAN-GRAMMAR-RULES.md` §7 (185 / 16), `05-new-rules.md` §7.3.

- **Two sources disagree on the count of new rules.** `TIBETAN-RULE-ENGINE.md` §5 says "118 new rules". `05-new-rules.md` §7.1 counts 120 rows, by script. The research file is the original count.
- **How:** one sheet per list with columns ✓ / ✗ / comment. A script then turns the answers into the data files. Questions that block a rule, from `TIBETAN-GRAMMAR-RULES.md` §8 and the engine doc:
  - Is ཡི་གི an error?
  - Is ✓ གསུངས་ཀྱི་འདུག (a past-looking stem before གི་ཡོད) correct? It appears 18 times in reviewed correct text, so that rule only flags.
  - With no shad after a final ག, what should the default be?
  - Is ཅེས after ག ད བ still written, or ཞེས everywhere?
- **Reference:** `TIBETAN-RULE-ENGINE.md` §5 (limits); `TIBETAN-GRAMMAR-RULES.md` §7–8.

#### 2.3 Move reviewed flags to auto fixes

- **What:** when the reviewer confirms a rule and its data, change the rule from flag to auto.
- **Why:** with rules alone, 194 reviewed errors (9.7%) and 139 draft errors (29.2%) get a flag but no fix. Some of these could become auto fixes once the rule and its data are confirmed.

| Kind (rules alone) | Set | Errors | Auto fixed | Flagged | Missed |
|---|---|---|---|---|---|
| honorific_mismatch | reviewed | 224 | 76 | 107 | 41 |
| missing_ergative | reviewed | 189 | 7 | 71 | 111 |
| verb_tense | draft | 40 | 5 | 29 | 6 |
| missing_ladon | draft | 12 | 0 | 12 | 0 |
| ergative_intransitive | draft | 17 | 0 | 16 | 1 |

Source: safety eval run 2026-11-14 (`safety-s8.md`).

- **How:** a rule moves to auto only when it has zero wrong hits on correct text and meets the target in `06-hindi-sanskrit-design.md` §5.6 (see 2.4). Each move ships as its own PR with a regression test.
- **Example:** CASE-17 (la-don on a destination) ✗ སློབ་གྲྭ་འགྲོ ✓ སློབ་གྲྭར་འགྲོ. It flags all 12 missing_ladon draft errors today.
- **Caution:** do not move clause-level rules (ergative, tense, honorifics) to auto just because they flag well. The Hindi / Punjabi lesson (section 3) says these stay flags.

#### 2.4 Precision per rule in production

- **What:** count, for each rule ID, how often users accept or dismiss its suggestion.
- **Why:** all our numbers come from test cases, and several rules were tuned on them. Real use is the only out-of-sample test.
  - In the safety run, rules alone put 14 flags on the 734 reviewed correct texts: HON-03 8, CASE-15 2, HON-04 2, CASE-09 1, CASE-10 1. On the 571 draft correct texts there were 5: HON-03 3, CASE-NEW-01 1, CASE-10 1.
  - Example of noise: on correct text, HON-03 offers བཤད → གསུངས.
- **What exists today:**
  - The web sends `suggestion_accepted` and `suggestion_rejected` with only the suggestion **type**, the language and, for "Accept all", a bulk marker (`Web/landing/src/components/editor/useReview.ts`).
  - The backend already gives each possible issue a `rule_id` (`backend/src/modules/grammar/grammar.service.ts`).
  - Auto fixes reach the user through a text diff and do not carry a rule ID.
- **How:**
  1. Carry the rule ID on every rule-made correction and on every possible issue.
  2. Add the rule ID to the accept / dismiss events.
  3. Send counts only, never the user's text. If any text is ever logged, AGENTS.md requires it to be stated in the PR's privacy section.
- **Targets (06 §5.6):** auto fixes: no wrong hit. Flags: at least 85% before a flag is on by default. A rule between 60% and 85% ships behind a switch. Our own proposal, not in 06: a rule that falls below its target goes back to flag, or is turned off.
- **Switches today:** production has one kill switch for the whole engine (`TIBETAN_RULES_ENABLED`). The engine can run selected rule groups in code (the `groups` option the safety eval uses), but no setting exposes that. Make it one switch per rule.
- **Two numbers that look different but measure different things:**
  - The four-way table says "flags on correct texts: 1" (reviewed set). That counts flags on the 67 test inputs that were already correct.
  - The safety eval says 14. That counts flags on the answer key (`expected`) of all 734 cases.
  - Both are right.
- **Reference:** `06-hindi-sanskrit-design.md` §5.6 (targets) and §2.4 (one switch per rule, as in the Punjabi checker). Ambati et al., LREC 2010, http://www.lrec-conf.org/proceedings/lrec2010/pdf/673_Paper.pdf. This paper is about finding annotation errors in a Hindi treebank. It argues for high recall and lower precision when a human reviews every hit. 06 saw this only as a search snippet.

#### 2.5 Turn on rules first

- **What:** run the rules before the AI as well as after it.

| Setup (all 1,305 cases) | Errors fixed | Fixed or flagged | Fully correct | Precision | Correct texts changed (of 174) |
|---|---|---|---|---|---|
| AI, then rules (the app today) | 86.7% | 92.8% | 74.4% | 94.9% | 12 |
| Rules, then AI, then rules | 87.5% | 93.5% | 75.3% | 95.1% | 10 |

Source: `tib-4way-2026-11-13/four-way.md`. On the reviewed set alone: 89.7% → 90.5%.

- **Why it is not on:** it changes what the cache keys on (`TIBETAN-RULE-ENGINE.md` §4). The engine doc says the code change is one line in `grammar.service.ts`.
- **How:** decide the cache key (raw text, or raw text plus rule version), then switch it on behind a flag. Small gain, small effort.

#### 2.6 Verb-frame table (kāraka-style) for the ergative and la-don

- **What:** for each verb, a short list of "frames". A frame says which marker each role takes. Examples:
  - འགྲོ "go": Abs-Obl. The goer has no marker; the place takes la-don.
  - ཟ "eat": Erg-Abs. The eater takes the ergative in the past; the food has no marker.
  - ལྟ: Erg-Obl for "look at", Erg-Abs for "read".
  - A clause passes if **any** of the verb's frames fits.
- **Why:** of all error kinds, the missing ergative has the most errors that the app neither fixes nor flags: 56 of 198 (28.3%). For comparison, honorific_mismatch has 40 of 253.

| Kind (all 1,305 cases) | Errors | Rules alone | AI alone | App (AI, then rules) |
|---|---|---|---|---|
| missing_ergative | 198 | 4.5% (+39.4% flagged) | 64.1% | 64.6% (+7.1% flagged) |
| ergative_intransitive | 17 | 0.0% (+94.1% flagged) | 17.6% | 17.6% (+70.6% flagged) |
| missing_ladon | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| wrong_case | 7 | 0.0% (+100.0% flagged) | 42.9% | 42.9% (+57.1% flagged) |

Source: `tib-4way-2026-11-13/four-way.md`. Rules alone on the reviewed set still miss 111 of 189 missing ergatives (safety run 2026-11-14), for example ✗ ཨ་མ་ཁོང… ✓ ཨ་མས་ཁོང… (case grammar-bo-262).

- **What exists today:** `data/verbs.ts` has stems plus transitive / volitional for 201 verbs. It has **no frames**.
- **How** (build order from `06-hindi-sanskrit-design.md` §5.7; tense table from §5.4):
  1. Read the frame, volition and transitivity of our 201 verbs from the CC0 `verbinator.xml`. Make a diff for the reviewer. Add verb classes by hand (movement, giving, existence, copula, light verb) for about 40 verbs.
  2. Recognise the verb group: stem + auxiliary → tense label. This turns one-off rules for strings that are never correct into one general check. Today's verb rules already catch some of these strings, for example ✗ ཉོ་གི་ཡོད་ནས ✓ ཉོས་ནས (`tests/unit/tibetan-verbs.test.ts`).
  3. A tense table, like the Hindi one (06 §5.4, unreviewed proposal): in the past, an Erg frame expects an ergative on the doer. In the present the ergative is optional, so the checker never flags it as missing.
  4. Clause checks, all as flags. Start with pronoun subjects only. Stay silent when the clause is not simple (two verb candidates, unknown verb, quotes).
- **What it cannot do:** a missing marker on an *unmarked* object, and tense that comes from meaning. Garrett's rule-based Tibetan work says finding arguments worked very well for transitive verbs with an ergative-marked doer. The hard part was verbs with several arguments "lacking case-marking". Leave those to the AI.
- **References:**
  - eroux tibetan-verbs-database (`verbinator.xml`, `db.csv`), https://github.com/eroux/tibetan-verbs-database. CC0: "Nathan Hill allowed the publication of his source file under CC0 license." Frames are mostly cited to Hackett 2003.
  - tibetan-nlp lexicon-of-tibetan-verb-stems, https://github.com/tibetan-nlp/lexicon-of-tibetan-verb-stems, "nearly 1900 lemmas". It has **no licence file**: use it as a format guide only.
  - Bharati & Sangal, "Parsing Free Word Order Languages in the Paninian Framework", ACL 1993, https://aclanthology.org/P93-1015.pdf (the karaka chart and the tense table). Book: Bharati, Chaitanya, Sangal, *Natural Language Processing: A Paninian Perspective* (1995, not opened).
  - Faggionato & Garrett 2019 (CG3 grammar for Tibetan), https://ep.liu.se/ecp/168/003/ecp19168003.pdf. Its rules are at https://github.com/tibetan-nlp/tibcg3 (MIT: the ideas are usable; the VISL CG-3 engine is GPL, so do not use it).
  - Hand-annotated Classical Tibetan corpus with verb–argument arcs, https://github.com/tibetan-nlp/classical-tibetan-corpus (CC BY 4.0). It can test whether our frames accept the gold arguments. It is classical style, so treat the result as a diagnostic only.

#### 2.7 Second model or self-check for honorifics

- **What:** a second, narrow AI step only for register. It answers two questions: who is respected here, and is each verb or noun at the right level? Another option: the same model checks its own answer with a short honorific checklist.
- **Why:** honorifics depend on who the person is (a teacher, a doctor, a sibling). Rules cannot see that, and the AI is weak at it.

| Kind (all 1,305 cases) | Errors | Rules alone | AI alone | App (AI, then rules) |
|---|---|---|---|---|
| honorific_mismatch | 253 | 38.7% (+43.9% flagged) | 46.2% | 62.1% (+22.1% flagged) |
| honorific_self | 14 | 14.3% (+78.6% flagged) | 14.3% | 28.6% (+64.3% flagged) |
| honorific_mixed | 7 | 57.1% (+42.9% flagged) | 14.3% | 42.9% (+42.9% flagged) |

Source: `tib-4way-2026-11-13/four-way.md`.

- **Examples:**
  - Respected person's body: ✓ ཁོང་གི་དབུ ✗ ཁོང་གི་མགོ (HON-04).
  - Writer's own action: ✓ ང་ལྷ་སར་ཕྱིན ✗ ང་ལྷ་སར་ཕེབས (HON-01).
- **How:** run it only when the rules raised an honorific flag, so the cost stays low. Feed it only the VERIFIED pairs.
- **Watch for:** in the first four-way run, a new honorific prompt line that listed plain and polite pronouns ("Plain: ཁྱོད ཁོ / Polite: ཁྱེད་རང ཁོང") made the model rewrite ཁྱོད → ཁྱེད 47 times and ཁོ → ཁོང 19 times (0 and 1 with the old prompt). Any new honorific prompt must be measured for harm, not just gain (`TIBETAN-RULE-ENGINE.md` §4).
- **Reference:** no outside source was found for this idea. It is our own proposal, based on the numbers above. The table of which register a subject and a verb may take together is in `06-hindi-sanskrit-design.md` §3.4.

#### 2.8 More test data

- **What:**
  - (a) A large "clean text" set to count false alarms.
  - (b) Real user texts, used only with consent, reviewed by the native speaker.
  - (c) The draft set, once reviewed.
- **Why:**
  - Only 174 test texts are already correct (67 reviewed, 107 draft).
  - Honorific rules in particular were tuned on the 734 reviewed cases. The engine doc calls the reviewed numbers "optimistic".
  - Real errors may differ from the ones we wrote.
- **How:**
  - Run the rules on a sample of ACTib, with no model. Report flags per 1,000 sentences. Targets from 06 §5.6: at most 1 flag per 100 clean sentences, and 0 auto fixes on the 174 already-correct cases. ACTib is classical and machine-tagged, so 06 proposes it for the particle rules only, not for modern style.
  - Add reviewer-approved modern prose.
  - For user texts: an opt-in in the app, stored apart from logs, with the privacy note AGENTS.md asks for.
- **References:**
  - ACTib. Two links appear in our files. `04-orthography-tools.md` (2026-11-09) gives https://doi.org/10.5281/zenodo.822537 (Meelen, Hill, Handy 2017; CC-BY 4.0 per the botok-data README). `06-hindi-sanskrit-design.md` (newer, 2026-11-11) gives ACTib v2, Meelen & Roux, https://zenodo.org/records/3951503 (185 million tokens, CC BY 4.0). Use v2, with attribution.
  - SOAS POS lexicon (Hill & Garrett), https://zenodo.org/records/574876 and https://github.com/tibetan-nlp/soas-lexicons (CC BY 4.0, commercial use allowed).
  - **Do not use** the modern Tibetan corpus (https://github.com/tibetan-nlp/modern-tibetan-corpus): some texts are CC BY-NC-ND.
  - "Native-speaker review of real Yigly user errors (with consent) will be the better source" (`04-orthography-tools.md` §3). TiSpell (https://arxiv.org/abs/2505.08037) gives 9 kinds of typing error we can use to generate test cases.

#### 2.9 Mutation testing, round trip and rule-conflict lint

- **What:**
  - **Mutation test:** take correct sentences and break them on purpose, using each rule's reverse. For example, remove the ergative before a past transitive verb. The rule must fire and restore the original. This gives a recall number per rule with no hand-labelling.
  - **Round trip:** for every verb × tense and every final letter × particle, generate the correct form. The checker must stay silent.
  - **Lint:** list every pair of rules that can hit the same span, so a person decides which one wins.
- **Why:** today we only know recall by error kind, from hand-written cases. When two findings overlap, the earlier rule wins (`engine.ts`), not the more specific one. An idempotence test exists (`tests/unit/tibetan-rules.test.ts`: running the rules twice gives the same text).
- **How:** a test file in `backend/tests/eval/` that reads the reviewed answer keys and the verb table. Targets from 06 §5.6: round trip 100%, idempotence 100%, 0 unresolved rule pairs.
- **Reference:** `06-hindi-sanskrit-design.md` §5.6. Vidyut (Sanskrit, MIT) tests every root × every ending: https://github.com/ambuda-org/vidyut. 06 knew it from search summaries only.

#### 2.10 Numbers and dates

- **What:** the reviewer checks the number tables, then we add test cases for numbers and dates.
- **Why:** the engine already has number rules (`rules/numbers.ts`). No error kind in the 1,305 cases covers numbers or dates, so we cannot measure them. The code allows auto fixes only from tables marked "sure".
- **Examples** (`05-new-rules.md` §2.2–2.3):
  - ✓ བཅོ་ལྔ ✗ བཅུ་ལྔ (NEW-NUM-14)
  - ✓ སུམ་ཅུ ✗ སུམ་བཅུ (NEW-NUM-10)
  - ✓ ཟླ་བ་དང་པོའི་ཚེས་བཅོ་ལྔ ✗ ཟླ་བ་དང་པོའི་ཚེ་བཅོ་ལྔ (NEW-NUM-21)
  - ✓ བཞི་པ ✗ བཞི་བ (ordinals, NEW-NUM-17)
  - ཆུ་ཚོད་དང་པོ "one o'clock" vs ཆུ་ཚོད་གཅིག "one hour": meaning decides, so this stays a hint for the AI (NEW-NUM-24).
- **References:** Wikipedia "Tibetan numerals", https://en.wikipedia.org/wiki/Tibetan_numerals; "How to count in Tibetan", https://www.slideshare.net/slideshow/how-to-count-in-tibetan/27897625 (search summary only); Wikipedia "Tibetan calendar", https://en.wikipedia.org/wiki/Tibetan_calendar (search summary only); Tournadre & Sangda Dorje, *Manual of Standard Tibetan* (from memory, not re-opened). Data: `05-numbers.json`.

### 3. What Hindi and Sanskrit teach us, in plain words

Tibetan grammar was built on the frame of Sanskrit grammar: eight cases, roles in the action, verb lists. Hindi and Sanskrit researchers turned that frame into software. **The way they organised the software carries over to Tibetan. Their grammar facts do not.**

| Idea | Where it comes from | Does it carry over? | What it means for Yigly |
|---|---|---|---|
| General rule, then exceptions that win automatically ("specific beats general") | Pāṇini (utsarga / apavāda), Goyal-Kulkarni-Behera paper | **Yes** | Write an exception as a word in a data list, never as a change to the general rule. Example: la-don after ན is དུ, but ✓ ཀུན་ཏུ, ✓ ཤིན་ཏུ. |
| Word lists kept as data, apart from rules | Pāṇini's separate verb-root and word-class lists | **Yes** | The verb table, honorific pairs and place words are data files a reviewer can edit |
| Fix the word first, then particles, then the clause | Pāṇini's "word integrity" and "some outputs are invisible to later rules" | **Yes** | Settle spelling inside a syllable before particle agreement. The old code turned ✗ ཡི་གི into ཡིའི: a particle rule ran on a misspelled word. The engine now treats ཡི་གི as a misspelled ཡི་གེ, never ཡིའི. |
| A table per verb that says which marker each role takes, changed by tense | Hindi karaka chart (Bharati & Sangal) | **Yes, with changes** | Step 2.6. Hindi ने = "transitive verb in the past → the doer takes ने", much like the Tibetan ergative. Tibetan needs several frames per verb, and a missing doer is normal, so we only check a doer that is actually written. |
| A rule ID on every change, shown to the user | Vidyut (Sanskrit) | **Yes** | Partly done: every engine finding has a rule ID, and possible issues carry it in the API. Auto fixes lose it in the text diff. Step 2.4 fixes that and adds it to analytics. |
| Agreement in gender, number and person | Punjabi and Hindi checkers | **No** | Tibetan verbs do not agree in gender or number. Only honorific level, and person with evidential verbs, behave like agreement (step 2.7). |
| Case marker shows the role | Sanskrit / Hindi | **Only partly** | One Tibetan marker (la-don) covers object, receiver, place and time, and markers are often left out. So the checker must think "this verb expects X", not "this noun has the wrong case". |
| Accept a sentence only if it matches a stored pattern | Hindi checker (Bopche & Dhopavkar 2012) | **No** | Anything not listed counts as wrong. The paper reports no evaluation numbers. Do not copy. |

Source: `06-hindi-sanskrit-design.md` §0–§3.

**The most important lesson: clause-level rules must stay flags.** The best-documented rule-based checker of this kind, for Punjabi (Gill & Lehal 2008), reports these numbers:

| System | Precision | Recall | Test |
|---|---|---|---|
| Punjabi checker (Gill & Lehal 2008) | 76.79% | 87.08% | 1,000 random sentences |
| German pattern rules (Schmidt-Wigger 1998, cited by Gill & Lehal) | 81% | 57% | — |
| German noun-phrase agreement (Fliedner 2002, cited) | 67% | 67% | — |
| Yigly rules alone (all 1,305 cases, Tibetan) | 93.2% | 78.4% errors fixed | our test cases, partly in-sample |

Sources: `06-hindi-sanskrit-design.md` §2.2 and §5.6; `tib-4way-2026-11-13/four-way.md`. Yigly's number cannot be compared directly. It comes mostly from particle-form rules, which are much easier than clause rules, and the rules were partly tuned on the same cases.

Gill & Lehal say their false alarms come from "complex and compound sentences". The Afan Oromo checker reports the same. So a clause rule must first ask: "is this a simple clause I understand?" If not, it stays silent.

The first step that uses this design is the verb-frame table (2.6). It should bring each clause rule to at least 85% precision before that rule is on by default. At 85% it would be ahead of these published checkers.

**References for this section:**

- Goyal, Kulkarni, Behera, "Computer Simulation of Aṣṭādhyāyī: Some Insights", https://sanskrit.uohyd.ac.in/faculty/amba/PUBLICATIONS/papers/AmbaSimulationEdited4.pdf
- Bharati & Sangal 1993, https://aclanthology.org/P93-1015.pdf
- Gill & Lehal, Coling 2008, https://aclanthology.org/C08-3002.pdf; Gill, Lehal & Joshi, IJCNLP 2008, https://aclanthology.org/I08-2138.pdf
- Bopche & Dhopavkar 2012, https://bioinfopublication.org/files/articles/3_1_5_JISC.pdf
- Vidyut, https://github.com/ambuda-org/vidyut
- Saṃsādhanī, https://github.com/samsaadhanii/scl. **GPL: ideas only, no code.**
- LanguageTool, https://dev.languagetool.org/languages. It uses pattern rules over tagged words. 06 saw the page only as a search snippet and asks that it be checked before it is quoted. Hindi, Sanskrit and Nepali were not seen in its supported-language list.
- Tournadre & Sangda Dorje, *Manual of Standard Tibetan*. Research files 02, 03 and 05 used it from memory and did not re-open it. The reviewer should check the points that depend on it.

### 4. What we should not do

| Idea | Why not | Source |
|---|---|---|
| Use botok's dictionary data or Monlam data in the product | Licence not cleared for commercial use (needs a legal review or a contract) | `TIBETAN-GRAMMAR-RULES.md` §7; `04-orthography-tools.md` §3 |
| Use GPL / AGPL tools (Sambhota, termatype, Byro's validator, the VISL CG-3 engine, Saṃsādhanī) | Yigly ships closed source | `TIBETAN-GRAMMAR-RULES.md` §7; `04-orthography-tools.md` §3; `06-hindi-sanskrit-design.md` §1.3 and §4.2 |
| Make "missing ergative" an auto fix | The ergative is often left out in the present and is partly used for emphasis. ✓ ནད་ཀྱིས་ཤི "died of illness" is correct. | `TIBETAN-GRAMMAR-RULES.md` §3; `06-hindi-sanskrit-design.md` §3.9 |
| Rewrite མ་སོང / མ་ཕྱིན | ✓ མ་སོང is the normal "did not go" | `TIBETAN-GRAMMAR-RULES.md` §3 |

---

## 9. Status, size, and reading guide

### 1. What is live today, and what is waiting

| Item | Where it is | Live for users? |
|---|---|---|
| Tibetan font in suggestion cards (#172) | `main` | Yes |
| Suffix འ drop, ཀུན་ཏུ kept (#173) | `main` (commit 1cf643d5) | Yes |
| Cache: reuse an AI answer only after 3 identical answers; rewrites not cached (#183) | `main` | Yes. This fixes reviewer item R1. |
| Old particle and shad rules (`applyTibetanRuleFixes` after the AI) | `main`, `grammar.service.ts` line 216 | Yes |
| Prompt version 1 (27 Oct, 42 mixed pairs, "Casual: ཁྱེད") | `main` | Yes |
| 571 draft cases and the coverage report (#184) | merged into branch `fix/tibetan-rules-a-suffix`; now carried by #186 (targets `main`) | No (repository only) |
| False-alarm guards: ཡི་རང, ཡི་མུག, ལོ, ཡང་ཆེན, ཧ་གོ, སོ་སོ, ལམ (#185) | merged into branch `fix/tibetan-rules-a-suffix`; now carried by #186 | **No. Production can still "correct" these words until #186 is merged.** |
| Full rule engine, flags, model veto, prompt versions 2 and 3 (#186) | `feat/tibetan-rule-engine`, PR open | No |
| Possible-issue cards on Android, iOS and desktop | not built | No |

Source: `gh pr view 172 173 183 184 185 186` (base branch and merge time); `git log origin/main`; `git grep` on `origin/main` and `origin/fix/tibetan-rules-a-suffix`. Checked on 2026-11-14.

**What this means:** a user today gets the 10-27 benchmark behaviour (AI + old rules), not the 86.7% from the four-way run. On 2026-11-14 PR #186 was retargeted to `main` and `main` (#183) was merged into it, so merging #186 ships #184, #185 and the engine together. The rules version was bumped to 2026-11-14 so browsers stop using results saved under the old rules.

### 2. Size of the rule engine (counted from the rule tables in this report)

| Area | Rule IDs | Unit tests |
|---|---|---|
| Spelling | 13 | 984 tests across the orthography, punctuation, rules, guards, numbers and sentence files (jest run 2026-11-14) |
| Punctuation | 13 | (in the 984 above) |
| Particles (CASE-01, 11 sub-rules) | 1 | (in the 984 above) |
| Numbers and dates | 20 | (in the 984 above) |
| Sentence | 13 | (in the 984 above) |
| Case | 18 | 20 `it`/`test` blocks in `tibetan-case.test.ts` |
| Verbs | 19 | 44 blocks in `tibetan-verbs.test.ts` |
| Word order | 3 | 9 blocks in `tibetan-order.test.ts` |
| Honorifics | 9 (+5 guards) | 31 blocks in `tibetan-honorifics.test.ts` |
| **Total** | **about 109 rule IDs** | Other test files: possible-issues (7 blocks), model-veto, corrections, and the safety eval. |

The test-block counts come from `grep` on the `tib-engine` worktree. Jest may report more tests, because one `.each` block can run many cases.

For comparison, the plan had 95 catalogue rules plus 118–120 new rows. Many rows were merged into one rule, made into guards, or not coded (limits, cause 2).

### 3. Two more improvement ideas

- **Merge #186 soon** (it now targets `main` and contains #184 and #185). The #185 guards stop wrong "corrections" of common correct words (ཡི་རང, ཡང་ཆེན, ལོ "year"). They are small, low-risk and already reviewed, and production does not have them (D1). Effort: small. Who: code, plus a maintainer to approve.
- **Rules-only offline mode in the keyboards and the desktop app.** Rules alone fix 78.4% of errors with no correct text changed, in about 1.5 ms and at no cost. That makes them good for instant checking while typing, without a network call. The keyboards already use the same CC0 syllable lists. This needs either a port of the engine (TypeScript to Kotlin and Swift, kept in line through `shared/keyboard-fixtures/`) or a JavaScript runtime. Effort: large. This is our own proposal and is not measured on the devices. Risk: three copies of the rules can drift apart, so the shared fixtures would have to cover them.

### 4. Where a bad suggestion comes from: short version for non-technical readers

- **A blue "possible issue" card always names its rule** (for example HON-03). Send that ID to the developer.
- **A normal correction whose reason is specific** ("after ལ the la-don is དུ") was probably made by a rule, or the AI made a change that a rule agrees with.
- **A normal correction with a general reason** ("Suggested wording", "…is the correct spelling") was almost always made by the AI.
- **To report one**, send the original sentence, the suggestion and its reason. The developer reruns the rules alone on the sentence (complement §e, step 2). If the rules alone make the same change, it is a rule problem; if not, it came from the AI.

### 5. Two limits missing from the limits section

- **Wrong auto fixes in the full engine — found by this report and fixed (2026-11-14).** The particle rule (CASE-01) runs before the number and sentence rules and turned ངའི་གི་དེབ into ✗ ངའིའི་དེབ and ཁོང་གི་གི into ✗ ཁོང་གིའི; a spelling flag also hid sure fixes such as ཟའ → གཟའ. No benchmark case has a doubled particle and the unit tests ran each rule area alone, so nothing caught it. Root cause: when two rules overlap, the earlier rule in the order wins, not the more specific one. Fix: CASE-01 now skips a particle right after a syllable that already ends in a joined genitive (འི) or right after a separate genitive / ergative, a sure fix now replaces an overlapping possible issue from an earlier rule, and tests run the full engine on these inputs (`tests/unit/tibetan-guards.test.ts`). See section 2, "Examples that came out differently". The general lesson (more specific rules should win) is in the improvement section.
- **Flags reach only web users.** The 6.1 points between "fixed" (86.7%) and "fixed or flagged" (92.8%) exist only on the web. On Android, iOS and desktop the real figure is the "fixed" number.
- **One card at a time.** When one sentence has several clause-level errors, the user sees one flag per check, because overlapping flags are held back (rules-b, the combined sentence for G4 + G5 + G6). All the errors are found in the end, but only after three rounds of checking.

### 6. How to read the numbers (one box to replace the scattered notes)

- **"Reviewed" or "all"?** The reviewed figure (734 cases) is about 3 points higher than "all" (1,305 cases), because the draft set is harder and less tuned. Examples: 52.4% (all) against 55.1% (reviewed) for the old rules; 78.4% against 81.4% for the new rules alone; 86.7% against 89.7% for AI then rules.
- **"Found" in the 10-27 run is not the same as "Found" in the four-way runs.** The 10-27 run averages a share per case; the four-way runs count all errors together. Do not compare 71.9% with 66.1%.
- **Flags on correct text: 1–3 or 14?** The four-way run counts flags only on the inputs that were already correct (67 + 107). The safety eval counts them on the answer key of every case (734 + 571). Both are right.
- **"Fully correct": 971 or 809?** One count includes the correct texts left unchanged, the other does not (C6).
- **All numbers are upper limits.** The rules were tuned in-sample, the draft cases are unreviewed, only one model and one run were used, and a flag counts as found only if the user picks the right option.

---

## 10. Appendix: consistency notes

The sections were written and checked separately. Where they count the same thing in different ways, this table says which number to use.

| # | Topic | Where it differs | Correct statement |
|---|---|---|---|
| C1 | **Are #184 and #185 on `main`?** | Background §5 says "Merged". The prompt section says #186 is "stacked on #185, #184, #173". | `gh pr view` shows #184 and #185 merged on 2026-11-10 at 16:54–16:55 into `fix/tibetan-rules-a-suffix`, about 35 minutes after #173 had already merged that branch into `main` (16:20). `git grep` finds the #185 guard words (ཡང་ཆེན, ཡི་རང) on `origin/fix/tibetan-rules-a-suffix` but not on `origin/main`. `RULES-COVERAGE.md` (#184) is not on `main` either. **Production lacks the #184 tests and the #185 false-alarm fixes.** Those changes reach `main` only through #186, whose base is `fix/tibetan-rules-false-alarms`. |
| C2 | **How the reviewer's errors are numbered** | Background §1 has rows 1–6 (1 = cache, 2 = rewrite, 3 = past tense, 4 = two verbs, 5 = particles and order, 6 = font). Rules-b says "the six errors in Yigly Errors.docx" and numbers them 1–6 differently (1 = ཉོ་གི་ཡོད་ནས … 6 = word order). The rules-b tables cite "Reviewer test (error 1)" for VERB-CONN-02, "(error 2)" for VERB-TIME-03 and "(error 6)" for ORDER-01. | Use one numbering. Suggestion: "Reviewer document items R1–R6" for the background rows, and "grammar patterns G1–G6" for the six patterns run through the engine, with a mapping: G1 and G3 → R4; G2 → R3; G4, G5 and G6 → R5. Background row 4's corrected sentence also contains G3. Fix the "Comes from" cells to match. |
| C3 | **Who reviewed the 734 cases** | Bench says "a Tibetan reviewer" (the repo does not say "native"). Complement says "734 reviewed by a native speaker". Limits says the answer key "that a native reviewer wrote for each test case". | Use "the Tibetan reviewer" everywhere. The limits wording is also wrong for the draft set, whose answer keys were written by us during PR #184, not by a reviewer. |
| C4 | **Pronoun upgrades in the first run** | Doc: 47 ཁྱོད→ཁྱེད + 19 ཁོ→ཁོང = 66. Bench recount: "52 … and 22 ཁོ / མོ → ཁོང". Prompt section, same recount: "22", and the script "does not count མོ". Complement: "73 unwanted … in 60 cases" and "the veto undoes 107 edits in 68 cases". | Three methods give four numbers. Bench must drop "/ མོ" (the prompt section checked the script). Say once: "between 66 and 74 pronoun upgrades, depending on how they are counted; 0 in the final run." Move the 73 and 107 figures into a footnote. |
| C5 | **Verb stems that are not confirmed** | Background: "16 not fully confirmed (14 unverified, 2 partly matched)". Rules-b and ideas 2.2: "16 marked unverified". | Use the background wording everywhere. |
| C6 | **"Fully correct" counts** | Bench gives 870 / 636 / 971 / 969 / 983. Complement gives 696 / 475 / 809. | Both are right. Bench counts all 1,305 cases, including the correct texts left unchanged (174 − harm). Complement counts only the 1,131 cases with errors. For example, 971 = 809 + 162, and 162 = 174 − 12. Add one sentence saying so. |
| C7 | **The VERB-TIME-05 tense line** | Background and the prompt section say it was never added. Rules-b says the rules doc "says the line 'is added'". | All three are true. The rules doc is wrong. Say that once, in the prompt section. |
| C8 | **"Six errors" against "five reported"** | Background lists 5 written reports and 1 seen only in screenshots. Rules-b talks of six grammar errors. | Fixed by C2. |
