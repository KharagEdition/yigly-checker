# 06. Hindi and Sanskrit grammar systems: what Yigly's Tibetan rule engine can reuse

Date: 2026-11-11. Status: research notes. Nothing here was checked by a native Tibetan speaker.
"Verified" below means I opened the page or paper and read it. "Not verified" means I rely on a search
snippet or on background knowledge, and it should be checked before it is quoted elsewhere.

Fits with: `docs/ai-models/TIBETAN-GRAMMAR-RULES.md` (rule catalogue, AUTO / FLAG / GUARD / HINT),
`benchmark/research/tibetan-engine/RULES-COVERAGE.md` (what the rules catch today) and the live code in
`backend/src/utils/tibetan/` (`particles.ts`, `rule-fixes.ts`, `classify.ts`, `syllables.ts`).

## 0. Short answer

- The owner's intuition is right in one specific way. Tibetan traditional grammar copied the *frame* of Sanskrit
  grammar (eight cases, kāraka roles, verb lists with agent/object orientation). Hindi and Sanskrit NLP turned that
  same frame into working software. The **software design** transfers. The grammar facts do not (Tibetan has no
  gender/number agreement, and its case particles do not map one-to-one to roles; see 3.9).
- Three ideas are worth copying:
  1. **Pāṇini's rule organisation**: general rule + more specific exception that wins automatically; meta-rules that
     say how rules interact; word lists kept as data, not code; "this rule cannot see that rule's output".
  2. **The Paninian "karaka chart" (verb demand frame)** used for Hindi parsing: one small table per verb class that
     says which case marker each role takes, plus a transformation by tense/aspect (this is exactly how Hindi ने is
     modelled). A sentence with no valid assignment "is probably ill-formed".
  3. **The shallow pipeline of the Punjabi / Hindi / Nepali checkers**: tokenise → lexicon lookup → tag → chunk →
     agreement checks at phrase level, then clause level. No full parser.
- Honest numbers: the best-documented checker of this kind (Punjabi, Gill & Lehal 2008) reports **76.79% precision,
  87.08% recall** on 1,000 sentences and says its false alarms come from complex and compound sentences. So
  clause-level rules must be FLAG, not AUTO, and must refuse to fire when the clause is not simple.

## 1. Sanskrit

### 1.1 Pāṇini's grammar as a rule system

