# 05 — New Tibetan rules not yet in the catalogue (research 2026-11-11)

**Scope.** Gaps only. Everything in `TIBETAN-GRAMMAR-RULES.md` (CASE-*, VERB-*, HON-*, ORDER-*, PUNCT-*, ORTH-*),
research files 01–04, the live code (`particles.ts`, `rule-fixes.ts`, `syllables.ts`) and `RULES-COVERAGE.md` was read
first and is not repeated. Where a new rule extends an old one, the old ID is named.

**Status.** Not checked by a native speaker. Nothing in the repository was edited.

**Data files next to this report** (same folder):
`05-guards.json`, `05-particles.json`, `05-numbers.json`, `05-auxiliaries.json`, `05-homophones.json`,
`05-fixed-spellings.json`, `05-legal-stacks.json`, `05-abbreviations.json`.

## How to read the rows

- **Action**: AUTO (normal correction) · FLAG (possible issue with options) · GUARD (stops another rule doing damage) ·
  HINT (prompt line only). The reason after it says what correct text could look the same.
- **Conf.**: high / medium / low = my confidence that the rule is right *and* safe at that action level.
- **Source keys**

| Key | Source | How it was used |
|---|---|---|
| LH | Yangchen Drubpai Dorje, *Legs bshad ljon dbang* (Sum cu pa summary), Lotsawa House: https://www.lotsawahouse.org/tibetan-masters/yangchen-drubpe-dorje/magical-wish-fulfilling-tree | fetched; particle lists, ཅི/ཇི lists, པ/བ, negation position, shad rules |
| DL | Dharma Library Tibetan grammar pages: https://dharmalibrary.uk/tibetan-grammar/fourteen-grammar-particles/ · /reason-indicators/ · /speech-marks/ · /indefinite-articles-and-imperative-markers/ · /restrictive-particles/ | fetched |
| WN | Wikipedia, Tibetan numerals: https://en.wikipedia.org/wiki/Tibetan_numerals | fetched |
| SS | "How to count in Tibetan" (lesson slides): https://www.slideshare.net/slideshow/how-to-count-in-tibetan/27897625 | search summary only (ཅུ / བཅུ rule) |
| WG | Wikipedia, Modern Standard Tibetan grammar: https://en.wikipedia.org/wiki/Modern_Standard_Tibetan_grammar | fetched; pronouns, copulas, ཡོག་རེད, གི་འདུག ~ གིས |
| THL | THL grammar reference (Toronto mirror), "Interrogative Particles": https://nod-subjects.utm.utoronto.ca/features/5283 and /features/5238 | fetched; གས པས ངས are spoken-only, literary uses འམ set, ཨེ before the verb |
| MSU | MSU *Basic Tibetan* open textbook: https://openbooks.lib.msu.edu/basictibetan/ | pages returned 403; only search snippets seen (no པས/གས after a question word; རེད་པས; ཆུ་ཚོད, སྐར་མ) |
| R12 | r12a Tibetan orthography notes: https://r12a.github.io/scripts/tibt/bo.html | fetched; shad, spacing, head marks, brackets, ༵ ༷ ༴ |
| DT | DigitalTibetan formatting rules: https://digitaltibetan.github.io/DigitalTibetan/docs/tibetan_formatting.html | search summary (shad after ཀ ག) |
| BS | BabelStone, Tibetan shorthand contractions: https://babelstone.co.uk/Tibetan/Contractions.html | fetched; 93 pairs in `05-abbreviations.json` |
| CAL | Wikipedia, Tibetan calendar: https://en.wikipedia.org/wiki/Tibetan_calendar | search summary (weekday names) |
| LIVE | The live code in the `tib-false-alarms` worktree, run read-only with ts-node on probe sentences | **verified by running**; see section 0 |
| T&D | Tournadre & Sangda Dorje, *Manual of Standard Tibetan* | **from memory, not re-opened this session** |
| K | General knowledge of written Tibetan (dag yig, textbooks) | **unverified**; needs the reviewer |

---

## 0. Verified false alarms and wrong fixes in the live rule code (LIVE)

Found while testing guard ideas for the new rules. Each line was produced by `applyTibetanRuleFixes()` from
`tib-false-alarms/backend/src/utils/tibetan/rule-fixes.ts` (probe scripts: `scratchpad/probe/probe.ts`, `probe2.ts`).
These are correct inputs that the code changes today. They are the highest-value items in this report.

| # | Correct input | What the code writes | Cause | Proposed guard |
|---|---|---|---|---|
| 1 | ང་ཚོའི་རྒྱལ་ཁབ་ནི་ཀྲུང་གོ། | ཀྲུང་ངོ་། | A noun whose last syllable looks like a sentence-final particle | NEW-GUARD-01 |
| 2 | འདི་ནི་དུས་ཀྱི་འཁོར་ལོ། | འཁོར་རོ། | same (འཁོར་ལོ "wheel") | NEW-GUARD-01 |
| 3 | མོ་ཊའི་ཁ་ལོ། | ཁ་འོ། | same (ཁ་ལོ "steering") | NEW-GUARD-01 |
| 4 | འདི་ངའི་ཡི་དམ། · ཁོང་གི་ཐུགས་དམ། · ཕྱག་དམ། · བཀའ་དམ། | ཡི་འམ། · ཐུགས་སམ། · ཕྱག་གམ། · བཀའ་འམ། | same (…དམ nouns read as question particle) | NEW-GUARD-01 |
| 5 | ང་ལ་བུ་རམ། | བུ་འམ། | same (བུ་རམ "brown sugar") | NEW-GUARD-01 |
| 6 | བྲོ་བ་ཞིམ་པའི་རོ། · ལམ་ཁར་མི་རོ། · ཁ་བ་རོ། · བཟི་རོ། | …འོ། | རོ "taste / corpse" | NEW-GUARD-01 |
| 7 | ཁོང་གི་སོ། · ཁྱི་སོ། · མཆེ་སོ། | …འོ། | སོ "tooth" | NEW-GUARD-01 |
| 8 | ཞལ་ངོ་། · མི་ངོ་། · ལོ་ངོ་། | ཞལ་ལོ། · མི་འོ། · ལོ་འོ། | ངོ "face / side" | NEW-GUARD-01 |
| 9 | ཡ་གི་ཁང་པ་དེ… · མ་གི་ལམ་ཁ། · ག་གི་དེབ་དེ་རེད། · ཕ་གི་ནས་ཡོང་། | ཡའི… · མའི… · གའི… · ཕའི་ནས | ཕ་གི / ཡ་གི / མ་གི / ག་གི are words; གི is not a genitive | NEW-GUARD-02 |
| 10 | ན་རོ་གི་གུ་ཞབས་ཀྱུ། | ན་རོའི་གུ | གི་གུ (name of the vowel sign) | NEW-GUARD-02 |
| 11 | མཆོག་ཡང་སྲིད་རིན་པོ་ཆེ། · མཆོག་ཡང་རྩེ · ཐོག་ཡང་ཐོག · གྲུབ་ཐོབ་ཡང་མེས། · དགེ་བཤེས་ཡང་སྟེང་། · གྲགས་ཡང་སྒོས། | …ཀྱང་སྲིད / ཀྱང་རྩེ / ཀྱང་ཐོག / ཀྱང་མེས / ཀྱང་སྟེང / ཀྱང་སྒོས | ཡང་ as the first syllable of a word after a ག ད བ ས final | NEW-GUARD-03 |
| 12 | བྱ་བ་གྱིས་ཤིག | བྱ་བས་ཤིག | imperative གྱིས "do!" not at the very end (before ཤིག) | NEW-GUARD-04 |
| 13 | (wrong input) རྣམ་ཀྱི་ནང་ནས། · སེམ་ཀྱི་གནས་ལུགས། | རྣམ་གྱི · སེམ་གྱི | the particle was right; the word lost its ས (རྣམས, སེམས). The fix makes it worse | NEW-PART-20 |
| 14 | (wrong input) ཁོ་འགྲོ་གིས་ཡོད། | ཁོ་འགྲོས་ཡོད། | གིས typed for the imperfective གི before an auxiliary; read as an ergative | NEW-VERB-12 |

Not changed (checked, fine): ཕ་གི་མི (by luck: མི is in the auxiliary set), ང་གཅིག་པུ, སུམ་ཅུ་རྩ་གསུམ, ལ་ལ, ན་ན, ཁ་ཅིག,
འབའ་ཞིག, སྐད་ཅིག་མ, ཨ་ནི, ཤཱཀྱ་མུ་ནི, ཇོ་བོ, ལྷ་མོ, གླེགས་བམ (marked risky), ཕྱེད་དོ, མེད་དོ, ཡང་ཅན་མ, ཡང་ཐང.

### NEW-GUARD rules (do these first)

| ID | Rule | ✓ stays | Detect in code | Action | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-GUARD-01 | A sentence-final statement or question particle is only "wrong" when the syllable before it is a verb, auxiliary or adjective stem. After anything else, the last syllable is part of a noun. | ཀྲུང་གོ། འཁོར་ལོ། ཁ་ལོ། ཡི་དམ། ཐུགས་དམ། བུ་རམ། མི་རོ། ཁྱི་སོ། ཞལ་ངོ་། | Two layers. (a) Word list `final_lookalike_words` in `05-guards.json` (prev + last syllable). (b) Stronger: apply the final-particle fix only if `prev` is in the verb table / auxiliary set, or the written particle already has the particle shape after an auxiliary; otherwise mark `risky`. | GUARD. Layer (b) loses some recall on rare verbs; the 86/90 measured hits were almost all after ཡིན ཡོད རེད འགྱུར བྱས ལགས etc., so re-measure. | LIVE | high |
| NEW-GUARD-02 | ཕ་གི "that over there", ཡ་གི "up there", མ་གི "down there", ག་གི "which", and གི་གུ (the vowel sign) are words. | ཕ་གི་ནས · ཡ་གི་ཁང་པ · ག་གི་དེབ · གི་གུ | In `isLexicalException`: `kind==='genitive' && tok==='གི' && ['ཕ','ཡ','མ','ག'].includes(prev)`; and `tok==='གི' && next==='གུ'`. For མ་གི check that the syllable before མ is not ཨ (ཨ་མ་གི → ཨ་མའི is a real fix). | GUARD. Look-alike that stays fixable: ཕ་གི meaning "father's" would be written ཕའི or ཨ་ཕའི; it is rare enough to give up. | LIVE, WG (ཕ་གི distal demonstrative) | high |
| NEW-GUARD-03 | ཡང་ starts many words; it is then not the concessive. | ཡང་སྲིད reincarnation · ཡང་རྩེ peak · ཡང་ཐོག top floor · ཡང་མེས great-grandfather · ཡང་ཚ great-grandchild · ཡང་སྟེང · ཡང་སྒོས · ཡང་སྙིང · ཡང་གསང · ཡང་ཟབ · ཡང་ལྕི · ཡང་སེ · ཡང་ཞུན | Extend the existing `next` list for `tok==='ཡང'` with `yang_word_seconds` in `05-guards.json`. | GUARD. "X also Y" with these second syllables as separate words is rare (སྲིད "possible": དེ་ཡང་སྲིད is after an open syllable, where ཡང is right anyway). | LIVE | high |
| NEW-GUARD-04 | Imperative གྱིས / གིས "do!" is also followed by ཤིག / དང / ཨང, not only by the sentence end. | བྱ་བ་གྱིས་ཤིག · ལེགས་པར་གྱིས་ཤིག | `kind==='ergative' && (atEnd \|\| ['ཤིག','ཅིག','ཞིག','དང','ཨང'].includes(next))` | GUARD | LIVE, DL (imperative + ཤིག) | high |
| NEW-GUARD-05 | Colloquial V + གིས at a sentence end is the contracted གི་འདུག, not an ergative and not an error. | ཁོ་ཡོང་གིས། | already safe (ergative at end is excepted); keep it that way and never "repair" it to གི. | GUARD | WG ("གི་འདུག ~ གིས") | medium |
| NEW-GUARD-06 | ཡོག་རེད is the common spoken spelling of ཡོད་རེད; accept it. Offer ཡོད་རེད only as a style note in formal mode. | ཁོ་ནང་ལ་ཡོག་རེད། | word pair in `05-guards.json` | GUARD (style FLAG in formal mode) | WG | medium |

