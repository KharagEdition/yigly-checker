# 01 — Case system and suffix-dependent particles (རྣམ་དབྱེ་བརྒྱད / ཕྲད)

Scope: written Modern Standard / literary Tibetan. Engine: TypeScript, runs after the model.
Verdicts: **VERIFIED** (a source below supports it), **WRONG** (correction + source), **UNVERIFIED**
(no source found or source silent; send to the native reviewer). "Std" means standard textbook
knowledge that I could not tie to a fetched page; treat it as UNVERIFIED-leaning.

## Sources

| ID | Source | What it supports |
|---|---|---|
| S1 | Yangchen Drubpé Dorje, *Magical Wish-fulfilling Tree* (Sum rtags commentary), tr. Adam Pearcey, Lotsawa House — https://www.lotsawahouse.org/tibetan-masters/yangchen-drubpe-dorje/magical-wish-fulfilling-tree (CC BY-NC; restated here, not copied) | Letter-by-letter allomorph lists for every particle below, the ཞེས-after-ས exception, pa/ba, ནས/ལས |
| S2 | Wikipedia, *Modern Lhasa Tibetan grammar* — https://en.wikipedia.org/wiki/Modern_Lhasa_Tibetan_grammar | Modern case uses: absolutive, ergative (transitive, mental/verbal, perceiver), oblique ལ/ར for indirect object, place, time, possessor with ཡོད; ablative ནས can mark an agent; གི་ཡོད / གི་རེད auxiliaries |
| S3 | Zhang Liansheng 1986, *The puzzle of da-drag in Tibetan* — https://libmast.utm.my/Record/ntu-10356%2F178878 | da-drag was removed from spelling in the 9th-century standardisation |
| S4 | DeLancey, *"Optional" "Ergativity" in Tibeto-Burman languages* — https://rune.une.edu.au/web/handle/1959.11/15895 | Ergative marking is "optional", driven by agentivity, perfectivity and contrast |
| S5 | Tournadre 1991, *The rhetorical use of the Tibetan ergative*, LTBA 14.1 (cited via S4/search, not read) | Ergative on an intransitive subject for contrastive focus in spoken Lhasa |
| S6 | Local probe of `backend/src/utils/tibetan/particles.ts` + `rule-fixes.ts` with ts-node (no service called) | Two live bugs, see "What is already built" |

Pages tried and blocked (403/404): MSU *Basic Tibetan* open book chapters, rywiki.tsadra.org entries,
Wiktionary particle entries. Re-try from a browser if you want a second source for S1's lists.

---

## Check of the team spec (sections 2, 3, 4 of `teamdoc/spec.txt`)