Source read in full: Goyal, Kulkarni, Behera, "Computer Simulation of Aṣṭādhyāyī: Some Insights"
(https://sanskrit.uohyd.ac.in/faculty/amba/PUBLICATIONS/papers/AmbaSimulationEdited4.pdf). Verified.

| Pāṇinian device | What it is, in plain words | Where in the paper | What Yigly should copy |
|---|---|---|---|
| Six sūtra types: saṃjñā, paribhāṣā, vidhi, niyama, atideśa, adhikāra | Naming rules (attach a label), meta-rules (how to read other rules), operation rules (change text), restriction rules, extension rules, section headings (a condition inherited by every rule below it) | §3 | Split our rules the same way: **taggers** (attach labels such as `VERB.past`, `PARTICLE.ergative`, `QUOTE`), **guards** (restrict), **operations** (AUTO / FLAG), and **section-wide conditions** (e.g. "the whole HON section is off inside quotes"). |
| Data separate from rules: sūtrapāṭha (~4,000 rules) + dhātupāṭha (verb roots) + gaṇapāṭha (word classes) | "a clear separation of data (the ancillary texts) from the algorithms (sūtras)" | §3.1 | Keep the verb table, honorific pairs, place nouns, motion verbs and look-alike words as data files with their own tests. Rules name a class (`VMOVE`, `PLACE`), never an inline list. Today `particles.ts` has inline lists (`AFTER_YI`, `YANG_NAMES`, `BEFORE_LO`). |
| Markers on roots (anubandha / it) | Each verb root in the list carries flags that trigger rules | §3.2 | Flags on each verb entry: `tr`, `vol`, `motion`, `hon`, `frame`. A rule fires on a flag, not on a spelling. |
| Rule = context-sensitive rewrite αβγ → αδγ | Left context, target, right context, replacement | §3.4, §4.3 | Rule record: `left`, `target`, `right`, `replace`. Our particle rules already have this shape. |
| Three functions per rule | "checks whether the rule is applicable … compute the result … returns the conditions" | §4.3 | Each rule exports `match()`, `apply()` and declarative `conditions`, so the engine can compare two rules for specificity. |
| Event-driven triggering | Labels put on the text create the context that triggers later rules | §3.6 | Run taggers first; rule conditions are label-based. |
| Conflict ladder: *paranityāntaraṅgāpavādānām uttarottaraṃ balīyaḥ* | When two rules both apply: later rule < obligatory rule < inner (word-internal) rule < **exception (apavāda)**. The exception is strongest. | §2. Same ranking in the record of Rajpopat's Cambridge thesis, https://www.repository.cam.ac.uk/handle/1810/332654 (search snippet only) | One explicit priority ladder (5.3). Exception beats everything. |
| utsarga / apavāda (general rule / exception) | "If the domain of rule A is properly included in the domain of rule B, then A blocks rule B." | §4.4 | **Specific blocks general, automatically.** A rule that names a word beats one that names a class, which beats one that names a letter. |
| Specificity tie-breaks | A rule naming a particular item wins; a rule needing a special feature wins; fewer sounds in the context wins | §4.4 items 4–6 | Ladder: lexical item > lexical class > morphological feature > letter pattern. |
| "Word integrity principle" | A word-internal rule wins over a rule that works across the word boundary | §4.4 item 2 | Settle spelling inside the syllable/word before particle agreement, and particle agreement before clause checks. This is the failure in RULES-COVERAGE §3.5 (misspelled ཡི་གི → ཡིའི): a particle rule ran on a word that was not yet valid. |
| asiddha (8.2.1), asiddhavat (6.4.22) | The output of some rules is *invisible* to other rules. Modelled as private "data spaces". The last section's rules run strictly in order, once, with no conflict resolution. | §3.5, §4 | (a) Clause rules read the user's text + AUTO fixes, never FLAG proposals. (b) Rules in one stage all read the **same snapshot**, then their edits are merged, so rule A cannot destroy rule B's context. (c) The final stage (punctuation, normalisation) is a plain ordered list. |
| Known limits | Authors call their conflict resolution "still primitive and not satisfactory"; some cases need extra hand-written statements (vārttikas); one rule re-fired forever (ramā + yai). | §5–§8 | Do not try to derive all priorities automatically. Allow an explicit `overrides: [ruleId]`. Make every rule idempotent and test it. |

The "Elsewhere Condition" (Kiparsky 1973) is the modern name for utsarga/apavāda: when a special rule and a general
rule both apply, the special one applies and blocks the general one. **Not verified in this session** (background
knowledge; no primary source opened). Kiparsky's later view, that most of the traditional ranking reduces to blocking
plus siddha/asiddha, is reported in "Reparsing Pāṇini" (https://journals.akademicka.pl/cis/article/view/7558; search
snippet only).

### 1.2 Kāraka theory and case endings

The Paninian model has four levels: meaning → kāraka roles → vibhakti (case marking) → surface sentence (Bharati &
Sangal 1993, Fig. 1, https://aclanthology.org/P93-1015.pdf; verified). Kāraka roles are "syntactico-semantic": they
sit between meaning and case marking. The kartā is "that participant in the action that is most independent", not
always the agent ("The key opened the lock": the key is kartā).

Pāṇini defines the roles in 1.4.23–55 and assigns cases in book 2.3 (section ranges confirmed in Goyal et al. §3).
The individual sūtra numbers below are background knowledge, **not re-verified here**.

| Kāraka | Meaning | Sanskrit default case | Tibetan traditional name | Tibetan marker |
|---|---|---|---|---|
| karman | what the action lands on | 2nd, accusative (2.3.2) | ལས་སུ་བྱ་བ (2nd) | la-don (སུ ར རུ དུ ན ལ ཏུ), often nothing |
| kartṛ / karaṇa | independent doer / instrument | 3rd, instrumental, **only when the verb ending does not already express it** (2.3.18 under 2.3.1 *anabhihite*) | བྱེད་སྒྲ (3rd) | གིས ཀྱིས གྱིས ས ཡིས |
| sampradāna | receiver, purpose | 4th, dative (2.3.13) | དགོས་ཆེད (4th) | la-don |
| apādāna | source, point of separation | 5th, ablative (2.3.28) | འབྱུང་ཁུངས (5th) | ནས ལས |
| (not a kāraka) śeṣa | noun-to-noun relation | 6th, genitive (2.3.50) | འབྲེལ་སྒྲ (6th) | གི ཀྱི གྱི འི ཡི |
| adhikaraṇa | location | 7th, locative (2.3.36) | གནས་གཞི (7th) | la-don |
| (not a kāraka) | address | vocative | འབོད་སྒྲ (8th) | ཀྱེ etc. |

Two design lessons:

1. **Role and marker are different layers.** One marker serves several roles (Tibetan la-don covers the 2nd, 4th and
   7th cases; Hindi को covers object and receiver). One role takes different markers depending on the verb form. So
   the checker must not say "this noun has the wrong case". It must say "this verb, in this form, expects role X with
   one of the markers {…}; no noun phrase before it carries one".
2. ***anabhihite* ("when not already expressed")** is the Sanskrit source of the idea that the doer is marked only in
   some verb forms. Hindi has it as the ने rule; Tibetan has its own version (ergative needed mostly with a
   transitive past).

### 1.3 Sanskrit tools and what each one teaches

| Tool | What it is | Design idea to take | Licence (as found) | Verified? |
|---|---|---|---|---|
| **Vidyut** (Ambuda), `vidyut-prakriya` | Rust generator of Sanskrit words with a step-by-step derivation (prakriyā); about 2,000 Pāṇini rules; also sandhi, segmenter, compact lexicon crates | (a) each rule is implemented "in exactly one place"; (b) every derivation step records the rule ID, so every output is explainable; (c) optional rules are recorded as choices and all paths explored; (d) exhaustive regression tests over the whole dhātupāṭha | MIT (https://github.com/ambuda-org/vidyut, https://docs.rs/vidyut-prakriya); bundled Dhātupāṭha shared under MIT | Licence, rule count and design points from search summaries of the repo, crate docs and the ISCLS 2024 paper (https://aclanthology.org/2024.iscls-1.7.pdf). Pages not opened in full. |
| **Sanskrit Heritage** (Gérard Huet, Inria) | Lexicon-driven segmenter and tagger built on finite-state transducers; sandhi is undone by running the join rules backwards over a lexicon automaton, giving every possible segmentation | "Generate, then validate": accept a reading only if lexicon + join rules can produce it. Keep ambiguity; do not guess. | https://sanskrit.inria.fr/ . Licence **not verified**. | Background knowledge; not fetched. |
| **Saṃsādhanī** (Amba Kulkarni, Univ. of Hyderabad) | Morph analyser/generator, sandhi tools, kāraka-based dependency parser, Sanskrit–Hindi MT | Constraint-based parser: each verb states expectations (ākāṅkṣā), fillers must be compatible (yogyatā) and near (sannidhi). Same family as the Hindi karaka-chart parser. | **GPL** (https://github.com/samsaadhanii/scl) → ideas only, **no code or data**. | Licence from search snippet of the repo. Paper "Designing a constraint based parser for Sanskrit" (https://dspace.uohyd.ac.in/items/8904d62b-bfc0-47d3-98d5-fa78ea2bcef5/full) not opened. |
| **sanskrit_parser** (Python) | Lexical / morphological analysis, sandhi splitting, kāraka-constraint sentence analysis | Sandhi split as a graph of all splits; a sentence analysis is kept only if kāraka constraints hold | https://sanskrit-parser.readthedocs.io/ . Licence **not verified** (I believe MIT). | Not fetched. |
| **SanskritShala** (IIT Kharagpur) | Neural toolkit: segmentation, morphology, dependency parsing, compounds | State of the art is neural + lexicon. Nothing to reuse for Tibetan. | https://arxiv.org/abs/2302.09527 . **Not verified.** | Not fetched. |
| Aṣṭādhyāyī simulators (Goyal/Kulkarni/Behera; Mishra; Scharf; Padmini) | Programs that run Pāṇini's rules to derive forms | Triggering + conflict resolver + private data spaces (1.1). Padmini "simply created an ordering for these rules" and applies each in order: a fixed hand-set order is a legitimate simpler choice. | — | Goyal paper verified; Padmini quote from a search snippet of https://padmini.readthedocs.io/en/latest/introduction.html |
| Sanskrit grammar / spell checkers | I found **no** production-grade Sanskrit grammar checker. Checking is "can the analyser derive this form?" | A checker for a rule-governed script is a generator run as a recogniser. ORTH-07 (syllable validator) is already this. | — | Negative result from searches; not exhaustive. |

### 1.4 What transfers from Sanskrit

1. A rule ID on every change, shown to the user (we do this; Vidyut shows it scales to 2,000 rules).
2. One rule, one place, one test file.
3. Specific-beats-general as the default ordering, plus explicit overrides.
4. Stages with visibility rules: spelling → particles → clause (word integrity + asiddha).
5. Lexicons as data with flags; rules address flags.
6. Generate-and-validate wherever a table can generate all valid forms (particle after a final letter, verb stems,
   valid syllables). Where it cannot (meaning), FLAG or leave to the model.
7. Idempotence tests, and "run the whole lexicon through the rules" tests.

## 2. Hindi and other Indian languages

### 2.1 The Paninian Computational Grammar (Bharati, Chaitanya, Sangal)

Source read in full: Bharati & Sangal, "Parsing Free Word Order Languages in the Paninian Framework", ACL 1993
(https://aclanthology.org/P93-1015.pdf). Verified. The book-length version is *Natural Language Processing: A Paninian
Perspective* (Prentice-Hall of India, 1995), not opened.

How it works:

1. **Morphology**: look each word up in a lexicon.
2. **Local word grouping** (finite-state rules): join a noun with its postposition, and a main verb with its
   auxiliaries. Each noun group now has a *vibhakti* (its marker). Each verb group has a *TAM label* (tense-aspect-
   modality, "purely syntactic": it is just the string of endings and auxiliaries, e.g. `tA_hE`, `yA`).
3. **Karaka chart** for each verb group. Verbs are "demand groups"; noun groups are "source groups".

Default karaka chart (Hindi, basic TAM `tA_hE`; the paper's Fig. 2):

| Karaka | Vibhakti | Presence |
|---|---|---|
| kartā | ∅ | mandatory |
| karma | को or ∅ | mandatory |
| karaṇa | से or द्वारा | optional |

Transformation by TAM label (the paper's Fig. 3 and Fig. 5):

| TAM label | Change to the chart |
|---|---|
| `yA` (perfective) | kartā takes **ने** |
| `nA_padA` (had to) | kartā takes को |
| `yA_gayA` (passive) | kartā takes से / द्वारा and is optional |
| `kara` (having done) | kartā must **not** be present; karma optional |
| `nA` (verbal noun) | kartā and karma optional |
| `tA_huA` (while doing) | kartā must not be present; karma optional |

4. **Constraints** (quoted in substance): each mandatory karaka has exactly one filler; each optional karaka at most
   one; each noun group fills exactly one role. This is a bipartite matching problem, solvable in polynomial time.
   "If no sub-graph satisfies the above constraints, the sentence does not have a parse, and is probably ill-formed."
5. **Chained verbs**: the intermediate verb's own subject is absent (`kara` rule); "the matrix verb, i.e., main verb
   rather than the intermediate verb controls the vibhakti of the shared nominal"; a sharing rule then says the kartā
   of the `kara` verb is the kartā of the verb it modifies.

Why this matters for a checker: the Hindi ने rule is **not** a special-case rule. It is one row in a TAM
transformation table applied to a per-verb chart. That is the data structure to copy (3.1, 5.4).

Stated assumptions that we must not inherit blindly: each word group is uniquely identifiable before parsing, and
each verb has one chart. Tibetan breaks the second (ལྟ "look at" is Erg-Obl, ལྟ "read" is Erg-Abs; ཟ "eat" is Erg-Abs,
ཟ "itch" is Abs-Obl; see 4.2), so a Tibetan verb needs a **list** of frames and a check passes if **any** frame fits.

Anusaaraka (the group's "language accessor" MT system) is built on the same vibhakti-to-karaka mapping
(https://link.springer.com/article/10.1007/BF02760393, title and abstract from a search snippet only; **not opened**).

### 2.2 Rule-based grammar checkers that were actually built

| System | Pipeline | Errors covered | Reported result | Verified? |
|---|---|---|---|---|
| **Punjabi** (Gill & Lehal, Coling 2008 demo, https://aclanthology.org/C08-3002.pdf; Gill, Lehal & Joshi, IJCNLP 2008, https://aclanthology.org/I08-2138.pdf) | preprocess (sentence/word split, **mark fixed expressions**) → full-form lexicon morphology (22 word classes; verbs carry "transitivity") → rule-based POS tagger (600+ tags; rules written knowing the text may contain errors) → rule-based chunker (tags like `NPNE` = noun phrase followed by ਨੇ; marks clause boundaries and head words) → error rules, **phrase level first, then clause, then sentence**, each rule with a priority field | modifier–noun agreement; subject/object–verb agreement; **ne with transitive verbs in perfect form** (their Sentence 5: ਰਾਮ ਫ਼ਲ ਖਾਧਾ → ਰਾਮ ਨੇ ਫ਼ਲ ਖਾਧਾ); noun phrase must be oblique before a postposition; ਦਾ agreement; modifier order; verb-phrase word order (negative/emphatic particle position); verb in root form before ਕੇ | Morph analyser 87.64% of words; POS tagger 80.29% (88.86% without unknown words); chunker P 81.18 / R 85.07; **checker P 76.79%, R 87.08%, F 81.61% on 1,000 random sentences**. "may generate some false alarms for complex and compound sentences". | Both papers read in full. |
| **Hindi** (Bopche & Dhopavkar 2012, https://bioinfopublication.org/files/articles/3_1_5_JISC.pdf) | split words → look up each word in tables (pronoun, noun, verb, copula, adjective, adverb) + Hindi WordNet → match the sequence of tags against a table of **whole-sentence patterns of the same length** | Only "is this sentence one of the stored correct patterns" (example: `<Pronoun=मैं> <Noun=SINGULAR> <Verb Copula=हूँ>`) | **No evaluation numbers.** "successfully implemented for simple Hindi sentences". | Read in full. A weak design: it accepts only listed patterns, so anything unlisted is "wrong". Do not copy. |
| **Bangla** (Alam, UzZaman, Khan 2006) | n-gram over POS tags | whole-sentence "likely / unlikely" | 53.7% accuracy with manual POS tags, 38% with automatic tags | Second-hand: quoted in Gill & Lehal 2008. |
| **Nepali** (Bal et al., 2007–2008) | modular pipeline; aims at nominal and verbal agreement, inflection, phrase and clause structure | — | none found | Second-hand: summarised in Bopche & Dhopavkar. Original report not opened. |
| **Afan Oromo** (Tesfaye 2011) | rule-based | — | "Most of the false flags are related to compound, complex and compound complex sentences as most of the rules are constructed for simple sentences." | Second-hand: quoted in Bopche & Dhopavkar. |
| Others quoted by Gill & Lehal for scale | German pattern rules (Schmidt-Wigger 1998): P 81%, R 57%. German NP agreement (Fliedner 2002): P = R = 67%. Korean (Young-Soog 1998): P 99.05%, R 95.98%. | | | Second-hand. |
| Hindi treebank error finder (Ambati et al., LREC 2010, http://www.lrec-conf.org/proceedings/lrec2010/pdf/673_Paper.pdf) | rules + statistics | annotation errors | Argues for **high recall and lower precision when a human reviews every hit** | Search snippet only. |
| **LanguageTool** | XML pattern rules over tagged tokens | — | Hindi, Sanskrit and Nepali do not appear in the supported-language pages I saw; Tamil is listed with about 210 rules (https://dev.languagetool.org/languages) | Search snippet only; **check the page before quoting**. |
| "Utkarsh", Kshirsagar | — | — | **Not found.** I could not locate a paper under these names in this session. | Not verified. |
| IIIT-H shallow parser (Hindi and other Indian languages) | tokeniser → morph analyser → POS tagger → chunker (https://ltrc.iiit.ac.in/download.php) | not a checker; it is the pipeline checkers assume | Licence **not found**; a third-party repo built on LTRC work says commercial use needs a licence from LTRC | Search snippets only. Irrelevant for Tibetan anyway (no Tibetan models). |

### 2.3 How these systems detect errors

| Technique | Used by | Needs | Good for | Weak at |
|---|---|---|---|---|
| Pattern over tags inside a phrase | Punjabi, LanguageTool-style | tagger | fixed local facts (marker after a class of word, order inside the verb group) | anything long-distance |
| Feature agreement between head and dependent ("feature-value pairs") | Punjabi | chunker with head marking | gender/number/case agreement | Tibetan has almost no such agreement; **only honorific register and person/evidential behave like agreement features** |
| Verb demand frame (karaka chart + TAM transformation) | Paninian parser; Punjabi's ne rule is a hard-coded instance | verb lexicon with frames, particle tagger, clause boundaries | missing / extra / wrong case marker on an argument | dropped arguments, ambiguous verbs, chained clauses |
| Generate the right form | Punjabi ("morphological generator") | generator | producing the suggestion | — |
| Whole-sentence pattern or n-gram | Bopche & Dhopavkar; Bangla | tag sequences | nothing we need | too coarse, low accuracy |

### 2.4 How they keep false alarms down (and where they fail)

1. **Mark fixed expressions first** and keep rules away from them (Punjabi preprocessing "filtering"). Yigly: courtesy
   formulas, quotes, mantra syllables, names: the existing GUARD rules.
2. **Write the tagger and chunker knowing the text has errors** (Punjabi: "the part of speech tagging rules are devised
   considering this"). Yigly: the particle tagger must recognise a particle even in the wrong allomorph, by position.
3. **Order: phrase → clause → sentence**, with a priority field per rule. Fix local things before judging the clause.
4. **Every rule can be switched off separately** and lives in a data file, not in code (Punjabi XML). Yigly has kill
   switches per group; make it per rule.
5. **Tell the user which two words disagree and why** (Punjabi shows the head word, the failing word and the feature).
6. **Scope statement.** Punjabi: "works properly on simple or kernel sentences"; emphasis-shuffled word order is not
   handled. The honest lesson: a clause rule must first decide "is this a clause I understand?" and stay silent if not.
7. Precision in this family is 67–81% for agreement checkers (one outlier at 99%). That is far below what an AUTO rule
   needs. It is acceptable only for a FLAG shown as "possible issue".

## 3. Parallels to Tibetan, one by one

Hindi grammar facts in this section are standard textbook facts and are **background knowledge, not re-verified
here**, except where a source is given. Tibetan frame values come from the SOAS verb lexicon (4.2).

### 3.1 Hindi ने ↔ Tibetan བྱེད་སྒྲ (གིས ཀྱིས གྱིས ས)

| | Hindi | Tibetan |
|---|---|---|
| Rule | Subject takes ने when the verb is transitive **and** perfective | Agent takes the ergative with a transitive (ཐ་དད་པ) verb; required in the past, often left out in the present (team doc §3) |
| How Hindi systems model it | TAM transformation `yA → kartā takes ne` on the verb's karaka chart (Bharati & Sangal Fig. 3). Punjabi: chunk tag `NPNE` + verb feature "transitive, perfect" | — |
| Lexical exceptions in Hindi | Transitive verbs that do **not** take ने (लाना "bring", भूलना "forget", often बोलना); a few intransitives that may take it (छींकना "sneeze", खाँसना "cough"); a compound verb takes its behaviour from the **last** (light) verb: खा गया has no ने | Tibetan has the same three shapes: (a) transitive-looking verbs with an absolutive subject (མཐོང is Erg-Abs but perception verbs often appear with ང་ལ or bare ང in speech); (b) intransitive verbs with a "rhetorical" ergative for contrast or emphasis (Tournadre 1991; DeLancey 2011, "pragmatic ergative", https://rune.une.edu.au/web/handle/1959.11/15895, abstract only); (c) noun + light verb compounds (ལས་ཀ་བྱེད): the light verb decides |
| What to build | **Verb frame table + TAM table.** `frame = Erg-Abs` and `TAM ∈ perfective set` → the agent slot expects an ergative. `frame = Abs…` → the subject slot forbids it (for pronouns). Exceptions are rows in the verb table (`ergative: "optional"`), not code. |
| Action | FLAG only. Missing ergative: only when the clause has an overt pronoun or human noun with no marker, a past stem or perfective auxiliary, and one verb. Extra ergative: only on a pronoun, only when **every** verb in the clause chain is `Abs…` (so ནད་ཀྱིས་ཤི "died of illness" and ངས་ཁ་ལག་བཟས་ནས་ཕྱིན are untouched). |

### 3.2 Kāraka roles ↔ the Tibetan cases and la-don

| Kāraka (Hindi marker) | Tibetan role name | Marker | Frame slot code (SOAS lexicon) | Check we can run |
|---|---|---|---|---|
| kartā (∅ / ने) | བྱེད་པ་པོ | ∅ or ergative | `Abs` (first) / `Erg` | 3.1 |
| karma (∅ / को) | ལས་སུ་བྱ་བ | ∅, or la-don for a goal-like object (ལྟ "look **at**" is Erg-Obl) | `Abs` / `Obl` | Object of an Erg-Obl verb without la-don → FLAG (low priority) |
| karaṇa (से) | བྱེད་པ (instrument) | ergative form | not in the frame (adjunct) | Never treat an inanimate noun + ergative as a wrong subject |
| sampradāna (को, के लिए) | དགོས་ཆེད | la-don, ཆེད་དུ | `Obl` in Erg-Obl-Abs (གཏོང "send") | Receiver of a give/send verb without la-don → FLAG (HON-02 already looks here) |
| apādāna (से) | འབྱུང་ཁུངས | ནས / ལས | `Abl` / `Ela` (Abs-Abl verbs) | CASE-19/20 |
| adhikaraṇa (में, पर) | གནས་གཞི | la-don, ན | `Obl` in Abs-Obl (འགྲོ, སྡོད) | CASE-17: motion verb + bare place noun |
| sambandha (का/के/की) | འབྲེལ་སྒྲ | genitive | not a verb argument | A genitive directly before a verb has nothing to attach to → probably a mis-typed ergative (CASE-23). Garrett's CG3 "fixing rule" uses the same fact: a noun before a genitive cannot be the verb's argument (https://ep.liu.se/ecp/168/003/ecp19168003.pdf, verified). |
| — | associative | དང | `Ass` (འཕྲད "meet", ཐུག) | meet-verbs without དང → FLAG (low priority) |
| sambodhana | འབོད་སྒྲ | ཀྱེ | — | guard only |

The la-don is the key difference from Hindi. One marker family covers object, receiver, place, time and adverbial
uses. So the checker should think in **frame slots** (`Obl`), not in the eight traditional case numbers. The SOAS
lexicon already uses the slot names Erg, Abs, Obl, Ass, Abl, Ela, Instr.

### 3.3 SOV order and postpositions

| Hindi / Punjabi | Tibetan | Build |
|---|---|---|
| Verb group is last; auxiliaries follow the main verb in a fixed order; negative and emphatic particles have fixed slots (Punjabi rule "order of the words in a verb phrase") | Verb + auxiliaries last; negation sits before the verb or before the auxiliary | A **verb-group grammar** as a small finite-state table: `stem(pres) + གི + {ཡོད, འདུག, ཡོད་རེད, མེད…}`, `stem(past) + {པ་ཡིན, པ་རེད, སོང, བྱུང, ཚར, བཞག}`, `stem + {གི་ཡིན, གི་རེད}`, `stem + {དགོས, ཐུབ, འདོད, ཆོག}`. Output = the TAM label. VERB-CONN-02, VERB-NEG-02/03, VERB-STEM-01/02, ORDER-02 all become "this verb group is not in the table" plus a generated repair. |
| Postposition follows the noun phrase; noun must be in the oblique form before it | Case particle follows the noun phrase; its **form** depends on the last letter | Already built (CASE-01…03). This is Tibetan's version of "oblique before postposition": a purely local, letter-driven form rule, so it can be AUTO. |
| Nothing follows the finite verb in formal prose | Same | ORDER-01 (FLAG) |

### 3.4 Honorific registers: Hindi आप / तुम / तू ↔ Tibetan ཞེ་ས

| Hindi | Tibetan | Build |
|---|---|---|
| The verb agrees with the pronoun's level: आप + plural-polite form, तुम + -ओ / हो, तू + singular. Mixing levels in one sentence is an error. | The verb and some nouns have honorific forms; the writer never uses them for self; a respected subject should take them; humble forms (ཞུ, ཕུལ) for own action toward a respected person | Treat register as an **agreement feature**, the one place where the Punjabi "feature-value pair" design fits Tibetan. Every pronoun, title and verb gets `reg ∈ {plain, hon, humble}`. Clause check: `reg(subject)` vs `reg(verb)`. Table of allowed pairs: (ང, plain ✓), (ང, humble ✓), (ང, hon ✗ → HON-01), (ཁྱེད་རང / ཁོང / title, hon ✓), (ཁྱེད་རང / ཁོང, plain → HON-03 FLAG), (ཁྱོད, hon → HON-06 FLAG). The 273-pair list `data/03-honorifics.json` is the lexicon. |

### 3.5 Sandhi ↔ particle allomorphy

| Sanskrit | Tibetan | Build |
|---|---|---|
| The final sound of word 1 and the first sound of word 2 decide the joined form. Sandhi rules are the *tripādī*: applied last, in fixed order, no conflict resolution (Goyal et al. §4). | The final letter of the previous syllable decides the particle's form (གི / ཀྱི / གྱི / འི …). | Already built in `particles.ts` as `final letter class → form`. Keep it as the **last** text-changing stage, a plain ordered list, run after spelling fixes, so it sees the corrected final letter (the སློབ་གྲ་ཏུ case in RULES-COVERAGE §3.5). When a clause rule proposes "add an ergative", it calls this generator to pick the form. |
| Analysis runs sandhi backwards and keeps every reading (Huet) | A particle-shaped syllable may be a word (སུ "who", ཞིང "field", དེ "that", ལོ "year") | Tag such syllables **ambiguous**, not "particle". Decide by context (previous syllable is a verb stem? next syllable?). If still ambiguous: no AUTO. |

### 3.6 Dhātupāṭha ↔ Tibetan verb lists

| Sanskrit dhātupāṭha | Tibetan tradition | Build |
|---|---|---|
| About 2,000 roots, each with class and markers (voice, whether it takes the augment, etc.). Rules fire on the markers. | Verb lists with four stems (present, past, future, imperative); ཐ་དད་པ / ཐ་མི་དད་པ (agent and object "different" or "not different" = transitive / intransitive); བདག / གཞན (self / other: agent-side vs object-side forms, from *rTags kyi 'jug pa*) | One verb table: stems + `frames[]` + `vol` + `reg` + class flags. བདག / གཞན is **not needed** by the checker: it explains why stems differ, but the stem table already stores the result. (My judgement; a grammarian should confirm.) |
| Vidyut tests every root × every ending | — | Test every verb × every TAM label: the generated verb group must pass our own checker (generate-and-validate round trip). |

### 3.7 Converbs: Hindi -कर ↔ Tibetan ནས / ཏེ

Bharati & Sangal: the `kara` verb's subject "must not be present"; the shared noun's marker is controlled by the main
(last) verb in Hindi. For Tibetan I could **not verify** which verb controls the subject's case in V1-ནས V2 chains
(ངས་ཁ་ལག་བཟས་ནས་ཕྱིན). Safe design: in a chain, accept the subject if its marking satisfies **any** verb in the chain.
Flag only when it satisfies none. Reviewer question.

### 3.8 Experiencer subjects: Hindi को-subjects ↔ Tibetan ལ-subjects and involuntary verbs

Hindi: मुझे भूख लगी है, मुझे पता है (subject in the dative). `nA_padA → kartā takes को` is in the TAM table. Tibetan:
possession ང་ལ་དངུལ་ཡོད (frame Obl-Abs), needing (ང་ལ་… དགོས), and involuntary verbs that take བྱུང / སོང rather than པ་ཡིན.
Build: `vol` flag (the SOAS lexicon has Voluntary / Involuntary for most lemmas) drives VERB-PER-03; frame `Obl-Abs`
drives CASE-21.

### 3.9 Where the parallel breaks (do not over-trust it)

1. **No gender / number / person agreement** on Tibetan verbs. Most of what Hindi and Punjabi checkers do
   (modifier–noun, subject–verb agreement) has nothing to check in Tibetan.
2. **Case marking is not a reliable guide to arguments.** "Tibetan case-marking does not provide a failsafe way of
   identifying verb arguments (Tournadre, 2010)" (Faggionato & Garrett 2019, verified). Tournadre replaces the
   Sanskrit-style eight cases with ten and stresses that the markers are optional and multifunctional
   (https://escholarship.org/uc/item/94d0447c; abstract-level summary only).
3. **Arguments are dropped freely.** A karaka chart's "mandatory" column cannot be used: a missing subject is normal.
   Only check a slot when a candidate filler is actually present.
4. **Ergative is partly pragmatic** (contrast, emphasis). Extra ergatives on intransitives are not always errors.
5. **No word spaces.** Hindi checkers start from words; we start from syllables. Longest-match against our own
   lexicons replaces the tokenizer.
6. Garrett's own attempt to find verb arguments by rule "has worked very well with transitive verbs, where arg1 is
   marked with ergative case. The main challenge has been to detect the argument structure of verbs with multiple
   arguments lacking case-marking." (same paper). This tells us which checks are feasible: **ergative-related ones
   yes; unmarked-object ones no.**

## 4. The minimum NLP we need (no full parser)

### 4.1 Is a clause splitter + verb lexicon + particle tagger enough?

Yes, for the checks listed in 5.5, with FLAG output. Evidence:

- The Punjabi checker needs exactly: lexicon lookup, tagger, chunker with clause boundaries and head words. Its authors
  say the approach "can be applied for languages that lack advanced resources like full parser".
- The Paninian parser needs: morphology, local word grouping by finite-state rules, a karaka chart per verb. The
  "core parser" is only a matching step over groups.
- Garrett's Tibetan grammar G3 works from POS tags plus helper tags for "candidate constituent junctures"
  (`LEFT_NP_BOUNDARY = VERB or ADP or PUNCT or SCONJ or PART`) and verb classes such as `VMOVE`.

Tibetan needs less than Hindi in one way and more in another:

| Component | Hindi / Punjabi needs | Tibetan equivalent | Have it? |
|---|---|---|---|
| Tokeniser | whitespace | syllable split on tsheg | Yes (`syllables.ts`) |
| Morph analyser | full-form lexicon (gender, number, case, tense, transitivity) | verb stem table (which stem is this?) + final-letter class of each syllable | Partly (`data/02-verb-stems.json`, 201 verbs; final-letter classes in `particles.ts`) |
| POS tagger | 600+ tags, rule-based | **Only 6 labels matter**: `VERB(stem, lemma)`, `AUX`, `CASE(kind)`, `CONV` (ནས ཏེ སྟེ དེ ཅིང ཞིང ཤིང), `NEG`, `PUNCT`; everything else is `X`. Plus small closed classes: `PRON(person, reg)`, `PLACE`, `TIME`, `TITLE`. | Partly (particles yes; verb/aux tagging no) |
| Chunker | NP and VP chunks, heads | **Verb group** (FSA, see 3.3) + **marked noun phrase** = the run of `X` syllables ending in a `CASE` particle. Unmarked NPs are *not* chunked (too ambiguous). | No |
| Clause boundaries | from chunker | shad, or a `CONV` particle right after a verb group, or a nominaliser + case after a verb (པའི, པར, པས) | No |
| Verb frames | in the lexicon ("transitivity") or karaka charts | `frames[]` per verb (5.4) | Source data exists (4.2) |
| Generator | morphological generator | particle-form generator + verb-group generator | Particle: yes. Verb group: no |

The main risk is not parsing. It is **word ambiguity at syllable level** (མི "person" / negation; མ "mother" / negation;
བྱས past of "do" / part of a noun; ཟ "eat" / "itch"). The mitigation used by every system above: a verb counts as a
verb only **in verb position** (directly before an auxiliary, a converb particle, a sentence-final particle or a
shad). A verb-shaped syllable elsewhere is `X`.

### 4.2 Open Tibetan resources (licences checked; quotes are from the pages)

| Resource | Role for us | What is in it | Licence | Usable in a closed product? |
|---|---|---|---|---|
| **eroux/tibetan-verbs-database**: `verbinator.xml` (Nathan Hill's source file) and `db.csv` (https://github.com/eroux/tibetan-verbs-database) | **Verb frames + stems + volition + transitivity.** The dhātupāṭha. | Per entry: `<pres> <past> <fut> <imp>` stems with source sigla; `<volition>` Voluntary / Involuntary; `<transitivity>` Transitive / Intransitive; `<syntax>` argument frame such as `[Erg. Abs.]`, `[Abs. Obl.]`, `[Erg. Obl.]` (mostly cited to Hackett 2003); translations; notes. (Structure seen in the first 100 KB of a 1.6 MB file.) | README: "Nathan Hill allowed the publication of his source file under CC0 license." and "this database has no copyright and can be considered public domain." | **Yes.** We already use `db.csv` for stems. The frames, volition and transitivity are in the same repo and are not yet used. |
| **tibetan-nlp/lexicon-of-tibetan-verb-stems** (https://github.com/tibetan-nlp/lexicon-of-tibetan-verb-stems; Zenodo https://zenodo.org/records/4726990) | The same Hill dictionary, already flattened: `lemmas.txt` = lemma, volitionality, frame, meanings; `verbs-with-lemmas.txt` = form, tag (`v.pres`, `v.past`, `v.fut`, `v.imp`, `v.invar`), lemma | "nearly 1900 lemmas". Frame values seen: Erg-Abs, Abs-Obl, Abs, Abs-Ass, Abs-Abl, Abs-Instr, Erg-Obl, Obl-Abs, Erg-Obl-Abs, Erg. README: "transitivity and causation information has not yet been incorporated". | **No licence file in the repo.** Zenodo says "Other (Open)", "No further description." | **Unclear.** Use it as a guide to the format, but build our table from the CC0 `verbinator.xml`. Or ask Edward Garrett / Nathan Hill for a line of permission. |
| **SOAS POS lexicon of Classical Tibetan** (Zenodo https://zenodo.org/records/574876; repo https://github.com/tibetan-nlp/soas-lexicons) | Word → POS tag list (verbs from Hill 2010; other words from hand-tagged texts) | `Lexicons.zip`, 88 kB | Zenodo: "Creative Commons Attribution 4.0 International". Repo LICENSE.md: CC BY 4.0, "share or adapt the material for any purpose, even commercially". | **Yes, with attribution.** Classical vocabulary; useful for the closed classes (case markers, converbs, auxiliaries). |
| **Classical Tibetan corpus, hand-annotated** (https://github.com/tibetan-nlp/classical-tibetan-corpus) | Gold POS tags + **hand-drawn verb–argument arcs** (arg1, arg2) in CoNLL-U for five texts | Small | Each text: "Creative Commons Attribution 4.0 International License (CC-BY)" | **Yes, with attribution.** Best use: a test set for the frame checker ("does our frame for verb V accept the gold arguments?"). Classical style only. |
| **ACTib v2** (Meelen & Roux, https://zenodo.org/records/3951503) | Large corpus, automatically segmented and POS-tagged | 185 million tokens, 845 MB | "Creative Commons Attribution 4.0 International" | **Yes, with attribution.** Use offline: count which particles really follow each verb (to confirm frames) and as a "clean text" false-alarm test. Classical, machine-tagged: expect noise. |
| **Modern Tibetan corpus** (https://github.com/tibetan-nlp/modern-tibetan-corpus; Zenodo https://zenodo.org/records/4727129) | Modern texts with hand-annotated verb arguments | Blog posts, news, fiction | Repo shows MIT, **but** six texts carry "CC BY-NC-ND 3.0" in their metadata and six have no licence field | **No** for anything shipped. Do not copy text or derived tables. Reading it to learn patterns is fine. |
| **tibcg3** (https://github.com/tibetan-nlp/tibcg3) | Constraint grammars G1–G3 from the paper: NP-internal dependencies, verb–argument rules, "fixing rules" | CG-3 rule files | MIT (repo sidebar). The engine VISL CG-3 is GPL with a paid proprietary option (https://edu.visl.dk/cg3/chunked/license.html, search snippet). | **Rules: yes** (MIT; port the ideas to TypeScript). **Engine: no** (GPL). |
| **old-tibetan-corpus** | — | — | MIT (org page) | Not relevant (Old Tibetan). |
| **botok** (code) / **botok-data** | word tokenizer with POS | — | Code Apache-2.0 (https://pypi.org/project/botok/). Data: mixed; one list is said to derive from a CC-BY 4.0 corpus. Team doc already rates the dictionary data "not cleared". | Code yes but it is Python and not needed. Data: keep the existing "no". |
| Meelen & Hill memory-based tagger | POS tagger for Classical Tibetan | — | **Licence not found** in this session. | Unknown; not needed. |
| "A visual dictionary of Tibetan verb valency" (SOAS, https://soas-repository.worktribe.com/output/441558/) | Corpus-based valency dictionary | — | Page returned 403; **not verified** | Unknown. Worth a manual look. |

Attribution list to keep if we use them: Hill (verb lexicon, CC0, no duty but polite), Hill & Garrett (POS lexicon,
CC BY 4.0), Meelen & Roux (ACTib, CC BY 4.0), tibetan-nlp (classical corpus, CC BY 4.0; tibcg3, MIT).

## 5. Recommended architecture for the Yigly rule engine

### 5.1 Pipeline (six stages, Pāṇini-style visibility)

```
model output
   │
 S0 NORMALISE      Unicode, mark order, tsheg code points          (ordered list, invisible)      ORTH-01/02
 S1 TAG (saṃjñā)   syllables → labels: final-letter class, VERB(lemma, stem), AUX, CASE(kind, form),
                   CONV, NEG, PRON(person, reg), PLACE, TIME, TITLE, AMBIG, and spans: QUOTE, FORMULA,
                   MANTRA, NAME                                     (no text change)
 S2 WORD           spelling inside a syllable / word               (AUTO or FLAG)                 ORTH-*, CASE-13
 S3 GROUP          verb group FSA → TAM label; marked noun phrases; clause boundaries; re-tag after S2
 S4 CLAUSE         frame checks, register agreement, tense/time, order   (FLAG only)             CASE-15…23, VERB-*, HON-*, ORDER-*
 S5 SURFACE        particle allomorphy, shad/tsheg                 (ordered list, AUTO)           CASE-01…12, PUNCT-*
```

Visibility rules (the asiddha idea):

1. Inside one stage every rule reads the **same snapshot**. Edits are collected, conflicts resolved (5.3), then
   applied together. No rule sees a half-edited text.
2. A later stage sees the AUTO edits of earlier stages. It never sees FLAG proposals.
3. S5 runs last on purpose: when S2 fixes a spelling, the final letter may change, and the particle form must follow.
   When S4 proposes "add an ergative", it asks the S5 generator for the right form, so the suggestion is already
   in final shape.
4. S4 is skipped for a clause when S1–S3 could not make sense of it (unknown verb, two verb candidates, verb group not
   in the table, an AMBIG syllable in a slot the rule needs). Silence is the default.

### 5.2 Rule format

```ts
interface Rule {
  id: string;                  // 'CASE-15'
  stage: 'S0'|'S2'|'S4'|'S5';
  kind: 'operation'|'guard';   // vidhi | niyama
  scope?: string;              // section condition (adhikāra): e.g. 'not-in:QUOTE,FORMULA,MANTRA'
  pattern: {                   // declarative, so two rules can be compared
    target: Cond;              // what is changed / flagged
    left?: Cond[]; right?: Cond[];
    clause?: ClauseCond;       // S4 only: verb class, frame, TAM set, slot filler
  };
  exceptions?: Cond[];         // inline apavāda: small, rule-specific
  overrides?: string[];        // explicit: this rule beats these rule IDs
  action: 'AUTO'|'FLAG';
  suggest: (ctx) => string[];  // 1–3 options, built by the generators
  message: string;             // plain-language reason shown to the user
  confidence: number;
  tests: { mustChange: [string, string][]; mustNotChange: string[] };
  killSwitch: string;          // env flag, one per rule
}
type Cond = { word?: string[] } | { class?: string } | { feature?: Record<string,string> } | { letters?: RegExp };
```

Notes: `Cond` has four levels on purpose (word, class, feature, letters). That is the specificity ladder. Lists live in
data files and are referred to by class name. `mustNotChange` is required and non-empty for every rule (the trap
sentences).

### 5.3 Ordering general rules and exceptions

Resolution when two rules in the same stage touch the same span:

1. **GUARD beats operation.** A guard is the strongest exception ("never touch ཤེས").
2. **Explicit `overrides`** next.
3. **Specific beats general** (utsarga / apavāda): compare the `target` + context conditions.
   `word` > `class` > `feature` > `letters`; with equal level, more context conditions wins.
4. **Inner beats outer** (word integrity): S2 result stands; an S5 rule re-runs on the corrected word.
5. **AUTO vs FLAG on one span**: if they agree, keep the AUTO. If they disagree, downgrade to one FLAG with both options.
6. Still tied: the rule that comes **later in the file** wins (*vipratiṣedhe paraṃ kāryam*), and a lint test reports
   the tie so a human adds an `overrides` line.

How to write a new exception: never edit the general rule's code. Add a more specific rule or a word to a data
class. Example with existing cases:

| General rule (utsarga) | Exception (apavāda) | Level | Today |
|---|---|---|---|
| CASE-03 la-don by final letter (ན → དུ) | ཀུན་ཏུ, ཤིན་ཏུ (da-drag words) | word | `DA_DRAG_WORDS` inline |
| CASE-01 genitive ཡི after a vowel is verse → prose form | ཡི before རང / མུག / གེ (ཡི་རང, ཡི་མུག, ཡི་གེ) | word | `AFTER_YI` inline |
| CASE-06 concessive ཡང → ཀྱང by final letter | ཡང + ཆེན / འཛོམས / སྐྱིད (names) | word | `YANG_NAMES` inline |
| CASE-01 "གི after open syllable → འི" | verb stem + གི + AUX (imperfective) | class + feature | built (CASE-05) |
| VERB-NEG "མ + imperative-only stem is wrong" | མ་སོང, མ་ཕྱིན, མ་ཐུབ | word | doc only |
| CASE-15 "no ergative with Abs-frame verb" | subject is not a pronoun (cause / instrument) | class | doc only |

A lint script should print, for every general rule, the list of rules and words that block it. That printout is the
"exceptions" column of the rules document, generated instead of hand-kept.

### 5.4 Verb frame table

```ts
interface VerbEntry {
  lemma: string;                         // present stem, no tsheg
  sense?: string;                        // 'eat' | 'itch' when one spelling has two entries
  stems: { pres: string[]; past: string[]; fut: string[]; imp: string[] };
  frames: Frame[];                       // one or more; a clause passes if ANY frame accepts it
  tr: boolean;                           // ཐ་དད་པ
  vol: 'vol'|'invol'|'both';
  reg: 'plain'|'hon'|'humble';
  classes: string[];                     // 'VMOVE','VGIVE','VPERCEIVE','VSAY','LIGHT','COPULA','EXIST'
  ergative: 'perfective'|'always'|'optional'|'never';   // derived from frame, overridable per verb
  source: string; reviewed: boolean;
}
type Slot = 'Erg'|'Abs'|'Obl'|'Ass'|'Abl';   // Obl = la-don, Ass = དང, Abl = ནས / ལས
type Frame = Slot[];                         // first slot = subject
```

Ten verbs filled in. Frames and volition are **as given in the SOAS / Hill lexicon** (`lemmas.txt`, read 2026-11-11).
Stems are the common ones and must be taken from `data/02-verb-stems.json`. `tr`, `classes` and `ergative` are my
derivation. Nothing here is reviewed by a native speaker.

| # | lemma | gloss | pres / past | frame (source) | vol (source) | tr | classes | ergative | subject expects | other slot expects |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | འགྲོ | go | འགྲོ / ཕྱིན, སོང | Abs-Obl | Voluntary | no | VMOVE | never | no marker | place + la-don |
| 2 | ཟ | eat | ཟ / བཟས, ཟོས | Erg-Abs (ཟ་√2; √1 "itch" and √3 are Abs-Obl) | Voluntary | yes | — | perfective | ergative in the past | object bare |
| 3 | མཐོང | see | མཐོང (invariable) | Erg-Abs | Involuntary | yes | VPERCEIVE | optional | ergative accepted, not required | object bare |
| 4 | གཏོང | send, give | གཏོང / བཏང | Erg-Obl-Abs (√1) | Voluntary | yes | VGIVE, LIGHT | perfective | ergative in the past | receiver + la-don; thing bare |
| 5 | ལྟ | look at | ལྟ / བལྟས | Erg-Obl (√1); Erg-Abs (√2 "read") | Voluntary | yes | VPERCEIVE | perfective | ergative in the past | thing looked at + la-don (√1) |
| 6 | སྡོད | sit, stay | སྡོད / བསྡད | Abs-Obl (√1) | Voluntary | no | — | never | no marker | place + la-don |
| 7 | ན | be ill | ན (invariable) | Abs | Involuntary | no | — | never | no marker | — |
| 8 | འཕྲད | meet | འཕྲད / ཕྲད | Abs-Ass | Involuntary | no | — | never | no marker | person + དང |
| 9 | འཆི | die | འཆི / ཤི | Abs-Obl | Involuntary | no | — | never | no marker (a cause may carry the ergative form: ནད་ཀྱིས) | — |
| 10 | དགའ | like, be glad | དགའ (invariable) | Abs-Obl | Involuntary | no | — | never | no marker | liked thing + la-don |

Extra rows we need that the lexicon also covers: བྱེད "do" (Voluntary, Erg-Abs; LIGHT), འབྲི "write" (√1 Voluntary,
Erg-Abs), ཉོ "buy" (Voluntary, Erg-Abs), ཤེས "know" and ཐོས "hear" (Involuntary, Erg-Abs), སླེབ "arrive" (Involuntary,
Abs), འོང "come" (Abs), སྦྱིན "give" (Voluntary, Erg-Abs), ཞུ √1 (Voluntary, Erg-Abs), གནང (Voluntary, Erg-Abs). ཡོད
"have" should be `Obl-Abs` (possessor + ལ), my entry, to be checked. Honorific ཕེབས and humble འབུལ have **no frame**
in the source: inherit the frame of the plain verb through `data/03-honorifics.json`.

TAM table (the Tibetan version of Bharati & Sangal's Fig. 3). My proposal, unreviewed:

| TAM label (from the verb-group FSA) | Stem required | Effect on an `Erg…` frame | Effect on subject presence |
|---|---|---|---|
| `PERF`: past + པ་ཡིན / པ་རེད / སོང / བྱུང / ཚར / བཞག, or bare past + shad | past | ergative **expected** on an overt subject | optional |
| `IMPF`: pres + གི་ཡོད / གི་འདུག / གི་ཡོད་རེད | present | ergative optional (never flag its absence) | optional |
| `FUT`: pres/fut + གི་ཡིན / གི་རེད | present or future | ergative optional | optional |
| `CONV`: stem + ནས / ཏེ / སྟེ / དེ | past before ནས (VERB-CONN-01) | as PERF, but the subject may belong to the next verb: accept if it fits **any** verb in the chain | usually absent |
| `IMP`: imperative stem (+ ཤིག / དང / རོགས) | imperative | no check | absent |
| `MODAL`: stem + དགོས / ཐུབ / འདོད / ཆོག / རྒྱུ | — | **no check** (subject marking varies) | optional |
| `NMLZ`: stem + པ / བ + case | — | no check in v1 | — |

### 5.5 Clause-level checks to run (all FLAG)

Run per clause, on the last verb group, only if: exactly one verb candidate in verb position, lemma in the table,
verb group accepted by the FSA, clause not inside QUOTE / FORMULA, no AMBIG syllable in the slot being checked.

| Check | Condition | Suggestion | Existing ID | Expected precision |
|---|---|---|---|---|
| K1 extra ergative | all frames of all verbs in the chain start with `Abs`; a `PRON` + ergative is in the clause | drop the ergative | CASE-15 | high (pronoun-only) |
| K2 ergative before a copula | verb is COPULA; `PRON` + ergative | drop the ergative | CASE-16 | high |
| K3 genitive where an ergative is needed | a genitive particle is directly followed by the verb group (nothing for it to modify), frame has `Erg` | genitive → ergative of the same letter class | CASE-23 | high (structural) |
| K4 missing ergative | a frame starts with `Erg`; TAM = PERF; clause-initial `PRON` or `TITLE` with **no** marker; no other ergative in the clause; `ergative ≠ optional` | add ergative (form from S5 generator) | new ("missing ergative": part of the 215-error kind with 0% coverage today) | medium; start pronoun-only |
| K5 missing la-don on a destination | class VMOVE, frame has `Obl`; a `PLACE` noun directly before the verb group, bare | add la-don | CASE-17 | medium |
| K6 possessor without ལ | verb is EXIST (ཡོད / མེད / འདུག) with frame `Obl-Abs`; clause-initial `PRON` + ergative, or bare `PRON` followed by a noun and ཡོད | → `PRON` + ལ | CASE-21 | medium |
| K7 register agreement | `reg(subject)` vs `reg(verb)` per the table in 3.4 | plain / honorific / humble alternative | HON-01/03/06 | medium |
| K8 volition vs auxiliary | `vol = invol` and first person and auxiliary པ་ཡིན | → བྱུང / སོང | VERB-PER-03 | low–medium; spoken style only |
| K9 time word vs TAM | `TIME(past)` in the clause and TAM = IMPF / FUT (with the blockers already listed in the rules doc) | past forms | VERB-TIME-01…03 | medium |
| K10 verb group not in the FSA | e.g. pres + སོང, V + གི་ཡོད + ནས, V + གི + མི + ཡོད | regenerate the group from (lemma, TAM) | VERB-STEM-01/02, VERB-CONN-02, VERB-NEG-02/03 | **high**; several of these are already AUTO in the doc and can stay AUTO because the bad string is never correct |
| K11 something after the final verb group | non-particle syllables between the verb group and the shad | "move before the verb" | ORDER-01 | medium |
| K12 receiver / associate marker | VGIVE receiver bare; Abs-Ass verb without དང | add ལ / དང | new | low; leave off by default, HINT to the model |

Not feasible by rule (leave to the model, add as HINT): a missing or wrong marker on an **unmarked** object, tense from
meaning, word order inside the noun phrase. This matches Garrett's finding that verb arguments "lacking case-marking"
are the hard part.

### 5.6 How to measure

| Measure | How | Target |
|---|---|---|
| **Per-rule precision** | For every rule: hits on the reviewed 734 + reviewed draft set, each hit judged right / wrong against gold | AUTO: no wrong hit. FLAG: ≥ 85% before default-on; rules between 60% and 85% ship behind a switch |
| **False alarms on correct text** | (a) the 174 already-correct cases and trap sentences; (b) a larger "clean" set: reviewer-approved modern prose, plus a sample of ACTib (CC BY 4.0) for particle rules | AUTO: 0 on (a); report flags per 1,000 sentences on (b); FLAG budget ≤ 1 per 100 clean sentences |
| **Recall by error kind** | The table in RULES-COVERAGE §1 ("fixed by rules alone"), extended with "flagged with the gold answer among the options" | track per kind; first goal: the 0% kinds (ergative with the verb, verbs, honorifics) above 40% |
| **Model + rules** | existing exact-match and errors-found columns | must not drop for any model |
| **Round trip** (Vidyut-style) | For every verb × TAM: generate the verb group, run the checker: no hit. For every final-letter class × particle: same | 100% |
| **Mutation recall** | Take correct sentences; apply each rule's inverse (strip an ergative before a transitive past, add one before འགྲོ, swap a stem); the rule must fire and restore the original | cheap recall figure with no hand-labelling; report per rule |
| **Idempotence** | `fix(fix(x)) == fix(x)` on all test text | 100% |
| **Frame table quality** | On the CC BY classical corpus with gold arg1 / arg2 arcs: share of gold clauses our frame for that verb accepts | diagnostic only (classical ≠ modern) |
| **Rule interaction lint** | list every pair of rules that can match the same span with no specificity or `overrides` winner | 0 unresolved |

Reference point for expectations: the Punjabi checker's whole-system figures are P 76.79% / R 87.08%, and the German
systems it cites are at P 67–81%. If our clause FLAG rules reach 85% precision on reviewed data they are ahead of the
published rule-based checkers for related languages.

### 5.7 Build order (fits steps 3–4 of the existing rules doc)

1. Import frames, volition and transitivity from the CC0 `verbinator.xml` into `data/02-verb-stems.json` for our 201
   verbs (script + diff for the reviewer). Add `classes` by hand for about 40 verbs (VMOVE, VGIVE, EXIST, COPULA, LIGHT).
2. S1 tagger + S3 verb-group FSA (TAM label) with round-trip tests. This alone delivers K10.
3. Rule record + conflict resolver + lint; move today's inline exception lists into data classes (no behaviour change;
   the 1,305-case check must stay identical).
4. K1, K2, K3 (pronoun-only, structural) behind the FLAG channel. Measure. Then K4, K5, K6, K7.
5. Mutation tests and the clean-text false-alarm report in the benchmark script.

## 6. Open questions for the native reviewer (new ones from this research)

1. In V1-ནས V2 chains, which verb decides the subject's case (ངས་ཁ་ལག་བཟས་ནས་ཕྱིན or ང་ཁ་ལག་བཟས་ནས་ཕྱིན)?
2. Are the frames in 5.4 right for modern written Tibetan, especially མཐོང (ergative optional?), དགའ and འཆི (Abs-Obl)?
3. Is a bare past stem + shad (no auxiliary) common enough in modern prose to count as PERF?
4. With དགོས / ཐུབ / འདོད, is there any subject marking that is clearly wrong?
5. Is "genitive directly before a verb" (K3) ever correct in modern prose (relative clauses without པ)?

## 7. What I could not verify

- Kiparsky's "Elsewhere Condition" paper, and the individual sūtra numbers in 1.2: from memory.
- Sanskrit Heritage, sanskrit_parser and SanskritShala licences and details: not fetched.
- Vidyut: licence and design from search summaries, not from the repo files.
- Hindi grammar facts in 3.1, 3.4, 3.8 (ने exceptions, आप/तुम/तू agreement, को-subjects): textbook knowledge.
- "Utkarsh" and a Hindi checker by Kshirsagar: not found. Nepali (Bal) and Bangla (Alam) only through other papers.
- LanguageTool language list: search snippet only.
- IIIT-H shallow parser licence; Meelen & Hill tagger licence; SOAS "visual dictionary of verb valency" (403).
- `verbinator.xml`: I saw the structure in the first 100 KB only. The frame and volition values in 5.4 were read from
  the flattened `lemmas.txt` in the tibetan-nlp repo (same source dictionary, but that repo has no licence file).
  Before shipping, read the same fields out of the CC0 file and confirm they match.
- All Tibetan example sentences and my `tr` / `classes` / `ergative` / TAM columns: not reviewed by a native speaker.