---

## 1. Particles by traditional category (NEW-PART)

The tradition counts eight suffix-dependent particles (སླར་བསྡུ, ལ་དོན, ཨི་ལྡན = genitive/ergative, རྒྱན་སྡུད, ལྷག་བཅས,
འབྱེད་སྡུད, འབྱུང་ཁུངས, འབོད་སྒྲ) and six free ones (ནི, དང, དེ, གང, བདག་སྒྲ, དགག་སྒྲ) (DL, LH). The first group is built or
catalogued (CASE-01…14) except འབྱུང་ཁུངས and འབོད་སྒྲ, which have no allomorphs. Full table with allomorphs, positions
and look-alike words: `05-particles.json`.

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-PART-01 | འབྱུང་ཁུངས: ནས and ལས never change form and never join. In a "from … to" pair the first is ནས. | ✓ ལྷ་ས་ནས་གཞིས་ཀ་རྩེ་བར་དུ ✗ ལྷ་ས་ལས་གཞིས་ཀ་རྩེ་བར་དུ | `ལས` then, within 6 syllables, `བར` + (`དུ` \| `ལ` \| shad) | FLAG → ནས. ལས་ཀ, ལས་ཁུངས, ལས་བྱེད are nouns (check next syllable). | LH ("nas alone marks inclusion") | medium |
| NEW-PART-02 | དགར (singling out): "the most … among" uses ནང་ནས; ལས singles out from a different kind. | ✓ སློབ་ཕྲུག་ཚང་མའི་ནང་ནས་ཡག་ཤོས ✗ …ནང་ལས་ཡག་ཤོས | `ནང་ལས` followed within 4 syllables by X་ཤོས | FLAG → ནང་ནས | LH | medium |
| NEW-PART-03 | མ་གཏོགས "except" is spelled with གཏོགས; མ་རྟོགས is "did not realise". After མ་གཏོགས the main verb is usually negative. | ✓ ང་མ་གཏོགས་སུ་ཡང་མི་འདུག ✗ ང་མ་རྟོགས་སུ་ཡང་མི་འདུག | `མ་རྟོགས` and a negative (མི མ མེད མིན) later in the same clause, and no ergative subject before it | FLAG → མ་གཏོགས. དོན་མ་རྟོགས "did not understand the meaning" is correct, so not AUTO. | K | medium |
| NEW-PART-04 | ནི (topic) comes after the case particle, never before it. | ✓ ང་ལ་ནི · ཁོས་ནི ✗ ང་ནི་ལ · ཁོ་ནི་ས | `ནི` directly followed by གི ཀྱི གྱི གིས ཀྱིས གྱིས ལ ནས ལས ཏུ དུ སུ | FLAG. Guard: མུ་ནི, ཨ་ནི, མ་ནི (མ་ཎི misspelled), ནི་ལ (Sanskrit nīla). | LH, DL (ནི is a free particle after the phrase) | medium |
| NEW-PART-05 | ནི is not doubled and does not end a prose sentence. | ✗ ང་ནི་ནི · ✗ ཁོ་ནི། at the end of a text | `ནི་ནི`; `ནི` + final shad of the text | FLAG (verse lines may end in ནི) | K | medium |
| NEW-PART-06 | དང has one form. Five uses: and (སྡུད), dividing (འབྱེད), reason, "as soon as" (time), and polite command after a verb. A sentence-final དང after a verb is the command use, not a dangling "and". | ✓ ཉོན་དང་། · གཟིགས་དང་། ✗ flag as unfinished | sentence ends in `དང`: if the syllable before it is a verb stem → leave; if a noun/pronoun and it is the last sentence of the text → FLAG "list not finished" | GUARD + low FLAG | LH (five uses) | medium |
| NEW-PART-07 | Words that take དང: མཉམ་དུ, ལྷན་དུ, འདྲ, མཚུངས, འབྲེལ, མཐུན, འགལ, ལྡན, བྲལ, འཕྲད. | ✓ ཁོ་དང་མཉམ་དུ ✗ ཁོ་ལ་མཉམ་དུ | pronoun/noun + `ལ` + one of the list | FLAG → དང. ངའི་མཉམ་དུ (genitive) is also used in speech; leave it. | K | low |
| NEW-PART-08 | དེ་སྒྲ: demonstratives stand after the noun; with a case particle they join (འདིར, དེར, འདིས, དེས, འདིའི, དེའི). The plural is འདི་ཚོ / དེ་ཚོ / འདི་དག / དེ་དག. | ✓ དེབ་འདིའི་ནང ✗ དེབ་འདི་གི་ནང | joined forms are already produced by CASE-01…03 (open syllable). New: `05-particles.json` lists the fixed adverbs (དེ་ནས, དེ་རིང, དེ་དུས, དེ་ལྟར, དེ་བཞིན, དེ་འདྲ, དེར་བརྟེན, འདི་ལོ) so no order rule fires on them. | GUARD | LH, WG | high |
| NEW-PART-09 | སྤྱི་སྒྲ: ཅི stands before ཞིག སྟེ སླད འདྲ ཕྱིར; ཇི stands before སྙེད སྲིད ལྟར བཞིན སྐད (and ཙམ). | ✓ ཇི་ལྟར · ཇི་བཞིན · ཇི་སྙེད · ཅི་ཕྱིར · ཅི་འདྲ ✗ ཅི་བཞིན · ཅི་སྙེད · ཅི་སྲིད · ཇི་ཕྱིར · ཇི་སླད | two closed bigram lists | FLAG with one option; AUTO candidate for ཅི་སྙེད, ཅི་སྲིད, ཅི་བཞིན, ཇི་ཕྱིར, ཇི་སླད after a corpus count. Not AUTO for ཅི་ལྟར (found in old texts) or ཇི་ཞིག (ཇི་ཞིག་ན "after a while"). | LH | high for the lists, medium for AUTO |
| NEW-PART-10 | ཇི་ལྟར … དེ་ལྟར, ཇི་སྲིད … དེ་སྲིད, ཇི་སྙེད … དེ་སྙེད, གང … དེ come in pairs. | ✓ ཇི་སྲིད་ནམ་མཁའ་གནས་པ་དེ་སྲིད་དུ | — | HINT (prompt) | K | medium |
| NEW-PART-11 | ག་རེ "what" has no ད. The typo ག་རེད is very common because རེད follows. | ✓ འདི་ག་རེ་རེད། ✗ འདི་ག་རེད་རེད། | `ག་རེད` + (རེད \| ཡིན \| བྱེད \| བྱས \| ཟེར \| ལབ \| འདུག \| ཡོད \| དགོས \| ཟ \| ཉོ \| བྱས་ནས) | AUTO → ག་རེ when the next syllable is རེད; FLAG otherwise (ག་རེད། alone can be a short "what is it?") | T&D, MSU (ག་རེ) | high / medium |
| NEW-PART-12 | སུ is for people; things take ག་རེ / གང / ཅི. Indefinite སུ་ཡང, གང་ཡང, ཅི་ཡང, ག་རེ་ཡང, ག་པར་ཡང need a negative verb. | ✓ སུ་ཡང་མི་འདུག ✗ སུ་ཡང་འདུག | see NEW-SENT-07 | FLAG | LH (su only for persons) | medium |
| NEW-PART-13 | བདག་སྒྲ: N + ཅན, N + ལྡན, V + མཁན have one spelling each. | ✓ སེམས་ཅན · དཔལ་ལྡན · བྱེད་མཁན ✗ སེམས་ཆན · དཔལ་ལྟན · བྱེད་ཁན · བྱེད་མཁས | (a) `ཆན` after a noun → ཅན; (b) `ལྟན` / `རྡན` after དཔལ སྟོབས ནུས དོན མཚན → ལྡན; (c) table verb + `ཁན` → མཁན; (d) table verb + `མཁས` + (shad \| དེ \| ཚོ \| གི-set) → མཁན | (a)(c) AUTO candidates (ཆན and ཁན are not common words; ཁན་པ? check lexicon). (b)(d) FLAG: མཁས་པ "expert" is a word. | LH (owner particles), K | medium |
| NEW-PART-14 | People and place words in པ / བ do not follow the verb rule (CASE-14). | ✓ ལྷ་ས་པ · ཁམས་པ · ཨ་མདོ་བ · ཤར་པ · འབྲོག་པ · རྒྱ་གར་བ | list in `05-guards.json` (`pa_ba_people`) | GUARD for CASE-14 | LH ("pa preferred…; ma irregular"), K | high |
| NEW-PART-15 | དགག་སྒྲ: མ and མི stand before the word; མིན and མེད stand after it. མ can also link two words (V་མ་V, A་མ་B): that is not a negation error. | ✓ ཕྱིན་མ་ཕྱིན · ཡོད་མེད · ཡིན་མིན · ར་མ་ལུག ✗ ཡོད་མ · འགྲོ་མི། | (a) GUARD: `X་མ་X` (same syllable both sides), and the pairs ཡོད་མེད, ཡིན་མིན, རེད་མ་རེད, འདུག་མི་འདུག, V་མིན, V་དང་མ་V are "whether or not": skip VERB-NEG-*. (b) FLAG: མ / མི directly before a shad after a verb. | GUARD + FLAG | LH | high (guard), medium (flag) |
| NEW-PART-16 | མ་ཟད / མ་ཚད "not only" is answered by ཡང / ཀྱང / ད་དུང in the next clause. | ✓ ཁོ་མཁས་པ་མ་ཟད་ཡ་རབས་ཀྱང་རེད། | — | HINT; spelling in `05-fixed-spellings.json` (མ་བཟད → མ་ཟད) | K | medium |
| NEW-PART-17 | Conditional ན: a clause that opens with གལ་ཏེ / གལ་སྲིད must contain ན (or ཚེ) before the main clause. | ✓ གལ་སྲིད་ཆར་པ་བབས་ན་ང་མི་འགྲོ། ✗ གལ་སྲིད་ཆར་པ་བབས། ང་མི་འགྲོ། | sentence (up to the first sentence-final shad) starts with གལ་ཏེ / གལ་སྲིད and contains no ན / ནའང / ཚེ syllable | FLAG "missing ན". The search also matches locative ན, which only lowers recall. | DL (ན་སྒྲ), K | medium |
| NEW-PART-18 | གལ་ཏེ is spelled with ཏེ (after ལ). | ✗ གལ་སྟེ · གལ་དེ | bigram | AUTO (གལ་སྟེ is not a word) | LH (te after la), K | high |
| NEW-PART-19 | Causal / comparative པས · བས and purpose པར · བར, and པའི · བའི, པའོ · བའོ follow the same letter rule as པ · བ (CASE-14): པ after ག ད ན བ མ ས; བ after ང འ ར ལ and open. | ✓ ཡིན་པས · སོང་བས · མཐོང་བས · འགྲུབ་པར་ཤོག · འབྱུང་བར་ཤོག ✗ ཡིན་བས · སོང་པས (mid-sentence) | extend CASE-14's check to the six derived forms after a table verb or auxiliary | AUTO after ཡིན ཡོད མེད མིན རེད and table verbs. At a sentence end པས is the spoken question particle: see NEW-VERB-04. Comparative བས after a noun (ང་བས་ཆེ, དེ་བས་ཀྱང) is left alone. | LH (pa/ba rule), DL (ཡིན་པས, མཐོང་བས) | high |
| NEW-PART-20 | When a particle disagrees with the word before it, first test whether the *word* lost its second suffix ས. If word + ས is a common word and the particle is the right one after ས, fix the word, not the particle. | ✗ རྣམ་ཀྱི → ✓ རྣམས་ཀྱི (not རྣམ་གྱི) · ✗ སེམ་ཀྱི → སེམས་ཀྱི · ✗ ཕྱོག་སུ → ཕྱོགས་སུ · ✗ ལེག་ཤིང → ལེགས་ཤིང · ✗ ཐུག་ཀྱི → ཐུགས་ཀྱི · ✗ རྟགས་ཏུ ← reverse: རྟག་ཏུ | before emitting a particle issue: `if (S_WORDS.has(prev+'ས') && correctAfterSa(kind)===tok)` → suggest `prev+'ས'`, keep the particle. `S_WORDS` in `05-guards.json` (`second_suffix_sa_words`: 31 words + 20 both-form pairs). For la-don སུ this also answers "is it *who*?": སུ after a non-ས word whose +ས form is a word is almost never "who". | AUTO for the list entries whose bare form is not a word (རྣམ+particle, སེམ, ཕྱོག, ཐུག, ཚོག, དངོ); FLAG where both exist (ལུག / ལུགས, རིག / རིགས, ཐབ / ཐབས, ནག / ནགས). | LIVE (case 13) | high |
| NEW-PART-21 | Postpositions after a nominalised clause need the genitive: པའི / བའི + ཕྱིར, ཆེད་དུ, དོན་དུ, སླད་དུ, སྐོར, རྐྱེན་གྱིས, དབང་གིས, སྐབས, རྗེས་སུ, སྔོན་དུ, སྒོ་ནས, ངང་ནས, ཐོག་ནས. | ✓ སློབ་སྦྱོང་བྱེད་པའི་ཕྱིར ✗ སློབ་སྦྱོང་བྱེད་པ་ཕྱིར | `པ` or `བ` (after a table verb) directly followed by one of the list | FLAG; AUTO candidate for ཕྱིར and ཆེད་དུ. Guard: ཕྱིར "back" before ལོག སློག འཐེན འབུད ཕེབས བསྐྱོད ("…པ་ཕྱིར་ལོག"). | DL (ཕྱིར after -པའི), K | medium |
| NEW-PART-22 | ལ་བརྟེན་ནས / དེར་བརྟེན "because of, relying on" is spelled བརྟེན. | ✓ དེར་བརྟེན ✗ དེར་རྟེན · དེར་བརྟན · དེ་ལ་བསྟན་ནས | (`དེར` \| `འདིར` \| `ལ`) + (རྟེན \| བརྟན \| བསྟན \| རྟན) + (`ནས` \| shad \| `།`) | AUTO for དེར + wrong form; FLAG after ལ (བླ་མ་ལ་བསྟེན is another verb; ལ་བསྟན་ནས "having shown to"). | K | medium |
| NEW-PART-23 | བཞིན "while / like" takes no connector: V + བཞིན་དུ, V + བཞིན་པ. | ✓ འགྲོ་བཞིན་པ ✗ འགྲོ་གི་བཞིན་པ | table verb + (གི ཀྱི གྱི) + བཞིན | FLAG | K | low |
| NEW-PART-24 | སྐོར "about" is not བསྐོར (past of "circle") or སྒོར ("round, money"). | ✓ དེའི་སྐོར་ལ ✗ དེའི་བསྐོར་ལ · དེའི་སྒོར་ལ | genitive + (བསྐོར \| སྒོར) + (ལ \| ནས \| shad) | FLAG → སྐོར | K | medium |
| NEW-PART-25 | ཐམས་ཅད, ལ་སོགས་པ, འོན་ཀྱང, ཕྱིན་ཆད / ཚུན་ཆད / ཡན་ཆད / མན་ཆད, འབའ་ཞིག, ཁོ་ན, ཤ་སྟག have fixed spellings. | ✗ ཐམས་ཆད · ཐམ་ཅད · ལ་སོག་པ · ལས་སོགས · འོན་གྱང · ཡན་ཅད · འབའ་ཤིག | closed list in `05-fixed-spellings.json` | AUTO (the wrong forms are not words) | LH (zhig after 'a), K | high |
| NEW-PART-26 | Colloquial sentence-final particles are legal sentence ends: པ / པཱ (tag), ག / གཱ, ང / ངཱ, ཡ, ཨ, ད, ཤག, ཨང, ལགས. | ✓ རེད་པ། · འདུག་ག · ཕེབས་ཨ། · ཡིན་ད། | list `colloquial_final_particles` in `05-guards.json`; used by NEW-SENT-02 and PUNCT-04 | GUARD | T&D, THL (ཨ, ཨེ) | medium |
| NEW-PART-27 | ཨེ (question) and ཨ (doubt) stand before the verb. | ✓ ཁོང་ཕེབས་ཨེ་ཡོང་། | `ཨེ` + verb/auxiliary: not an interjection, do not flag word order | GUARD | THL | high |

Not codable (noted for the prompt): རུང, མོད, ནའང as concessives (only their ཀྱང / ཡང allomorph, already built);
ཁོ་ན / ཉིད / ཙམ (restrictives, DL); the vocative ཀྱེ / ཀྭ་ཡེ before the noun (LH).


---

## 2. Plurals, pronouns, demonstratives, numbers, dates and times (NEW-NUM)

Tables (1–99 in words and digits, short forms, wrong → right lists, weekdays, time words): `05-numbers.json`.

### 2.1 Plural and collective markers, pronouns

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-NUM-01 | One plural marker per noun phrase. | ✓ མི་ཚོ · མི་རྣམས ✗ མི་ཚོ་རྣམས · མི་རྣམས་ཚོ · དེ་ཚོ་དག | bigrams ཚོ་རྣམས, རྣམས་ཚོ, ཚོ་དག, དག་ཚོ | FLAG. ཁྱེད་རྣམ་པ་ཚོ "you (hon., pl.)" is correct: རྣམ་པ is not རྣམས. | K | medium |
| NEW-NUM-02 | No plural marker after a number or a quantity word. | ✓ མི་གསུམ · དེབ་མང་པོ ✗ མི་གསུམ་ཚོ · དེབ་མང་པོ་ཚོ | number word / Tibetan digits / `quantifiers_no_plural_after` + (ཚོ \| རྣམས \| དག) | FLAG. Correct look-alikes: ང་ཚོ་གསུམ (plural *before* the number), ཁྲི་ཚོ / སྟོང་ཚོ (units), ཚང་མ after the plural (ང་ཚོ་ཚང་མ). | WG (ཚོ only on definite human nouns), K | medium |
| NEW-NUM-03 | The plural རྣམས has a final ས; རྣམ is a different word (རྣམ་པ, རྣམ་ཤེས, རྣམ་ཐར, རྣམ་གཉིས). | ✓ མི་རྣམས་ཀྱིས ✗ མི་རྣམ་ཀྱིས · མི་རྣམ་ལ | `རྣམ` + (ཀྱི ཀྱིས ཀྱང ལ ནས ནི དང shad) and the next syllable is not in the རྣམ-word list (པ པར ཤེས ཐར གཉིས དག གྲངས འགྱུར རྟོག སྨིན ཀུན རྒྱལ དཔྱོད བཤད གཞག) | AUTO before ཀྱི / ཀྱིས / ཀྱང (those forms prove the ས); FLAG before ལ ནས ནི དང | LIVE (case 13), K | high |
| NEW-NUM-04 | ཅག is a plural for pronouns only. | ✓ ང་ཅག · ངེད་ཅག · བདག་ཅག · ཁྱེད་ཅག ✗ མི་ཅག | `ཅག` after a syllable not in {ང ངེད བདག ཁྱེད ཁྱོད ཁོ ཁོང བོ མོ འུ} | FLAG. ཨ་ཅག "elder sister" is a word. | K | low |
| NEW-NUM-05 | ཁག "the various / section" has no ས. | ✓ ལས་ཁུངས་ཁག · སྡེ་ཁག · ཁག་པོ ✗ ལས་ཁུངས་ཁགས | `ཁགས` | FLAG → ཁག | K | medium |
| NEW-NUM-06 | Pronoun plurals and compounds: ང་ཚོ, ངེད་ཚོ, ཁྱེད་ཚོ, ཁྱེད་རང་ཚོ, ཁོ་ཚོ, ཁོང་ཚོ, མོ་ཚོ, ཁོ་རང་ཚོ; dual ང་གཉིས, ཁྱེད་རང་གཉིས, ཁོང་གཉིས. ཚོ is not མཚོ "lake", ཚོང "trade" or འཚོ "live". | ✓ ང་ཚོ་འགྲོ ✗ ང་མཚོ་འགྲོ · ང་ཚོང་འགྲོ · ཁོང་འཚོ | pronoun + (མཚོ \| ཚོང \| འཚོ \| ཙོ) where the next syllable is not པ ཁང ལས རྒྱག ཟོག (ཚོང words) or སྔོན ཁ ནང འགྲམ (lake words) or བ (འཚོ་བ) | FLAG → ཚོ. "ཁོ་མཚོ་སྔོན་ལ་ཕྱིན" (he went to Kokonor) and "ང་ཚོང་རྒྱག" (I trade) are correct. | WG (pronoun table), K | medium |
| NEW-NUM-07 | Common misspellings of pronouns are fixed strings. | ✗ ཁྱེ་རང · ཁེད་རང · ཁྱད་རང · ཁོང་ཙོ · ང་རངས | list in `05-fixed-spellings.json` (pronouns) | AUTO for the non-words; FLAG for ཁོངས ("among") after a human subject position | K | medium |
| NEW-NUM-08 | A genitive or ergative is not doubled on a pronoun. | ✗ ངའི་གི · ཁོའི་གི · ངས་ཀྱིས · ཁོང་གིས་ཀྱིས | joined འི + (གི ཀྱི གྱི); joined ས + (གིས ཀྱིས གྱིས) after {ང ཁོ མོ ཁྱོད ང་ཚོ ཁོ་ཚོ ཁོང་ཚོ}; two separate ergative forms in a row | AUTO → keep the joined one (ངའི, ངས). Guard: ངས་ཀྱང is the concessive, fine. | K | high |

### 2.2 Numbers

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-NUM-10 | Tens: ཅུ after a number word with a suffix, བཅུ after an open one, ཤུ only in ཉི་ཤུ. | ✓ སུམ་ཅུ · བཞི་བཅུ · ལྔ་བཅུ · དྲུག་ཅུ · བདུན་ཅུ · བརྒྱད་ཅུ · དགུ་བཅུ ✗ སུམ་བཅུ · བཞི་ཅུ · དྲུག་བཅུ · གཉིས་བཅུ · ཉི་བཅུ | closed map `wrong_tens` | AUTO when the next syllable is a decade connector or ཐམ་པ; FLAG otherwise (གསུམ་བཅུ can be "3 × 10" in a times table; སུམ་ཅུ་པ is the grammar text). | WN (forms), SS (rule) | high |
| NEW-NUM-11 | Each decade has its own connector: རྩ (20s), སོ (30s), ཞེ (40s), ང (50s), རེ (60s), དོན (70s), གྱ (80s), གོ (90s). རྩ is also accepted after every decade (classical). | ✓ སུམ་ཅུ་སོ་གཅིག · སུམ་ཅུ་རྩ་གསུམ ✗ སུམ་ཅུ་ཞེ་གཅིག · བཞི་བཅུ་སོ་གཉིས | ten word + connector from another decade (not རྩ) + unit | AUTO (ten word + connector + unit is unmistakably a number) | WN; རྩ-everywhere from K (སུམ་ཅུ་རྩ་གསུམ, བརྒྱད་ཅུ་རྩ་བཞི are standard names) | high |
| NEW-NUM-12 | A unit does not follow a ten word without a connector. | ✓ ཉི་ཤུ་རྩ་གཅིག · ཉེར་གཅིག ✗ ཉི་ཤུ་གཅིག | ten word (20–90) + unit word, no connector | FLAG → insert the connector. Could be a list "twenty, one"; AUTO candidate after a corpus count. | WN | medium |
| NEW-NUM-13 | Short forms (ཉེར་གཅིག, སོ་གཉིས, ཞེ་གསུམ, ང་བཞི, རེ་ལྔ, དོན་དྲུག, གྱ་བདུན, གོ་བརྒྱད) are correct; never rewrite them, and never read ང / སོ / རེ / དོན + unit as a number without more evidence. | ✓ ལོ་ཉེར་ལྔ · ང་གཅིག་པུ "I alone" | list `short_21_99`; guard only | GUARD | WN (ཉེར), K | high |
| NEW-NUM-14 | 15 and 18 are བཅོ་ལྔ and བཅོ་བརྒྱད. | ✗ བཅུ་ལྔ · བཅུ་བརྒྱད · བཅོ་བརྒྱ | bigrams | AUTO (FP only in a recited times table) | WN | high |
| NEW-NUM-15 | བརྒྱ "hundred" and བརྒྱད "eight" are not interchangeable in fixed frames. | ✓ བརྒྱད་ཅུ · ཉིས་བརྒྱ · བརྒྱ་ཐམ་པ ✗ བརྒྱ་ཅུ · ཉིས་བརྒྱད · སུམ་བརྒྱད · བརྒྱད་ཐམ་པ | closed map `wrong_hundreds` + བརྒྱ་ཅུ | AUTO. Not for བདུན་བརྒྱད ("seven or eight"). | WN, K | high |
| NEW-NUM-16 | Round numbers take ཐམ་པ, not ཐམས་པ. | ✓ བཅུ་ཐམ་པ ✗ བཅུ་ཐམས་པ | `ཐམས་པ` | AUTO (interference from ཐམས་ཅད; ཐམས་པ is not a word) | K | high |
| NEW-NUM-17 | Ordinals: number + པ, always པ (never བ, also after an open syllable). "First" is དང་པོ. | ✓ བཞི་པ · ལྔ་པ · བཅུ་པ · དང་པོ ✗ བཞི་བ · ལྔ་བ · བཅུ་བ · དང་བོ | map `wrong_ordinals`. Also a GUARD: CASE-14 (པ / བ after verb stems) must skip number words. | AUTO | WN (ordinals) | high |
| NEW-NUM-18 | གཅིག་པ means "the same", not "first". After a counted heading word use དང་པོ. | ✓ ལེའུ་དང་པོ · སློབ་ཚན་དང་པོ ✗ ལེའུ་གཅིག་པ · སློབ་ཚན་གཅིག་པ | word from `first_not_gcig_pa_after` + གཅིག་པ | FLAG → དང་པོ ("the lesson is the same" would be སློབ་ཚན་གཅིག་པ་རེད: needs a verb after) | WN, K | medium |
| NEW-NUM-19 | Combining forms: ཆིག་སྟོང, ཉིས་བརྒྱ, སུམ་བརྒྱ, ཉི་ཤུ, སུམ་ཅུ. The full forms གཉིས་བརྒྱ, གསུམ་བརྒྱ, གཅིག་སྟོང are also written. | — | — | GUARD (accept both) | K | medium |
| NEW-NUM-20 | Tibetan digits and number words may be mixed in one text; a digit string + པ / པོ is an ordinal (༡ པོ, ༢ པ). Do not flag a digit followed by ། at a line start (list marker ༡། ; also ཀ༽ ཁ༽ and ༡༽). | ✓ ༡། དང་པོ… | line starts with digits or one letter + (། \| ༽ \| .) | GUARD for PUNCT-10 / NEW-SENT-02 | R12 (list counters with ༽) | high |

### 2.3 Dates and times

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-NUM-21 | The day of the month is ཚེས (or ཚེས་པ), not ཚེ "life". | ✓ ཟླ་བ་དང་པོའི་ཚེས་བཅོ་ལྔ ✗ ཟླ་བ་དང་པོའི་ཚེ་བཅོ་ལྔ | `ཚེ` + number word or digits 1–30, with ཟླ within the 4 syllables before | AUTO with the month word; without it leave (ཚེ་གཅིག "one lifetime") | K | high |
| NEW-NUM-22 | Weekdays: གཟའ + ཉི་མ, ཟླ་བ, མིག་དམར, ལྷག་པ, ཕུར་བུ, པ་སངས, སྤེན་པ. | ✗ བཟའ་ཉི་མ · གཟའ་པ་སང · གཟའ་ཕུར་པ · གཟའ་ལྷགས་པ · གཟའ་མིག་མར | closed map `wrong_weekdays`; also བཟའ / ཟའ directly before one of the seven names | AUTO (inside the frame གཟའ + name the wrong forms have no other reading) | CAL (names), K (misspellings) | high |
| NEW-NUM-23 | ཆུ་ཚོད "hour, o'clock" is not ཆུ་ཚད "water level" or ཆུ་ཚོལ. | ✓ ཆུ་ཚོད་གསུམ་པ ✗ ཆུ་ཚད་གསུམ་པ | ཆུ་ཚོལ, ཆུ་ཚོན → AUTO; ཆུ་ཚད + number / ག་ཚོད → FLAG | AUTO / FLAG | MSU (ཆུ་ཚོད), K | high / medium |
| NEW-NUM-24 | ཆུ་ཚོད་དང་པོ is "one o'clock"; ཆུ་ཚོད་གཅིག is "one hour". "Half past" is དང་ཕྱེད་ཀ. | ✓ ཆུ་ཚོད་གསུམ་དང་ཕྱེད་ཀ | — | HINT (meaning decides) | T&D | medium |
| NEW-NUM-25 | Day and time words have fixed spellings. | ✗ སངས་ཉིན · ཁ་སངས · གནང་ཉིན · དགོངས་མོ · ཞོག་པ · ན་ནིངས · ཉིན་དགུང | map `wrong_relative_days` | AUTO for སངས་ཉིན, ཁ་སངས, ན་ནིངས, ཉིན་དགུང, ཞོག་པ; FLAG for དགོངས་མོ / གནང་ཉིན (དགོངས and གནང are words, so check the pair only) → in the pair they are still unambiguous: AUTO candidate | K | medium |
| NEW-NUM-26 | "From … to" with times: ནས … བར; a clock time with a verb takes ལ (CASE-18, exists). Durations take no ལ: ཆུ་ཚོད་གཉིས་རིང. | ✓ ཆུ་ཚོད་དགུ་པ་ནས་བཅུ་པའི་བར | — | covered by CASE-18 + NEW-PART-01 | — | — |

---

## 3. Verb system beyond the catalogue (NEW-VERB)

Tables: `05-auxiliaries.json` (what may follow the connector གི, a bare past stem, པ / བ, རྒྱུ, མཁན; illegal pairs; the
spoken question particles; 14 modals with stem, negative and finals; imperative particles; nominalisers; new connectives;
reported speech; comparison; copula choice). "Table verb" = a verb in `data/02-verb-stems.json`.

The stem and person table in `research/02-verbs-tense.md` §3 is not repeated. The rules below all depend on the
verb table, and all spoken-register rules must sit behind the same register gate as VERB-PER-*.

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-VERB-01 | The connector གི / ཀྱི / གྱི is followed only by ཡོད, མེད, ཡོད་རེད, འདུག, མི་འདུག, ཡིན, མིན, རེད, མ་རེད (and their question forms). A perfective ending after it is malformed. | ✓ འགྲོ་གི་ཡོད · ཕྱིན་སོང ✗ འགྲོ་གི་སོང · ཟ་གི་བྱུང · བྱེད་ཀྱི་བཞག | table verb (present stem) + (གི ཀྱི གྱི) + (སོང \| བྱུང \| བཞག \| ཚར \| མྱོང) + (shad \| end \| པས ངས གས) | FLAG with past stem + the same ending (ཕྱིན་སོང). AUTO candidate. Reason for FLAG: the writer may have meant the imperfective (འགྲོ་གི་འདུག). Guard: genitive + བྱུང་བ / བྱུང་རིམ / བྱུང་ཁུངས (nouns). | WG (aspect table) | medium |
| NEW-VERB-02 | Two final auxiliaries do not stand side by side without པ / བ or a connector. | ✓ ཡོད་རེད · ཡོད་པ་རེད · རེད་བཞག ✗ འདུག་རེད · ཡོད་ཡིན · སོང་རེད · རེད་ཡིན | pair list `illegal_adjacent_pairs` | FLAG. A missing shad between two sentences looks the same; if the second auxiliary starts a plausible new sentence, give the PUNCT-04 message instead. | WG, K | medium |
| NEW-VERB-03 | Spoken question particle by final letter: གས after ག, ངས after ང, པས elsewhere. | ✓ འདུག་གས། · སོང་ངས། · ཡིན་པས། · ཡོད་པས། · རེད་པས། ✗ འདུག་པས། · སོང་པས། · ཡིན་གས། · ཡོད་བས། | map `wrong_at_sentence_end`, only directly before a sentence-final shad, "?" or the end of the text | AUTO at a sentence end. Mid-sentence འདུག་པས / ཡིན་པས is the causal "because" and is correct; སོང་པས mid-sentence goes to NEW-PART-19 (→ སོང་བས). | THL (the three particles), MSU (རེད་པས), T&D (allomorphs, from memory) | medium-high |
| NEW-VERB-04 | A sentence-final པས / གས / ངས after an auxiliary is a question particle, not a dangling causal clause; do not add ། rules or "unfinished sentence" flags on it. | ✓ ཁྱེད་རང་བོད་པ་ཡིན་པས། | list in `colloquial_final_particles` | GUARD | THL | high |
| NEW-VERB-05 | With a question word the spoken clause takes no པས / གས / ངས. | ✓ ཁྱེད་རང་ག་པར་འགྲོ་གི་ཡིན། ✗ ཁྱེད་རང་ག་པར་འགྲོ་གི་ཡིན་པས། | clause contains one of `question_words.spoken`, has exactly one verb/auxiliary group, and ends in པས / གས / ངས | FLAG → drop the particle. Not AUTO: an embedded question is correct (ག་པར་ཡོད་པ་ཤེས་ཀྱི་ཡོད་པས), and the live code leaves it alone today. | MSU (search snippet), T&D | medium |
| NEW-VERB-06 | Modal verbs take the present stem (དགོས ཐུབ ཆོག འདོད ཤེས སྲིད ནུས རན ལོང རྩིས གྲབས); མྱོང and ཚར take the past stem. | ✓ བྱེད་དགོས · འགྲོ་ཐུབ · ཕྱིན་མྱོང ✗ བྱས་དགོས · ཕྱིན་ཐུབ · འགྲོ་མྱོང | table verb whose present ≠ past, wrong stem directly before the modal | FLAG. Exempt verbs whose past stem is used as a present in speech (བསྡད, བལྟས, ལངས, སླེབས …: list in the JSON). | T&D (from memory) | medium |
| NEW-VERB-07 | The negative goes directly before the modal or on the final auxiliary, not before the main verb. | ✓ འགྲོ་མི་དགོས · འགྲོ་དགོས་མ་རེད ✗ མི་འགྲོ་དགོས | (མི \| མ) + table verb + (དགོས ཐུབ ཆོག ཤེས སྲིད ནུས རན ལོང) | FLAG. མི "person" + verb + modal is possible (མི་འགྲོ་དགོས "people must go"): only fire when a subject pronoun or noun comes before མི. Extends ORDER-02. | K | medium |
| NEW-VERB-08 | An imperative-only stem (ལྟོས ཉོན ཟོ ཤོག བྱོས ཞོག ཐོང ལོངས) does not take a tense auxiliary. | ✓ བལྟས་སོང · ཟ་གི་ཡོད ✗ ལྟོས་སོང · ཟོ་གི་ཡོད | imperative-only stem + (སོང བྱུང པ་ཡིན པ་རེད གི་ཡོད གི་འདུག གི་རེད ཡོད) | FLAG → past or present stem by the auxiliary (AUTO candidate; extends VERB-STEM-01/02) | K | medium-high |
| NEW-VERB-09 | Polite request: V + རོགས་གནང. Spelling is fixed. | ✓ གསུང་རོགས་གནང་། ✗ གསུང་རོག་གནང · རོགས་ནང · རོགས་རྣང | map `imperative.wrong_spellings` | AUTO (རོག་གནང has no other reading). གནང་རོགས (formal) is also correct: do not reorder. | T&D, K | high |
| NEW-VERB-10 | V + རྒྱུ + ཡིན / རེད / ཡོད / མེད / འདུག / བྱུང is the nominaliser རྒྱུ, not རྒྱུད "continuum, tantra". | ✓ འགྲོ་རྒྱུ་ཡིན ✗ འགྲོ་རྒྱུད་ཡིན | table verb + `རྒྱུད` + (ཡིན རེད ཡོད མེད འདུག བྱུང མ མི) | FLAG → རྒྱུ. Guard: ཤེས་རྒྱུད, སེམས་རྒྱུད, ཐུགས་རྒྱུད, རང་རྒྱུད, གཞན་རྒྱུད are nouns ("mind-stream"). | K | medium |
| NEW-VERB-11 | རྒྱུ, ཐབས, ལོང, འདོད take the present (or future) stem. | ✓ བྱེད་རྒྱུ · བྱ་རྒྱུ ✗ བྱས་རྒྱུ | past stem (≠ present) + (རྒྱུ ཐབས ལོང འདོད) | FLAG. Not for ཚུལ / སྟངས (བྱས་ཚུལ "how it was done" is correct). | T&D, K | medium |
| NEW-VERB-12 | An ergative form between a verb and an auxiliary is a typo for the connector གི. | ✓ འགྲོ་གི་ཡོད ✗ འགྲོ་གིས་ཡོད · བྱེད་ཀྱིས་འདུག | table verb + (གིས ཀྱིས གྱིས) + (ཡོད མེད འདུག རེད ཡིན མིན མ མི) | AUTO → གི ཀྱི གྱི (same first letter). **Must run before CASE-02**, which today turns it into འགྲོས་ཡོད (LIVE case 14). Guard: only after an unambiguous verb (ལས "work" + ཀྱིས is a noun). | LIVE | high |
| NEW-VERB-13 | རེད has a final ད. རེ at a sentence end after གི / པ / བ / མ / ཡོད is a typo. | ✓ འགྲོ་གི་རེད། · ཡོད་རེད། · མ་རེད། ✗ འགྲོ་གི་རེ། · ཡོད་རེ། · མ་རེ། | (གི ཀྱི གྱི པ བ མ ཡོད) + `རེ` + (shad \| end \| པས) | AUTO. Guards: ག་རེ "what", རེ་རེ, རེ་བ (hope: ཁོང་གི་རེ་བ is not at a sentence end). The live code leaves ཡོད་རེ། alone today. | K | high |
| NEW-VERB-14 | འདུག is not དུག "poison". | ✓ ཡག་པོ་འདུག ✗ ཡག་པོ་དུག · འགྲོ་གི་དུག | (a) table verb + (གི ཀྱི གྱི) + དུག ; (b) མི + དུག at a sentence end; (c) adjective in པོ / མོ + དུག at a sentence end | AUTO for (a) and (b); FLAG for (c). སྦྲུལ་གྱི་དུག "snake's poison" has a noun before གྱི. | K | medium-high |
| NEW-VERB-15 | The spoken cause marker is ཙང, written straight after the verb or auxiliary; གཙང is "clean". | ✓ ཡིན་ཙང · ཡོད་ཙང ✗ ཡིན་གཙང · ཡོད་གཙང | (ཡིན ཡོད རེད འདུག མེད མིན སོང བྱུང དགོས ཐུབ) + གཙང, next syllable not མ / པོ / སྦྲ / ཁ | AUTO | T&D, K | high |
| NEW-VERB-16 | Written cause marker སྟབས, not སྟོབས "strength" or ཐབས "method". | ✓ ཡོད་སྟབས ✗ ཡོད་སྟོབས | auxiliary + (སྟོབས \| ཐབས) + (shad \| ཀྱིས \| clause) | FLAG | K | medium |
| NEW-VERB-17 | "Before doing": མ + verb + གོང་ལ / སྔོན་ལ, or V + པའི་སྔོན་ལ. A bare past stem before གོང་ལ is suspicious. | ✓ མ་འགྲོ་གོང་ལ · མ་ཕྱིན་གོང་ལ ✗ ཕྱིན་གོང་ལ | past stem (≠ present) + གོང་ལ with no མ before the verb | FLAG | T&D (from memory) | low |
| NEW-VERB-18 | Superlative, "too" and "how" suffixes attach to the short adjective stem. | ✓ ཆེ་ཤོས · ཡག་ཤོས · ཆེ་དྲགས ✗ ཆེན་པོ་ཤོས · ཡག་པོ་ཤོས · མང་པོ་དྲགས | long adjective from `comparison.long_to_stem` + (ཤོས \| དྲགས \| ལོས) | AUTO | T&D, K | high |
| NEW-VERB-19 | In a comparison (X་ལས) the adjective is the short stem + བ / པ / ག, not the long form. | ✓ འདི་ལས་དེ་ཆེ་བ་འདུག ✗ འདི་ལས་དེ་ཆེན་པོ་འདུག | pronoun/noun + ལས (next not ཀ ཁུངས བྱེད འགུལ དོན) + ≤3 syllables + long adjective + auxiliary | FLAG. ལས་ཀ་མང་པོ་འདུག "there is a lot of work" must not fire: require a noun/pronoun before ལས and no ཀ after it. Extends CASE-19. | T&D | medium |
| NEW-VERB-20 | Possession and location take ཡོད / འདུག / ཡོད་རེད, not ཡིན / རེད. | ✓ ང་ལ་དེབ་ཡོད ✗ ང་ལ་དེབ་ཡིན · ཁོ་ལ་དངུལ་རེད | pronoun + ལ (or joined ར) + 1–3 syllables that are not verbs + (ཡིན \| རེད) + sentence end | FLAG → ཡོད / ཡོད་རེད / འདུག. Correct look-alike: འདི་ང་ལ་ཡིན "this is for me" (the pronoun + ལ is right before ཡིན: require at least one noun syllable between). | WG (two copula series), T&D | medium |
| NEW-VERB-21 | Identity takes ཡིན / རེད, not ཡོད. | ✓ ང་སློབ་ཕྲུག་ཡིན ✗ ང་སློབ་ཕྲུག་ཡོད | bare first/third-person pronoun (no ལ, no ergative) + identity noun (`identity_nouns_for_rule`) + (ཡོད \| འདུག \| ཡོད་རེད) + sentence end, nothing between | FLAG. "ང་ལ་སློབ་ཕྲུག་ཡོད" (I have students) has ལ. | WG, T&D | medium |
| NEW-VERB-22 | The thing needed, liked, received takes an experiencer with ལ: X་ལ … དགོས / རག / འབྱོར / དགའ་པོ་ཡོད. | ✓ ང་ལ་དེབ་དགོས · ང་ཇ་ལ་དགའ་པོ་ཡོད ✗ ངས་དེབ་དགོས · ང་ཇ་དགའ་པོ་ཡོད | (a) pronoun + ergative + noun (not a table verb) + དགོས / རག at the end; (b) noun + དགའ་པོ + (ཡོད འདུག ཡོད་རེད) with no ལ / ར on the noun | FLAG. ངས་འགྲོ་དགོས (verb before དགོས) is correct. Extends CASE-21. | T&D (from memory) | medium |
| NEW-VERB-23 | After ཞེས / ཅེས a speech or thought verb, པ, པའི or བྱ་བ follows. "Say" after ཞེས is བརྗོད, not བརྗེད "forget". | ✓ ཅེས་བརྗོད ✗ ཅེས་བརྗེད · ཞེས་བ · ཞེས་བྱ་པ | map `reported_speech.wrong` | AUTO for ཞེས་བ → ཞེས་པ, ཞེས་བྱ་པ → ཞེས་བྱ་བ, ཅེས/ཞེས + བརྗེད → བརྗོད | DL (speech marks), K | high |
| NEW-VERB-24 | Hearsay ཟེར after a quote is not གཟེར "nail, ache". | ✓ ཡོང་གི་ཡིན་ཟེར་གྱི་འདུག ✗ …གཟེར་གྱི་འདུག | auxiliary + གཟེར + (གྱི \| shad) | FLAG (མགོ་གཟེར་གྱི་འདུག "the head aches" has a body-part noun before it) | K | medium |
| NEW-VERB-25 | Optative: V + པར་ཤོག / བར་ཤོག follows the པ / བ rule; ཤོག is not ཤོགས or ཤོ. | ✓ འགྲུབ་པར་ཤོག · འབྱུང་བར་ཤོག ✗ འགྲུབ་བར་ཤོག | NEW-PART-19 on པར / བར before ཤོག | AUTO | LH (pa/ba), DL (ཤོག་ཅིག prayer) | high |

Checked and left out: the brief's "གོ" as an imperative particle (could not confirm; in every source seen གོ is the
statement particle after ག); a general "missing ergative" rule (already judged too strong in the catalogue).