| # | Claim (spec) | Verdict | Correction / note | Source |
|---|---|---|---|---|
| 2.1 | Ten suffixes ག ང ད ན བ མ འ ར ལ ས | VERIFIED | — | S1 |
| 2.2 | Open syllable behaves like a syllable ending in འ | VERIFIED | S1 groups "ending in འ or no suffix" for every particle | S1 |
| 2.3 | Post-suffix ས only after ག ང བ མ | VERIFIED | (Std) | S1 (suffix chapter), Std |
| 2.4 | With post-suffix ས the syllable counts as ending in ས | VERIFIED | ཐབས་ཀྱི, ལེགས་སུ, གངས་ཀྱིས | Std, consistent with S1 |
| 2.5 | da-drag after ན ར ལ | VERIFIED | — | S1, S3 |
| 2.6 | Examples ཀུནད, གྱུརད, རྩལད | PARTLY | ཀུན and གྱུར are consistent with frozen ཀུན་ཏུ, གྱུར་ཅིག. རྩལད is UNVERIFIED | S1, Std |
| 2.7 | "Rarely written, specific lexical items keep da-drag behaviour" | VERIFIED, needs narrowing | da-drag left the spelling in the 9th century (S3). Modern writers do **not** apply it productively; it survives only in frozen words. Safe list: ཀུན་ཏུ, ཤིན་ཏུ. Likely but UNVERIFIED: གྱུར་ཅིག / གྱུར་ཏོ / གྱུར་ཏེ (classical, still in prayers), བྱོན་ཏེ, ཕྱིར་ཏུ | S3, Std |
| 2.8 | da-drag triggers ཏུ ཀྱང ཅིང ཅེས ཅིག | INCOMPLETE | Also ཏེ (ལྷག་བཅས), ཏོ (final), ཏམ (question), པ/པོ (nominaliser) | S1 |
| 3.1 | Eight cases, numbering and names | VERIFIED | S1 calls the third case "agentive" (byed sgra) | S1 |
| 3.2 | Case 1 = bare stem; intransitive subject and transitive object | VERIFIED | — | S2 |
| 3.3 | Case 2 (las su bya ba) uses la-don, "target or goal of action or motion" | PARTLY | In modern prose the direct object of most transitive verbs is **unmarked** (case 1). La-don on an object appears with verbs like ལྟ "look at", ཕན "help", རོགས་བྱེད, བརྡུང "beat". Goal of motion is usually classed as case 7 / allative in modern grammars | S2, Std |
| 3.4 | Case 3 forms གིས ཀྱིས གྱིས **འིས** ཡིས | WRONG (form) | After open/འ the ergative is a joined ས (དེས, ཁོས, ཁོ་ཚོས), never written འིས. ཡིས only in verse | S1, S2 |
| 3.5 | Case 4 (dgos ched) uses la-don, also ཆེད་དུ, དོན་དུ, ཕྱིར | VERIFIED | The analytic markers are modern/lexical, not Sum cu pa cases | S1, Std |
| 3.6 | Case 5 = ནས and ལས | VERIFIED | — | S1 |
| 3.7 | Case 6 = གི ཀྱི གྱི འི ཡི | VERIFIED | — | S1, S2 |
| 3.8 | Case 7 = la-don, place and time | VERIFIED | Modern: ལ / ར for place and time | S1, S2 |
| 3.9 | Case 8 vocative ཀྱེ, ཀྭ་ཡེ, ཝ་ཡེ | PARTLY | ཀྱེ is the textbook form (Std). ཀྭ་ཡེ, ཝ་ཡེ UNVERIFIED. No allomorphy, nothing to code | Std |
| 3.10 | Genitive/ergative matrix: ག ང → གི/གིས; ད བ ས → ཀྱི/ཀྱིས; ན མ ར ལ → གྱི/གྱིས; open/འ → འི, ས (ཡི, ཡིས in verse) | VERIFIED | — | S1, S2 |
| 3.11 | "100% deterministic" | PARTLY | The *form* is deterministic. Whether a syllable *is* a genitive is not: the imperfective auxiliary གི in ཟ་གི་ཡོད, འགྲོ་གི་རེད stays གི after an open verb. The spec's matrix would turn it into འགྲོའི — wrong | S2 |
| 3.12 | འ-final: འ dropped, particle attached (དགའི, དགས) | VERIFIED (outputs), wording off | Genitive: one འ only, དགའ+འི → **དགའི**. Ergative and la-don ར: the stem's འ is dropped, དགའ+ས → **དགས**, དགའ+ར → **དགར** (lexical evidence: བཀས་བཅད "decree", མཐར་ཕྱིན "completed", ནམ་མཁར). Final/question/concessive: དགའོ, དགའམ, དགའང. Rule wording UNVERIFIED against a printed grammar | Std + lexical |
| 3.13 | ལ and ན do not change | VERIFIED | — | S1 |
| 3.14 | La-don: ས → སུ; ག བ da-drag → ཏུ; ང ད ན མ ར ལ → དུ; open/འ → ར or རུ | VERIFIED | རུ is metrical/emphatic; prose uses joined ར | S1 |
| 3.15 | ནས and ལས do not change | VERIFIED | — | S1 |
| 3.16 | ནས: leaving a place, start time, "among" (ནང་ནས), "having done" | VERIFIED | S1: ནས alone marks inclusion ("from among"); S2: ablative ནས. Clause chaining with ནས is Std | S1, S2 |
| 3.17 | ནས as "emphatic ergative in narrative prose" | PARTLY | S2: ནས can mark an agent. In modern writing this is typical for institutions and officials (སྲིད་གཞུང་ནས་གཏན་འབེབས་བྱས), not general emphasis | S2, Std |
| 3.18 | ལས: comparison, "except" (ལས་མེད), material source | VERIFIED | S1: ལས separates from something *dissimilar*, ནས from something *similar*. Note ལས is also the noun "work / karma" (ལས་ཀ, ལས་ཁུངས) | S1 |
| 4.1 | Final particle: གོ ངོ དོ ནོ བོ མོ འོ རོ ལོ སོ; ཏོ after da-drag | VERIFIED | འོ is joined: བྱའོ, དགའོ | S1 |
| 4.2 | Concessive: ཀྱང after ག ད བ ས da-drag; ཡང after ང ན མ འ ར ལ; open → ཡང or འང | VERIFIED | S1 puts suffix-འ with open syllables (ཡང / འང) | S1 |
| 4.3 | ལྷག་བཅས: ད → དེ; ན ར ལ ས da-drag → ཏེ; ག ང བ མ འ open → སྟེ | VERIFIED | — | S1 |
| 4.4 | ཅིང / ཞིང / ཤིང (ག ད བ da-drag / others and open / ས) | VERIFIED | — | S1 |
| 4.5 | Quotative after ས = **ཞེས** | VERIFIED | S1 states it as the special exception: ཤེས is avoided because it is the verb "know". So ཅེས after ག ད བ da-drag, **ཞེས everywhere else including ས** | S1 |
| 4.6 | ཅེ་ན / ཞེ་ན / ཤེ་ན | UNVERIFIED | Not in S1. Classical "if (one) says"; rare in modern prose. Do not code | — |
| 4.7 | ཅིག/ཞིག/ཤིག column for ང ན མ འ ར ལ open = **ཤིག** | WRONG | ཞིག after ང ན མ འ ར ལ and open; ཤིག only after ས; ཅིག after ག ད བ da-drag | S1 |
| 4.8 | Imperative after open takes ཤིག "in classical style" | WRONG (per S1) | S1 gives one distribution for ཅིག/ཞིག/ཤིག, no separate imperative rule. Whether modern writers use ཤིག after open imperatives is UNVERIFIED — ask the reviewer before coding the imperative case | S1 |
| 4.9 | Question particle: གམ ངམ དམ ནམ བམ མམ འམ རམ ལམ སམ ཏམ | VERIFIED except མམ | S1 lists no form after མ; མམ by analogy is UNVERIFIED | S1 |
| 4.10 | ནི and དང never change | VERIFIED | — | S2 (དང), Std |
| 4.11 | Nominaliser: ག ད ན བ མ ས → པ/པོ; ང འ ར ལ open → བ/བོ | VERIFIED for verb stems + da-drag → པ | S1 adds that པ "is good" where the syllable count is even (UNVERIFIED in practice). **Big exceptions**: adjective -པོ ignores the rule (དཀར་པོ, དམར་པོ, བཟང་པོ, སྔོན་པོ, དྲོ་པོ, གསལ་པོ); person/place -པ is fixed (ཞིང་པ, ལྷ་ས་པ, བོད་པ). Only apply to a **known verb stem** + nominaliser | S1 |
| 4.12 | Negation: མི with present/future, མ with past; prohibitive = མ + present stem | VERIFIED (Std), example WRONG | The "invalid" example མ་སོང is a correct past negative ("did not go"). The prohibitive is མ་འགྲོ / མ་བྱེད (present stem), not མ་ཕྱིན; but you cannot tell an imperative from a past from the letters alone. Belongs to the verb-tense file (02) | Std |