---

## 4. Spelling beyond the prefix / suffix tables (NEW-SPELL)

Tables: `05-legal-stacks.json` (superscripts, subscripts, prefixes, suffixes, the འ-suffix rule, wa-zur words,
Sanskrit-only letters), `05-homophones.json` (141 confusable sets with a "decide" field and the frame),
`05-fixed-spellings.json` (136 wrong → right strings; 14 frame-dependent ones; 14 accept-both pairs).

Already in the catalogue and not repeated: legal stacks as a validator (ORTH-07), second suffix ས only after ག ང བ མ and
da-drag (ORTH-09), the 48 འ-suffix forms (ORTH-10), merged syllables as FLAG (ORTH-11), Sanskrit exemption (ORTH-12).

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-SPELL-01 | A prefix + bare root with no vowel and no other suffix needs the suffix འ. If the second of two letters is not a legal suffix but the first is its legal prefix, the འ is missing. | ✓ མཐའ · བཀའ · མཁའ · དཔའ · མཛའ ✗ མཐ · བཀ · མཁ · དཔ · མཛ | two-letter syllable C1C2, C2 ∉ {ག ང ད ན བ མ འ ར ལ ས}, C2 ∈ `prefix_plus_bare_root[C1]` | FLAG with C1C2འ as the first option (a vowel may be missing instead: མཐོ). AUTO candidate when C1C2འ is a word and no C1C2 + vowel word fits the next syllable. | LH (the འ rule), 04 §2.1 | high for detection |
| NEW-SPELL-02 | When C2 *is* a legal suffix the bare pair is another word (དག "pure", མད, བག). The following པ / བ then shows which was meant: after ག it is པ, after འ it is བ. | ✓ དགའ་བ · དག་པ ✗ དག་བ (→ དགའ་བ) · དགའ་པ (→ དག་པ or དགའ་བ) | (དག \| མད \| བག \| མཐའ…) + པ/བ that breaks the པ/བ rule, and the other reading is a word | FLAG with both options | LH (pa/ba rule) | medium |
| NEW-SPELL-03 | Wa-zur words in fixed compounds. | ✓ སློབ་གྲྭ · གྲྭ་པ · གྲྭ་ཚང · ཡི་དྭགས · ཞྭ་མོ ✗ སློབ་གྲ · གྲ་པ · གྲ་ཚང · ཡི་དགས | map `wazur_words.auto_in_compound` | AUTO. Run **before** the particle rules: the coverage report shows སློབ་གྲ་ཏུ → སློབ་གྲར with the word left wrong. For bare རྩ / ཚ / ར (grass, salt, horn) only FLAG. | 04 §2.1 (closed wa-zur list), RULES-COVERAGE §3.5 | high |
| NEW-SPELL-04 | Frequent Sanskrit-origin words keep their special letters. | ✓ ཏཱ་ལའི་བླ་མ · པཎ་ཆེན · ཤཱཀྱ · མ་ཎི · པཎྜི་ཏ ✗ ཏ་ལའི་བླ་མ · པན་ཆེན · ཤ་ཀྱ · པན་དི་ཏ | map `sanskrit_loans`; མ་ནི only next to པདྨེ / འཁོར་ལོ / རྡོ | AUTO for the map; FLAG for མ་ནི | K | medium |
| NEW-SPELL-05 | A merged syllable that splits in exactly one way into [known syllable] + [function word], and whose function word has the allomorph that is right after the left part, can be split with confidence. | ✗ བོདཀྱི → བོད་ཀྱི · ངཚོ → ང་ཚོ · ཡིནཔ → ཡིན་པ · ཡོདརེད → ཡོད་རེད · ཁོངགིས → ཁོང་གིས | invalid syllable (ORTH-07); try every split point; right part ∈ closed list (ཚོ ལ ནས དང ནི གི ཀྱི གྱི གིས ཀྱིས གྱིས ཡང ཀྱང ཡོད རེད ཡིན མེད འདུག པ བ པོ མ མོ ཏུ དུ སུ ཏེ སྟེ ལས ཞིག ཅིག ཤིག རྣམས དེ འདི); left part valid; if the right part is a particle with allomorphs, `correctParticle(left) === right`; exactly one such split | AUTO (raises part of ORTH-11 from FLAG). The measured gap is 252 "missing tsheg" errors with 0 fixed. Risk: Sanskrit stacks (exempt by ORTH-12) and abbreviations (`05-abbreviations.json`). | RULES-COVERAGE §1 (gap), own design | medium-high |
| NEW-SPELL-06 | Joined particles are never written apart: འི and འང need no tsheg before them. | ✓ ཁོའི · པའི · ནའང ✗ ཁོ་འི · པ་འི · ན་འང | tsheg + (འི \| འང) as a whole syllable | AUTO (འི and འང are not words). For འོ, འམ, འུ after a tsheg only FLAG: verse may write the tsheg for the metre (LH). | LH | high |
| NEW-SPELL-07 | Fixed-spelling list for the most frequent function words, greetings and nouns. | ✗ ཐམས་ཆད · འོན་གྱང · གལ་སྟེ · བཀྲ་ཤི་བདེ་ལེགས · ཐུག་རྗེ་ཆེ · དགོང་དག · ལས་ཁུང · འཇམ་གླིང | `05-fixed-spellings.json` → `auto` (string match on tsheg-joined syllables) | AUTO, after the reviewer signs off the list. The wrong forms were chosen because they are not words. | K | medium (list unreviewed) |
| NEW-SPELL-08 | Homophone frames: a wrong real word is detectable when the frame leaves one reading. | ✗ ཡིན་གཙང → ཡིན་ཙང · མཚན་རིག → ཚན་རིག · འཇིགས་རྟེན → འཇིག་རྟེན · ནམ་གྲུ → གནམ་གྲུ · གློག་སྙན → གློག་བརྙན | `05-homophones.json`, entries with `decide: yes` (47 sets) | AUTO where the entry says so (the wrong compound is not a word); otherwise FLAG | K | medium |
| NEW-SPELL-09 | Verb pairs that sound alike in Lhasa speech are decided by their object. | ✓ ཡི་གེ་འབྲི · དྲི་བ་འདྲི · དངུལ་འཇལ · བླ་མ་མཇལ · དེབ་ཀློག ✗ ཡི་གེ་འདྲི · དྲི་བ་འབྲི · དངུལ་མཇལ · དེབ་གློག | object word (ཡི་གེ དེབ རྩོམ འཕྲིན / དྲི་བ སྐད་ཆ / དངུལ ཁྲལ བུ་ལོན / person, hon.) within 3 syllables before the verb | FLAG | K | medium |
| NEW-SPELL-10 | The polite particle after a person word is ལགས, not ལག "hand". | ✓ རྒན་ལགས · ཨ་མ་ལགས · པ་ལགས ✗ རྒན་ལག · ཨ་མ་ལག | person word (རྒན ཨ་མ པ ཨ་ཅག ཇོ་ཇོ སྐུ་ཞབས དགེ་རྒན ཨམ་ཆི སྤོ་སྤོ རྨོ་རྨོ) + ལག, next syllable not པ | AUTO for the listed person words | K | medium-high |
| NEW-SPELL-11 | གཡ (prefix ག + root ཡ) is not གྱ (root ག + ya-btags). Wylie typing "gy" for "g.y" gives the wrong one. | ✓ གཡག · གཡས · གཡོག · གཡུ ✗ གྱག · གྱས · གྱོག | list གྱག → གཡག, གྱས → གཡས, གྱོག → གཡོག (not words); གྱོན "wear" vs གཡོན "left" → FLAG next to གཡས | AUTO for the three; FLAG for གྱོན | 04 §2.3 (EWTS g.y note) | medium |
| NEW-SPELL-12 | ག་རེད, ཡོད་རེ, འགྲོ་གིས་ཡོད, ཡིན་གཙང: the four highest-frequency auxiliary typos. | — | see NEW-PART-11, NEW-VERB-12/13/15 | — | — | — |