**Biggest errors in the spec:** ཤིག instead of ཞིག after ང ན མ འ ར ལ / open (4.7, 4.8); ergative
"འིས" (3.4); the matrix rewriting the imperfective གི into འི (3.11); and the pa/ba rule stated without
its lexical exceptions (4.11). The ཞེས-after-ས claim, which looked suspicious, is **correct**.

---

## What is already built (particles.ts, rule-fixes.ts)

| Particle | Built? | Notes |
|---|---|---|
| Genitive གི ཀྱི གྱི / འི | Yes, auto-applied | Imperfective གི before ཡོད རེད ཡིན མེད འདུག མིན མ མི is protected (AUX set) |
| Ergative གིས ཀྱིས གྱིས / ས | Yes, auto-applied | Skips the ergative at sentence end (imperative གྱིས) |
| La-don ཏུ དུ སུ / ར | Yes, auto-applied except སུ | སུ "who" kept risky; exceptions ཤིན་ཏུ, དུ་བ, དུ་མ, རུ་ཁག |
| Concessive ཀྱང ཡང འང | Yes, auto-applied | Exceptions འོན་ཀྱང, ཆག་ཡང, ཡང་པོ ... |
| Connective ཅིང ཞིང ཤིང | Detect only (risky) | ཞིང་ཁ, ཤིང་ཏོག exceptions |
| Final particle / question | Yes | ཏོ accepted after ར |
| ལྷག་བཅས སྟེ ཏེ དེ | **No** | Only listed in DEPENDENT_FORMS |
| Quotative ཅེས ཞེས | **No** | New |
| ཅིག ཞིག ཤིག | **No** | New |
| པ / བ nominaliser | **No** | New (needs verb list) |
| ergative on intransitive, missing la-don, ནས/ལས | **No** | New (word list / meaning) |

### Two live bugs found by probing (S6) — fix before adding new rules

1. **འ-final syllables get a double འ or keep a forbidden འ.** `applyTibetanRuleFixes` turns
   `དགའ་གི་སེམས` → `དགའའི་སེམས`, `བཀའ་གིས་བཅད` → `བཀའས་བཅད`, `མཐའ་དུ་ཕྱིན` → `མཐའར་ཕྱིན`.
   Correct: `དགའི`, `བཀས`, `མཐར`. Cause: for class `འ` the joined form is appended to the anchor
   unchanged. Fix: when `cls === 'འ'`, genitive suffix is `ི` (anchor + `ི`), and ergative / la-don
   replace the final `འ` with `ས` / `ར`. All three are applied automatically today (risky = false).
2. **Frozen da-drag word corrupted.** `ཀུན་ཏུ་བཟང་པོ` → `ཀུན་དུ་བཟང་པོ` (also `ཕྱིར་ཏུ` → `ཕྱིར་དུ`).
   ཀུན་ཏུ "always / everywhere" is one of the most common words in literary Tibetan. Cause: the la-don
   exception list has ཤིན only. Fix: add ཀུན (and keep any word on the da-drag list, CASE-13) to the
   ཏུ exception; regression test with ཀུན་ཏུ.

---

## 1. The eight cases (Sum cu pa) and their modern use

| # | Name | Particles | Meaning in modern prose | Source |
|---|---|---|---|---|
| 1 | ངོ་བོ་ཙམ / མིང་ཙམ | none | Intransitive subject, transitive object, experiencer of emotion | S1, S2 |
| 2 | ལས་སུ་བྱ་བ | la-don (སུ ར རུ དུ ན ལ ཏུ) | Object/goal of the action; in modern prose mostly the result of a change: ཆུ་འཁྱག་རོར་གྱུར "water turned to ice", ཡི་གེ་བོད་ཡིག་ཏུ་བསྒྱུར "translated into Tibetan" | S1, Std |
| 3 | བྱེད་སྒྲ | གིས ཀྱིས གྱིས ས (ཡིས) | Agent of transitive / mental / verbal verbs, perceiver; instrument; cause | S1, S2 |
| 4 | དགོས་ཆེད | la-don; also ཆེད་དུ, དོན་དུ, ཕྱིར | Purpose, beneficiary: ཤིང་འཚོང་བར་འགྲོ "go to sell wood" | S1, Std |
| 5 | འབྱུང་ཁུངས | ནས, ལས | Source, "from", comparison ("than"), "except" | S1 |
| 6 | འབྲེལ་སྒྲ | གི ཀྱི གྱི འི (ཡི) | Possession, attribution, relative clause link (ཡོད་པའི་དཔེ་དེབ) | S1, S2 |
| 7 | རྟེན་གནས | la-don | Place, time, indirect object, possessor with ཡོད | S1, S2 |
| 8 | བོད་སྒྲ | ཀྱེ (Std) | Address | Std |

## 2. Allomorphs by final letter (one table)

"da" = da-drag (only frozen words in modern writing, see CASE-13). Open = no suffix. Suffix-འ is the
same as open except for the joining rule (CASE-04).

| Particle | ག | ང | ད | ན | བ | མ | ར | ལ | ས (incl. post-ས) | འ | open | da | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Genitive | གི | གི | ཀྱི | གྱི | ཀྱི | གྱི | གྱི | གྱི | ཀྱི | ི joined (དགའི) | འི joined | ཀྱི | S1 |
| Ergative | གིས | གིས | ཀྱིས | གྱིས | ཀྱིས | གྱིས | གྱིས | གྱིས | ཀྱིས | ས replaces འ (བཀས) | ས joined | ཀྱིས | S1, S2 |
| La-don (variable) | ཏུ | དུ | དུ | དུ | ཏུ | དུ | དུ | དུ | སུ | ར replaces འ (མཐར) | ར joined (རུ verse) | ཏུ | S1 |
| La-don ལ, ན | ལ / ན after everything | | | | | | | | | | | | S1 |
| Concessive | ཀྱང | ཡང | ཀྱང | ཡང | ཀྱང | ཡང | ཡང | ཡང | ཀྱང | ཡང / འང | ཡང / འང | ཀྱང | S1 |
| ལྷག་བཅས | སྟེ | སྟེ | དེ | ཏེ | སྟེ | སྟེ | ཏེ | ཏེ | ཏེ | སྟེ | སྟེ | ཏེ | S1 |
| Connective | ཅིང | ཞིང | ཅིང | ཞིང | ཅིང | ཞིང | ཞིང | ཞིང | ཤིང | ཞིང | ཞིང | ཅིང | S1 |
| Quotative | ཅེས | ཞེས | ཅེས | ཞེས | ཅེས | ཞེས | ཞེས | ཞེས | **ཞེས** | ཞེས | ཞེས | ཅེས | S1 |
| Indef./imperative | ཅིག | ཞིག | ཅིག | ཞིག | ཅིག | ཞིག | ཞིག | ཞིག | ཤིག | ཞིག | ཞིག | ཅིག | S1 |
| Sentence-final | གོ | ངོ | དོ | ནོ | བོ | མོ | རོ | ལོ | སོ | འོ joined | འོ joined | ཏོ | S1 |
| Question / "or" | གམ | ངམ | དམ | ནམ | བམ | མམ (UNVERIFIED) | རམ | ལམ | སམ | འམ joined | འམ joined | ཏམ | S1 |
| Nominaliser (verb stems) | པ | བ | པ | པ | པ | པ | བ | བ | པ | བ | བ | པ | S1 |
| Conditional ན, ནི, དང, ནས, ལས, ལ | invariant | | | | | | | | | | | | S1 |

Joined forms after open/འ are written without a tsheg: ཁོའི, ཁོས, ཁོར, བྱའོ, ཡིན་ནམ but བྱའམ.

## 3. When la-don is required in modern writing