Homophone sets a rule cannot decide (meaning only; left to the model): ཁོ / ཁོང (register), མི / མེ, གཅིག / ཅིག,
རིག་པ / རིགས་པ, རྩེ་མོ / རྩེད་མོ, རྒྱལ་ཁབ / རྒྱལ་ཁམས, ཞུགས / བཞུགས outside fixed phrases, སྣ / རྣ outside compounds.

---

## 5. Punctuation and typography (NEW-PUNCT)

Already catalogued: PUNCT-01…13 and ORTH-04/06/13/14/15. New items only. Lists: `05-guards.json` (`ellipsis`,
`marks_to_strip_before_matching`), `05-abbreviations.json`.

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-PUNCT-01 | Adding the missing final shad (planned in RULES-COVERAGE §4) needs conditions: the text ends in a finite ender; after ང write ་། ; after a bare ཀ / ག follow the style setting (PUNCT-03); never add after a non-Tibetan character, a URL, a closing bracket or quote, ༔, a list item or heading without a verb, or a colloquial tag with "?". | ✓ བཟོས་པ་རེད། · ཡོང་། ✗ adding ། after "མིང་།" headings or after ༔ | last token is a syllable in the finite-ender list (auxiliaries, final particles, question particles, `colloquial_final_particles`) | AUTO only under these conditions; otherwise nothing | RULES-COVERAGE §3.3, R12 | high |
| NEW-PUNCT-02 | Shad after ཤ: the brief mentions a ཀ ག ཤ rule. Sources seen give the omission only for ཀ and ག (also with a vowel sign, not with a sub- or superscript). Nothing found for ཤ. | — | — | GUARD: treat ཤ like any other letter until the reviewer confirms. | DT, R12, Unicode line-break note (all: ཀ ག only) | **unverified** |
| NEW-PUNCT-03 | Traditional shad counts: one shad after a clause; a double shad after a sentence-final particle in prose and at the end of a verse line; a four-shad (༎ ༎ or །། །།) at the end of a chapter; in verse a line ending in ག takes one shad where the others take two. | ✓ …ཡིན་ནོ།། · …བཞུགས། ། ✓ verse: …དང་།། …འདུག ། | — | GUARD: never "normalise" a verse line's single shad after ག to a double one; accept །། directly after སླར་བསྡུ particles; accept the four-shad. PUNCT-07's "reject །། without a space" should apply only in a "pecha" style. | LH (shad section) | medium |
| NEW-PUNCT-04 | A text that uses the gter shad ༔ throughout (terma texts) takes no ། at all. | ✓ ཧཱུྃ༔ ཨོ་རྒྱན་ཡུལ་གྱི་ནུབ་བྱང་མཚམས༔ | text contains ༔ | GUARD: switch off NEW-PUNCT-01, PUNCT-04 and PUNCT-09 for that text | R12 (༔ is punctuation with a space after), PUNCT-13 | high |
| NEW-PUNCT-05 | Three or more tsheg in a row are an ellipsis, not a typing slip. | ✓ མདོ་ལས། ་་་། ཞེས་པ་ནས། | `་{3,}` | GUARD for ORTH-04 (which collapses ་་ → ་): collapse only a run of exactly two. Also accept … and "......" as ellipsis. | DL (speech-marks page uses ་་་), R12 (ellipsis "to be investigated") | medium |
| NEW-PUNCT-06 | Full-width Chinese punctuation inside Tibetan text (， 。 、 ； ： ？ ！ （ ）) comes from the input method. | ✗ ཡིན。 · ཡོད，ཁོ་ ✓ ཡིན། | CJK punctuation code points next to a Tibetan syllable | FLAG → ། for 。 ； ？ ！ and ， ; leave 《 》 〈 〉 (standard for titles in Tibetan publishing in China) and “ ”. Extends PUNCT-11 (which lists only . , ? !). | R12 (〈〉 《》 seen in Tibetan text) | medium |
| NEW-PUNCT-07 | Paired marks must close: ( ), ༼ ༽, ༺ ༻, « », “ ”, ‘ ’, 《 》, 〈 〉, 「 」. No tsheg or shad directly after an opening mark. | ✗ (་བོད · “།ཁོ ✓ (བོད) | stack scan per paragraph; opener + (་ \| །) | FLAG for an unclosed pair; AUTO delete for a tsheg right after an opener. A lone ༽ after a digit or letter is a list counter (༡༽): do not flag. | R12 | medium-high |
| NEW-PUNCT-08 | No space after a tsheg inside a sentence; a space between two syllables with no tsheg is a missing tsheg or a missing shad. | ✗ བོད་ ཡིག · བོད ཡིག ✓ བོད་ཡིག | (a) tsheg + spaces + Tibetan letter; (b) syllable + space + syllable where the first does not end in ཀ / ག and no shad is near | (a) AUTO remove the space (copy-paste and line-wrap artefact); not across a line break. (b) FLAG with two options (tsheg, shad). After ཀ / ག the space stands for the shad (PUNCT-03). | R12 (spaces only after shad-type marks; NBSP after ཀ ག) | high / medium |
| NEW-PUNCT-09 | A tsheg never follows a shad, and a shad is not tripled. | ✗ ཡིན།་ཁོ · ཡིན།།། | `།་` ; `།{3}` not part of །། །། | AUTO: delete the tsheg; །།། → །། | R12, K | high |
| NEW-PUNCT-10 | Invisible characters inside Tibetan text (zero-width space U+200B, ZWNJ, ZWJ, word joiner U+2060, BOM U+FEFF, soft hyphen) break syllable matching. | — | code points | AUTO, invisible, in the normalisation step (with ORTH-01/02). Keep U+00A0 and U+0F0C. | K (web copy-paste) | high |
| NEW-PUNCT-11 | The emphasis marks ༵ (U+0F35) and ༷ (U+0F37) and the honorific mark ༸ (U+0F38) are not part of the spelling. Software must ignore them when comparing text. | ✓ ༸གོང་ས · རྒྱལ༵་བ | strip for matching, keep in output | GUARD (validator, particle rules, word lists) | R12 (quotes the Unicode rule) | high |
| NEW-PUNCT-12 | Shorthand contractions (བསྐུངས་ཡིག) are intentional in notes and letters. | ✓ བཀྲིས · ཐཾད · རྡོེ | `05-abbreviations.json` after normalisation | GUARD for ORTH-07 / ORTH-11 / NEW-SPELL-05; FLAG "abbreviation of བཀྲ་ཤིས" only in a formal style. Never AUTO. | BS | high |
| NEW-PUNCT-13 | The head mark ༄༅ opens a text or page: order ༄ then ༅ (up to three ༅), then a double shad. | ✓ ༄༅། ། ✗ ༅༄ · ༄༅ in mid-sentence | ༅ before ༄; ༄ not at the start of a line | AUTO for the order; FLAG mid-line. Extends PUNCT-13 (whitelist). | R12 | medium |
| NEW-PUNCT-14 | ༴ (bsdus rtags) means "and so on / ditto" after the first syllables of a repeated phrase. | ✓ ཕྱག་འཚལ་ལོ༴ | — | GUARD: a sentence that ends in ༴ is not unfinished | R12 | medium |
| NEW-PUNCT-15 | Western "!" and "?" after Tibetan are a style matter in chat; ";" and ":" inside a Tibetan sentence are almost always wrong (":" may be a typed visarga ཿ or gter shad ༔). | ✗ དཔེར་ན: | `:` or `;` between Tibetan syllables | FLAG (PUNCT-11 covers . , ? !) | K, ORTH-06 | low |

---

## 6. Sentence-level checks without parsing (NEW-SENT)

Several items the brief lists here are filed where their data lives: question word + question ending = NEW-VERB-05;
ཡིན / ཡོད confusion = NEW-VERB-20/21; comparison = NEW-VERB-18/19; conditional = NEW-PART-17; reported speech =
NEW-VERB-23/24; cause = NEW-PART-19, NEW-VERB-15/16; two finite verbs with no connective = PUNCT-04 (exists) +
NEW-VERB-02.

| ID | Rule | ✓ / ✗ | Detect | Action and reason | Source | Conf. |
|---|---|---|---|---|---|---|
| NEW-SENT-01 | Case particles and connectives are never doubled. | ✗ ཁོང་གི་གི་དེབ · ངས་ངས · བོད་ཀྱི་ཀྱི ✓ ཡང་ཡང · སོ་སོ · རེ་རེ · ལ་ལ · སུ་སུ · ཁག་ཁག · ཙམ་ཙམ · ན་ན | same syllable twice, syllable ∈ {གི ཀྱི གྱི གིས ཀྱིས གྱིས ཀྱང ཏུ ནི ཏེ སྟེ ཅིང ཞིང ཤིང ཚོ རྣམས}; also joined འི + འི (པའིའི) | AUTO delete one. Not in the list on purpose: ལ (ལ་ལ "some"), ན (ན་ན "if ill"), སུ (སུ་སུ "who all"), ཡང, དུ, ནས, དང (FLAG only), all verbs and adjectives (ཆུང་ཆུང, འགྲོ་འགྲོ). | K; LIVE (ལ་ལ and ན་ན are untouched today) | high |
| NEW-SENT-02 | A prose sentence does not end in a genitive, an ergative, the topic ནི or a la-don. | ✗ …ཁོང་གི། · …ངའི། · …དེ་ནི། (end of text) | syllable before the last sentence-final shad of the text ∈ {གི ཀྱི གྱི, joined འི, ནི, ཏུ དུ} or (གིས ཀྱིས) not after a verb | FLAG "the sentence looks unfinished". Guards: imperative གྱིས / གིས; spoken V + གིས (NEW-GUARD-05); verse; headings; texts that end in ༴; short answers like ངའི། in chat (min. 4 syllables). | K | medium |
| NEW-SENT-03 | A text does not end in a subordinating connective. | ✗ …ཡིན་ན། · …བྱས་ཏེ། · …ཡིན་ཙང་། as the last words | last syllable ∈ {ན ནས ཏེ སྟེ དེ(after ད) ཅིང ཞིང ཤིང ཀྱང ཡང རུང མོད ཙང སྟབས དུས སྐབས ཚེ} | FLAG low priority (afterthought clauses are normal in speech; live typing is often unfinished). Run only on a completed text, not while typing. PUNCT-05 keeps clause shads inside the text legal. | K | low |
| NEW-SENT-04 | Words that mean "(not) any" need a negative verb in their clause: སུ་ཡང, གང་ཡང, ཅི་ཡང, ག་རེ་ཡང, ག་པར་ཡང, གཅིག་ཀྱང, རྩ་བ་ནས, གཏན་ནས, ཁྱོན་ནས. | ✓ སུ་ཡང་མི་འདུག · གཅིག་ཀྱང་མེད ✗ སུ་ཡང་འདུག | the trigger, then no མ མི མེད མིན before the clause end | FLAG. Correct positives: …ཡང་རུང / ཡང་ཆོག / ཡང་འགྲིག ("any is fine"), ནམ་ཡང "always" in older style (kept off the list). | K | medium |
| NEW-SENT-05 | The receiver of giving, telling and showing takes ལ / ར. | ✓ ངས་ཁོ་ལ་དེབ་སྤྲད ✗ ངས་ཁོ་དེབ་སྤྲད | ergative pronoun + bare pronoun or person word directly after + ≤3 syllables + (སྤྲད སྤྲོད བྱིན སྟེར ཕུལ གནང བཤད ལབ ཞུས བསྟན བཏང བསྐུར) | FLAG → add ལ (or joined ར). The catalogue has the destination la-don (CASE-17) but not the receiver. | 01 §3 (recipient + ལ), K | medium |
| NEW-SENT-06 | Guards for the first-person evidential rules (VERB-PER-*): ངའི / ང་ཚོའི + noun is a third-person subject; ང་ལ … འདུག is correct ("I find I have"); ང + involuntary verb + གི་འདུག is correct. | ✓ ངའི་ཨ་མ་སྨན་པ་རེད · ང་ལ་དངུལ་འདུག · ང་མགོ་ན་གི་འདུག | first-person test must match ང / ངས / ང་ཚོ / ང་ཚོས as whole words not followed by a genitive, and skip clauses with ང་ལ / ངར | GUARD | WG (testimonial འདུག), T&D | high |
| NEW-SENT-07 | The same two or more syllables typed twice in a row (dittography). | ✗ སློབ་གྲྭར་སློབ་གྲྭར་ཕྱིན ✓ ག་ལེ་ག་ལེ · ཡག་པོ་ཡག་པོ · ལགས་སོ་ལགས་སོ · རིམ་པ་རིམ་པ | A་B་A་B with B not a shad; skip when A་B is an adjective, adverb or interjection (list) | FLAG | K | medium |
| NEW-SENT-08 | A text does not begin with a bound particle. | ✗ གི་དེབ་འདི… · ལ་ཕྱིན… | first syllable of the text ∈ {གི ཀྱི གྱི གིས ཀྱིས གྱིས ཏུ ནི ཀྱང ཅིང ཞིང} | FLAG (the selection may have cut a sentence; PUNCT-12 covers the same after a shad). Not ལ / ནས / དང / ཡང / དུ / སུ / དེ (words). | K | medium |
| NEW-SENT-09 | A quotation in marks is closed by ཞེས / ཅེས (written) or ཟེར / ལབ (spoken). | ✓ “ང་འགྲོ་གི་ཡིན།” ཞེས་བཤད། | closing quote mark not followed within 2 syllables by ཞེས ཅེས ཟེར ལབ གསུངས | HINT (titles and scare quotes are common) | DL (speech marks) | low |
| NEW-SENT-10 | Very long stretch with no shad. | — | more than about 60 syllables between shads | FLAG, style only | K | low |

---

## 7. Summary

### 7.1 Count of new rules

| Area | IDs | Rows | AUTO first | FLAG first | GUARD first | HINT | pointer to another rule |
|---|---|---|---|---|---|---|---|
| 0. Guards from live false alarms | NEW-GUARD-01…06 | 6 | 0 | 0 | 6 | 0 | 0 |
| 1. Particles | NEW-PART-01…27 | 27 | 7 | 12 | 6 | 2 | 0 |
| 2. Plurals, pronouns, numbers, dates | NEW-NUM-01…08, 10…26 | 25 | 13 | 7 | 3 | 1 | 1 |
| 3. Verbs and auxiliaries | NEW-VERB-01…25 | 25 | 9 | 15 | 1 | 0 | 0 |
| 4. Spelling | NEW-SPELL-01…12 | 12 | 8 | 3 | 0 | 0 | 1 |
| 5. Punctuation and typography | NEW-PUNCT-01…15 | 15 | 5 | 3 | 7 | 0 | 0 |
| 6. Sentence level | NEW-SENT-01…10 | 10 | 1 | 7 | 1 | 1 | 0 |
| **Total** | | **120** | **43** | **47** | **24** | **4** | **2** |

Counted by script (`scratchpad/probe/count.js`): each row is filed under the first action word in its Action cell, so "AUTO in frame X, FLAG otherwise" counts as AUTO first and "GUARD + low FLAG" as GUARD first.

### 7.2 Top 15 by expected value

Order = (how often it should fire on real text) × (how safe it is) × (does it close a measured gap).

| # | Rule | Why |
|---|---|---|
| 1 | NEW-GUARD-01 | Verified: today the code rewrites ཀྲུང་གོ།, འཁོར་ལོ།, ཡི་དམ།, ཐུགས་དམ།, བུ་རམ།, any noun ending in རོ / སོ / ངོ at a sentence end. These are common words; each is a visible false alarm. |
| 2 | NEW-SPELL-05 | Merged syllables are the largest gap (252 errors, 0 fixed). Splitting off a function word whose allomorph agrees with the left part is checkable by letters. |
| 3 | NEW-PART-20 | Verified wrong fix (རྣམ་ཀྱི → རྣམ་གྱི). The same test recovers part of the 47 "la-don སུ" misses, because སུ after a word that only lacks its ས is not "who". |
| 4 | NEW-GUARD-02, -03, -04 | Verified false alarms: ཡ་གི, མ་གི, ག་གི, གི་གུ, ཡང་སྲིད, ཡང་རྩེ, ཡང་ཐོག, ཡང་མེས, གྱིས་ཤིག. Three small list changes. |
| 5 | NEW-VERB-12 | Verified wrong fix (འགྲོ་གིས་ཡོད → འགྲོས་ཡོད). One ordering change plus a verb-table test. |
| 6 | NEW-PUNCT-01 | The missing final shad is 63 measured misses; the conditions here keep it from firing on headings, ༔ texts and non-Tibetan endings. |
| 7 | NEW-VERB-13 + NEW-PART-11 | རེད typed རེ, and ག་རེ typed ག་རེད: one-letter slips on the two most frequent words of spoken Tibetan; closed frames. |
| 8 | NEW-PART-19 | པས / བས / པར / བར / པའི / བའི reuse the པ / བ table that CASE-14 already needs; no new data. |
| 9 | NEW-VERB-03 | Spoken question particle by final letter (འདུག་གས, སོང་ངས, ཡིན་པས): three letters decide it, only at a sentence end. |
| 10 | NEW-SPELL-07 + NEW-SPELL-03 | A reviewed wrong → right list (136 strings) and the wa-zur compounds address the "spelling inside a syllable" gap (104 errors) without a model. |
| 11 | NEW-NUM-10, -11, -14, -15, -17 | Number words are a closed system: tens, decade connectors, 15 / 18, hundred vs eight, ordinals. Generated table in `05-numbers.json`. |
| 12 | NEW-PUNCT-08, -09, -10 | Space after a tsheg, tsheg after a shad, zero-width characters: invisible or near-invisible damage that also makes every other rule miss. |
| 13 | NEW-SENT-01 + NEW-NUM-08 | Doubled particles (གི་གི, ངའི་གི, ངས་ཀྱིས): safe AUTO with a short whitelist of real reduplications. |
| 14 | NEW-VERB-18 | ཆེན་པོ་ཤོས → ཆེ་ཤོས and the like: closed adjective list, no correct look-alike. |
| 15 | NEW-VERB-20, -21, -22 | ཡིན for ཡོད and the reverse, and ང་ལ … དགོས: classic learner errors the brief names; FLAG with tight frames. |

### 7.3 What is unverified (be careful here)

1. **No native speaker has seen any of this.** All ✓ / ✗ examples are mine unless a source key other than K / T&D is given.
2. **T&D (Manual of Standard Tibetan) was not re-opened.** Everything marked T&D is from memory: the question-particle
   allomorph table (NEW-VERB-03), stems before modals (NEW-VERB-06), མ + verb + གོང་ལ (NEW-VERB-17), ཆུ་ཚོད་དང་པོ vs
   ཆུ་ཚོད་གཅིག (NEW-NUM-24), comparative stems (NEW-VERB-18/19). The web sources that I could open confirm only that
   གས / པས / ངས exist and are spoken-only (THL), the copula table (WG) and "no particle after a question word" (a search
   snippet of the MSU textbook; the page itself returned 403).
3. **The ཤ part of "no shad after ཀ ག ཤ"** was not found in any source (NEW-PUNCT-02). Left as a guard.
4. **གོ as an imperative / hortative particle** (in the brief) was not confirmed; left out.
5. **The ཅུ / བཅུ rule** is stated in one lesson summary (SS) and matches the Wikipedia forms; the Wikipedia page itself has
   an inconsistent line for 31, so the generated table follows the regular pattern. The "རྩ after every decade in
   classical texts" guard is from general knowledge (སུམ་ཅུ་རྩ་གསུམ).
6. **`05-homophones.json` (141 sets) and `05-fixed-spellings.json` (136 + 14 + 14)** are compiled from general knowledge;
   no web page lists Tibetan confusables (searched in English and Tibetan). The published error taxonomy (MATEC 2021)
   stayed behind a 403, as in research file 04. Treat every "AUTO" in those files as "AUTO after review".
7. **`05-abbreviations.json`** came through a summarising fetch of the BabelStone page; 93 of the page's 306 pairs were
   kept. Mark order in the contracted forms must be re-checked against the page.
8. **`05-legal-stacks.json`** restates research file 04 and the traditional prefix tables; it was not re-diffed against the
   eroux CC0 lists in this session.
9. **NEW-GUARD-01 layer (b)** (fire the sentence-final rule only after a verb / auxiliary) will lower the measured 86 / 90
   on sentence-final particles by an unknown amount; it needs a run of `tibetan-rules-coverage.mjs`.
10. The probe runs used the `tib-false-alarms` worktree code read-only (ts-node, transpile-only). Other branches may
    already guard some of these cases; I did not check the other worktrees' code.
11. Rules I looked for and could not make safe (so they are HINT or absent): demonstrative order (འདི་དེབ), a general
    "missing ergative", ཁོ / ཁོང choice, གཅིག / ཅིག, and "sentence has no verb" as a general test (replaced by the narrower
    NEW-SENT-02 / -03).