| Use | Rule | Correct | Wrong | Source |
|---|---|---|---|---|
| Destination after a motion verb | Place noun + ར/ལ (or ཏུ/དུ/སུ in formal prose) before འགྲོ ཕྱིན སོང ཡོང ཡོང་ སླེབས ཕེབས བྱོན ལོག འཁོར | སློབ་གྲྭར་འགྲོ "go to school"; ལྷ་སར་སླེབས "reached Lhasa" | སློབ་གྲྭ་འགྲོ (colloquial; in writing an error) | S2 (oblique for place with movement), Std |
| Time point | Clock time, day, year + ལ | ཆུ་ཚོད་བརྒྱད་ལ "at eight"; ལོ་ ༢༠༢༦ ལ | ཆུ་ཚོད་བརྒྱད་སློབ་གྲྭར་འགྲོ | S2 (oblique for time) |
| Location with existence verbs | Place + ལ/ན before ཡོད འདུག མེད གནས བཞུགས སྡོད | ཁང་པའི་ནང་ལ་མི་ཡོད | ཁང་པའི་ནང་མི་ཡོད (spoken OK; written weak) | S2 |
| Indirect object / recipient | Recipient + ལ with སྤྲོད སྟེར གནང ཞུ འབུལ བཤད ལབ སྐད་ཆ་དྲིས བསྟན | ངས་ཁོ་ལ་དེབ་སྤྲད | ངས་ཁོ་དེབ་སྤྲད | S2 |
| Possessor with ཡོད / མེད / འདུག | Possessor + ལ | ཚེ་རིང་ལ་མོ་ཊ་ཡོད "Tsering has a car" | ཚེ་རིང་གིས་མོ་ཊ་ཡོད | S2 |
| Experiencer of need/feeling verbs | Experiencer + ལ with དགོས ཕོག ན (hurt) གོ (understand, modern) | ང་ལ་དེབ་དགོས | ངས་དེབ་དགོས | S2, Std |
| Result of change / purpose | Noun or verb-nominaliser + ར/དུ/ཏུ | བོད་ཡིག་ཏུ་བསྒྱུར; ཉོ་བར་འགྲོ "go to buy" | ཉོ་བ་འགྲོ | S1, Std |

## 4. The ergative (བྱེད་སྒྲ)

Required:
- Agent of a transitive verb in the past/perfective: ངས་ཁ་ལག་བཟས "I ate". Missing it here is an error
  in writing (S2, S4: perfectivity is the main trigger).
- Agent of verbs of saying and mental action, and the perceiver: ཁོས་བཤད, ངས་མཐོང (S2).
- Instrument: པིར་གྱིས་བྲིས "wrote with a pen" (S1).

Optional (do NOT flag a missing ergative):
- Present / habitual / future transitive clauses: ཁོ་ཡི་གེ་འབྲི་གི་ཡོད and ཁོས་ཡི་གེ་འབྲི་གི་ཡོད both
  occur. S4 says marking depends on perfectivity and contrast; the exact past-obligatory / present-optional
  split for **written** Standard Tibetan is UNVERIFIED — reviewer to confirm. Literary prose tends to mark.

Wrong:
- Intransitive (motion, posture, state) subjects: ཁོ་ཚོས་ཉིན་རེར་སློབ་གྲྭ་འགྲོ་གི་ཡོད →
  ཁོ་ཚོ་ཉིན་རེར་སློབ་གྲྭར་འགྲོ་གི་ཡོད (two fixes: drop ས, add ར).
- Subject of copula / existential: ཁོས་སློབ་ཕྲུག་ཡིན → ཁོ་སློབ་ཕྲུག་ཡིན. Possessor: ཁོས་དངུལ་ཡོད → ཁོ་ལ་དངུལ་ཡོད.

Exceptions that make "ergative + intransitive" correct:
- **Cause** (instrumental of cause): ནད་ཀྱིས་ཤི "died of illness"; གྲང་མོས་འཁྱགས "froze from the cold";
  ཆར་པས་ཆུ་ལོག་བྱུང. The marked noun is not the subject. (Std)
- **Contrastive focus** in speech: ཁོས་སླེབས་པ་རེད "*he* (not someone else) arrived" (S5). Rare in prose.
- Pronoun + ས inside a longer clause where a transitive verb follows later
  (ཁོས་སློབ་གྲྭར་འགྲོ་སྐབས་དེབ་ཁྱེར "when going to school he took the book") — the agent belongs to ཁྱེར.
  This is why the check must look at the **clause-final** verb, not the next verb.

Verb classes: `01-verb-classes.json` (80 transitive-type, 80 intransitive-type, plus "both").

## 5. Common confusions

| Confusion | Example wrong → right | How to catch |
|---|---|---|
| Genitive for ergative (same stem + ས) | ཁོང་གི་ཡི་གེ་བྲིས་སོང → ཁོང་གིས་ཡི་གེ་བྲིས་སོང | (c) meaning: a genitive must be followed by a noun; a pronoun + གི directly followed by a noun is fine (ཁོང་གི་ཡི་གེ "his letter"). Report only |
| Ergative for genitive | ངས་ཨ་མ་ན་གི་འདུག → ངའི་ཨ་མ | (c), report only |
| ནས for ལས in comparison | ཁོ་ང་ནས་ཆེ → ཁོ་ང་ལས་ཆེ | (b) comparative adjective list after ནས |
| ལས for ནས in motion/time | ལྷ་ས་ལས་ཡོང → ལྷ་ས་ནས་ཡོང | (b) motion verb list; ལས་ཀ etc. are nouns |
| ལ vs ར after open | Both correct after open syllables (S2). Do not flag ཁོ་ལ ↔ ཁོར | — |
| Missing la-don on destination | སློབ་གྲྭ་འགྲོ → སློབ་གྲྭར་འགྲོ | (b) place-noun list + motion verb |
| Ergative on intransitive | ཁོས་འགྲོ → ཁོ་འགྲོ | (b) verb list |
| ཤིག for ཞིག after open | མི་ཤིག → མི་ཞིག "a person"; ཁང་པ་ཤིག → ཁང་པ་ཞིག | (a) letters |
| པ for བ (and back) after verb stem | སོང་པ → སོང་བ, བྱེད་བ → བྱེད་པ | (b) verb list |
| ཡི/ཡིས/རུ in prose | ཁོ་ཡི → ཁོའི | (a) but style only; ཡི་གེ |
| Imperfective གི "corrected" to འི | འགྲོ་གི་ཡོད → (keep) | protected already (AUX) |

---

## 6. Rules

Check type: (a) letters alone, (b) word list, (c) needs meaning (leave to the model or report only).
"Built" = already in particles.ts.

**CASE-01 Genitive allomorph** — Built. The genitive follows the table in §2. Right: ཁང་པའི་སྒོ "the house's door", བོད་ཀྱི་སྐད "Tibet's language". Wrong: བོད་གྱི་སྐད. (a). FP: ཡི་གེ "letter", ཡི་ཙི; imperfective གི before ཡོད/རེད (protected).

**CASE-02 Ergative allomorph** — Built. Right: ངས་བྲིས "I wrote", རྒན་ལགས་ཀྱིས་བཤད "the teacher said". Wrong: རྒན་ལགས་གྱིས་བཤད. (a). FP: imperative གྱིས "do!" at sentence end (protected).

**CASE-03 La-don allomorph (ཏུ དུ སུ ར)** — Built. Right: ལེགས་སུ, མྱུར་དུ, ཐོག་ཏུ "on top". Wrong: ཐོག་དུ. (a). FP: སུ "who", དུ་བ "smoke", དུ་མ "many", རུ་ཁག "team", ཤིན་ཏུ, **ཀུན་ཏུ (live bug)**.

**CASE-04 Joining after suffix-འ** — NEW, fixes a live bug. Genitive: add the vowel ི to the འ (དགའི). Ergative and la-don ར: replace the final འ (དགས, མཐར). Final / question / concessive: add ོ, མ, ང (དགའོ, དགའམ, དགའང). Right: བཀས་བཅད "decree", མཐར་ཕྱིན "completed". Wrong: བཀའས, མཐའར, དགའའི. (a). FP: low; མཁར is also "castle", so never rewrite an existing མཁར.

**CASE-05 Imperfective གི is not a genitive** — Built (AUX set). Verb + གི + ཡོད/རེད/ཡིན/འདུག/མ/མི keeps གི even after an open stem. Right: ཟ་གི་ཡོད "is eating". Wrong: ཟའི་ཡོད. (a)+(b).

**CASE-06 Concessive** — Built. Right: བྱས་ཀྱང "even though (I) did", ཡིན་ཡང. Wrong: བྱས་ཡང. (a). FP: ཡང "again / light", འོན་ཀྱང, ཡང་བསྐྱར.

**CASE-07 Connective ཅིང ཞིང ཤིང** — Built (detect only). Right: ལེགས་ཤིང, ཆེ་ཞིང, བྱེད་ཅིང. Wrong: ལེགས་ཞིང. (a). FP: ཞིང་ཁ "field", ཞིང་པ "farmer", ཤིང "wood", ཤིང་ཏོག "fruit". Keep risky.

**CASE-08 ལྷག་བཅས སྟེ / ཏེ / དེ** — NEW. After ད → དེ; after ན ར ལ ས → ཏེ; after ག ང བ མ འ and open → སྟེ (S1). Right: བཤད་དེ, བྱས་ཏེ, ཡིན་ཏེ, བྱུང་སྟེ, ཐོབ་སྟེ. Wrong: བྱས་སྟེ, བཤད་ཏེ. (a). FP: **དེ is also "that / the"** (ཁང་པ་དེ). So rewrite only ཏེ↔སྟེ, and ཏེ/སྟེ → དེ after ད. Never rewrite an existing དེ.

**CASE-09 Quotative ཅེས / ཞེས** — NEW. ཅེས after ག ད བ (and da-drag), ཞེས everywhere else, **including after ས** (S1). Right: ཡོད་ཅེས, ཡིན་ཞེས, བྱས་ཞེས. Wrong: ཡིན་ཅེས, ཡོད་ཞེས. (a). FP: **never touch ཤེས** ("know": ཁོས་ཤེས "he knows"). When ཞེས follows a closing quote mark, use the syllable before the mark. Reviewer to confirm modern writers still write ཅེས after ག ད བ.

**CASE-10 ཅིག / ཞིག / ཤིག** — NEW. ཅིག after ག ད བ and da-drag; ཤིག after ས; ཞིག elsewhere (S1). Right: དེབ་ཅིག "a book", མི་ཞིག "a person", ལྟོས་ཤིག "look!", ཤོག་ཅིག "come!". Wrong: མི་ཤིག, དེབ་ཞིག. (a). FP: ལྷན་ཅིག "together" (fixed), སྐད་ཅིག "moment", ཅིག "one" in compounds, ཞིག "collapsed" (ཞིག་རལ, ཞིག་སོང), ཤིག "louse". Start with indefinite-after-noun only; leave imperatives to the reviewer (spec 4.8).

**CASE-11 Sentence-final particle** — Built. Right: ཡིན་ནོ, བྱས་སོ, བྱའོ. Wrong: ཡིན་སོ. (a). FP: པོ བོ མོ noun endings (marked risky). Check the class-འ entry `ཝོ` in FINAL_PARTICLE: S1 gives a joined འོ (དགའོ).

**CASE-12 Question particle** — Built. Right: ཡིན་ནམ, ཡོད་དམ. Wrong: ཡིན་དམ. (a). FP: བམ, མམ noun endings.

**CASE-13 da-drag frozen words** — NEW, fixes a live bug. Keep or restore ཏུ in ཀུན་ཏུ and ཤིན་ཏུ. Right: ཀུན་ཏུ་བཟང་པོ, ཤིན་ཏུ་ལེགས "very good". Wrong: ཀུན་དུ, ཤིན་དུ. (b) list {ཀུན, ཤིན} safe. {གྱུར + ཅིག/ཏོ/ཏེ, བྱོན་ཏེ, ཕྱིར་ཏུ} UNVERIFIED: accept them, never "correct" them. Modern writers do not apply da-drag to any other word (S3).

**CASE-14 Nominaliser པ / བ after a verb stem** — NEW. Verb stem ending in ག ད ན བ མ ས → པ(ོ); ending in ང འ ར ལ or open → བ(ོ) (S1). Right: བྱེད་པ, ཡིན་པ, སོང་བ, ཟ་བ, འགྲོ་བ. Wrong: སོང་པ, བྱེད་བ. (b) verb-stem list (JSON). FP: adjectives in -པོ (དཀར་པོ, བཟང་པོ, ཆེན་པོ, དྲོ་པོ), people/place -པ (ཞིང་པ, ལྷ་ས་པ, བོད་པ), lexical nouns (ན་བ "illness"). Apply only when the left word is in the verb list.

**CASE-15 Ergative on an intransitive subject** — NEW. Pronoun + ergative, the clause-final verb (before aux / final particle) is in the intransitive list, and no transitive verb comes between → suggest dropping ས / གིས. Right: ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད "they go to school". Wrong: ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ་གི་ཡོད. (b) intransitive list + (c). FP: cause (ནད་ཀྱིས་ཤི), focus (S5), clause chains. Start with personal pronouns only (ཁོས, ཁོང་གིས, ངས, ཁྱེད་ཀྱིས, ཁོ་ཚོས, ཁོ་མོས, ང་ཚོས, ཁྱེད་རང་གིས): a pronoun is never a cause. Report, do not auto-apply.

**CASE-16 Ergative on a copula subject** — NEW. Pronoun + ergative + noun + ཡིན/རེད/མིན with no verb between. Right: ཁོ་སློབ་ཕྲུག་ཡིན "he is a student". Wrong: ཁོས་སློབ་ཕྲུག་ཡིན. (b). FP: ཡིན/རེད as auxiliaries after a verb (ཁོས་བྲིས་པ་རེད) — require no verb between.

**CASE-17 Missing la-don on a destination** — NEW. Place noun (list) directly followed by a motion verb → add ར (open) or ལ. Right: སློབ་གྲྭར་འགྲོ, ལྷ་སར་ཕྱིན, ཁྱིམ་ལ་ལོག. Wrong: སློབ་གྲྭ་འགྲོ. (b) place nouns {སློབ་གྲྭ, ཁྱིམ, ནང, ལྷ་ས, གྲོང་ཁྱེར, ཚོང་ར, སྨན་ཁང, ལས་ཁུངས, དགོན་པ, བོད, རྒྱ་གར, ཕ་ཡུལ, ཡུལ, གྲོང་གསེབ, ཞིང་ཁ, སློབ་ཆེན}; motion verbs {འགྲོ, ཕྱིན, སོང, ཡོང, སླེབས, ཕེབས, བྱོན, ལོག, འཁོར, བཅར}. FP: low with the lists; colloquial dialogue may keep the bare form, so suggest only.

**CASE-18 Missing ལ on clock time** — NEW. ཆུ་ཚོད + number + a verb (not ལ/ནས/བར/ཙམ/རིང/ཡིན/རེད) → add ལ. Right: ཆུ་ཚོད་བརྒྱད་ལ་འགོ་འཛུགས "starts at eight". Wrong: ཆུ་ཚོད་བརྒྱད་འགོ་འཛུགས. (b). FP: durations (ཆུ་ཚོད་གཉིས་རིང "for two hours"), "it is eight" (ཆུ་ཚོད་བརྒྱད་རེད).

**CASE-19 ནས in a comparison** — NEW. X + ནས + comparative adjective {ཆེ, ཆུང, མང, ཉུང, ལེགས, བཟང, མཐོ, དམའ, རྒས, གཞོན} → ལས. Right: ཁོ་ང་ལས་ཆེ "he is older than me". Wrong: ཁོ་ང་ནས་ཆེ. (b). FP: ནང་ནས + superlative is correct (ཚང་མའི་ནང་ནས་ཆེ་ཤོས "biggest of all") — skip after ནང or before ཤོས; distance words (རིང, ཉེ) take ནས — excluded.

**CASE-20 ལས for ནས with place + motion** — NEW. Place noun + ལས + {ཡོང, ཕྱིན, ཐོན, སླེབས, ལོག} → ནས. Right: ལྷ་ས་ནས་ཡོང "came from Lhasa". Wrong: ལྷ་ས་ལས་ཡོང. (b). FP: ལས་ཀ "work", ལས་ཁུངས "office", ལས་བྱེད "worker" (check the next syllable); literary "arise from" (ཆུ་ལས་བྱུང) — exclude བྱུང and སྐྱེས.

**CASE-21 Possessor with ergative** — NEW. Pronoun + ergative + noun + ཡོད/མེད/འདུག at clause end → pronoun + ལ. Right: ང་ལ་དངུལ་ཡོད "I have money". Wrong: ངས་དངུལ་ཡོད. (b). FP: ངས་བྲིས་ཡོད (a verb before ཡོད) — require no verb.

**CASE-22 Verse forms ཡི / ཡིས / རུ in prose** — NEW, style only. After open syllables prose uses འི / ས / ར. Right: ཁོའི་དེབ. Questionable: ཁོ་ཡི་དེབ. (a). FP: ཡི་གེ, ཡི་ཙི, poetry, songs. Report as style, never apply.

**CASE-23 Genitive written for ergative** — Pronoun + གི immediately followed by a past transitive verb (a genitive must be followed by a noun) → གིས. Right: ཁོང་གིས་བྲིས་སོང "he wrote". Wrong: ཁོང་གི་བྲིས་སོང. (b) transitive list, but (c) for verb/noun homographs (བྲིས "writing", བཟོ). Report only.

---

## Codable rules, ranked (safest first)

1. **CASE-04** fix the འ-joining bug (live, auto-applied, wrong output today). Letters only.
2. **CASE-13** add ཀུན to the ཏུ exception (live bug: ཀུན་ཏུ → ཀུན་དུ). Accept, never correct, other da-drag words.
3. **CASE-01/02/03/05/06/11/12** already built — keep; add regression tests for items 1 and 2.
4. **CASE-08** ཏེ↔སྟེ, and ཏེ/སྟེ → དེ after ད (never touch an existing དེ). Letters only, low FP.
5. **CASE-09** quotative ཅེས↔ཞེས (never touch ཤེས). Letters only; reviewer to confirm modern use.
6. **CASE-10** ཅིག/ཞིག/ཤིག after nouns, with the ལྷན་ཅིག / སྐད་ཅིག / ཞིག་རལ exceptions. Imperatives later.
7. **CASE-14** པ/བ after a verb stem from the JSON list.
8. **CASE-17** la-don on a destination (place list + motion verb), suggestion only.
9. **CASE-16 / CASE-21** ergative before a copula, or on a possessor with ཡོད; pronoun subjects only; report.
10. **CASE-15** ergative + intransitive clause-final verb; pronoun subjects only; report.
11. **CASE-19 / CASE-20** ནས↔ལས with word lists; report.
12. **CASE-18** clock-time ལ; report.
13. **CASE-07 / CASE-22 / CASE-23** style or meaning-dependent — report only, leave to the model.

Open questions for the native reviewer: (1) ཞེས vs ཅེས after ག ད བ in today's prose; (2) ཤིག vs ཞིག after
open imperative verbs in modern writing; (3) whether the ergative is required with transitive verbs in
present/habitual written prose; (4) the full list of surviving da-drag words; (5) S1's note that པ is
preferred "where the syllable count is even".

Note on `01-verb-classes.json` (175 entries: 81 transitive, 85 intransitive, 9 both; ཞུ appears twice on purpose as a homograph): classes are textbook knowledge. Only ཡོད and མཐོང are tied to a fetched source (S2), so every other entry has `verified: false` and needs the native reviewer. Auxiliaries (སོང, བྱུང, ཚར, ཟིན, ཡིན, རེད) must not decide the class: use the main verb before them.
