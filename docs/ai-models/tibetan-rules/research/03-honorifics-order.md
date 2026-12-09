# Check of the team spec

Document 03: honorifics (ཞེ་ས), register, word order, sentence punctuation.

Scope: written Modern Standard Tibetan (MST), as checked by Yigly's deterministic rule layer that runs
after the AI model. Status words used below:

- **VERIFIED** — standard, widely attested usage that I am confident of and that agrees with at least one
  cited source or with every reference I know. Still goes to the native reviewer, but low risk.
- **WRONG** — the claim is incorrect; the correction and reason are given.
- **PARTIAL** — right only in some contexts; the limits are stated.
- **UNVERIFIED** — plausible, but I could not confirm it; the native reviewer must decide before it is coded.

Web sources were thin for word-by-word honorific tables (the best printed references, Goldstein's
*Tibetan-English Dictionary of Modern Tibetan*, Tournadre & Dorje's *Manual of Standard Tibetan* and the
Walter & Taube honorific manual, are not freely online). Most pair verdicts therefore rest on general
knowledge of MST and are marked so. Sources consulted are listed in section 7.


### 1a. Team spec section 6.2 (honorific nouns) and 6.3 / 6.4 (verbs, first person)

| # | Claim | Verdict | Correction / note | Source |
|---|---|---|---|---|
| S1 | སྐུ་ལུས = body (hon.) | UNVERIFIED | Seen in letters (སྐུ་ལུས་བདེ་ཐང), but the standard honorific of ལུས་པོ / གཟུགས་པོ is **སྐུ་གཟུགས** (or bare སྐུ). Use སྐུ་གཟུགས as the canonical pair. | general knowledge; our own seed list already has ལུས་པོ→སྐུ་གཟུགས |
| S2 | སྐུ་ཁྲག = blood (hon.) | VERIFIED (likely) | — | general knowledge |
| S3 | སྐུ་པར = photo (hon.) | VERIFIED | plain པར | general knowledge |
| S4 | གསུང་སྐད = voice / language | PARTIAL | "voice (hon.)" is right. "Language" is not the normal sense; the honorific of སྐད་ཆ (speech, words) is **གསུང** / **བཀའ**. | general knowledge |
| S5 | གསུང་ཆོས = teaching | VERIFIED | a Dharma talk given by a lama; the verb is ཆོས་གསུང (plain ཆོས་བཤད) | general knowledge |
| S6 | ཐུགས་སེམས = mind | UNVERIFIED | The standard honorific of སེམས is bare **ཐུགས**. ཐུགས་སེམས occurs in modern writing but should not be a correction target. | general knowledge |
| S7 | ཐུགས་བསམ = thought | PARTIAL | Exists, but the usual honorific of བསམ་པ (thought, intention) is **དགོངས་པ**; of the verb བསམ is **དགོངས**. | general knowledge |
| S8 | ཕྱག་བྲིས = letter / writing | VERIFIED | handwriting / letter of a respected person; also ཕྱག་ཡིག. A letter *to* a superior is humilific **ཞུ་ཡིག**. | general knowledge |
| S9 | ཕྱག་རྟགས = gift | UNVERIFIED (probably WRONG as given) | ཕྱག་རྟགས is most often read as a respected person's signature / seal-mark. The gift a visitor *offers* is **ཕྱག་རྟེན** (humilific in use). Do not code ཕྱག་རྟགས = gift until the native reviewer confirms. | general knowledge |
| S10 | ཞབས་རྗེས = footprint | VERIFIED | also in ཞབས་རྗེས་སུ་འབྲང "follow (a master)" | general knowledge |
| S11 | ཞབས་སྟེགས = chair | WRONG (likely) | ཞབས་སྟེགས is a footrest / footstool. A respected person's seat is **བཞུགས་ཁྲི** (chair, throne) or **བཞུགས་གདན** (seat, cushion). | general knowledge — UNVERIFIED for the reviewer |
| S12 | དབུ་སྐྲ = hair | VERIFIED | plain སྐྲ | general knowledge |
| S13 | དབུ་ཁྲིད = leader | WRONG (as an honorific) | དབུ་ཁྲིད is an ordinary modern word ("leadership, to lead": དབུ་ཁྲིད་བྱེད). It is not the honorific of a plain word. Listing it teaches the engine that any word starting with དབུ is honorific, which is false (also དབུ་མ, དབུ་ཅན, དབུ་མེད, དབུས). | general knowledge |
| S14 | སྤྱན་ཆབ = tears | VERIFIED | plain མིག་ཆུ | general knowledge |
| S15 | སྤྱན་ཤེལ = spectacles | VERIFIED | plain མིག་ཤེལ | general knowledge |
| S16 | ཞལ་ལག = food | VERIFIED | plain ཁ་ལག | general knowledge |
| S17 | ཞལ་པར = telephone | VERIFIED | plain ཁ་པར (Wikibooks spells it ཞེལ་པར — that is a typo) | https://en.wikibooks.org/wiki/Tibetan/Nouns |
| S18 | བྱེད → hon. གནང, hum. ཞུ | PARTIAL | གནང is right as the honorific light verb. ཞུ is humilific only in fixed noun + ཞུ phrases toward a respected person (འཚམས་འདྲི་ཞུ "pay respects", ཞབས་ཏོག་ཞུ "serve", མཇལ་ཁ་ཞུ "have an audience", བཀྲ་ཤིས་བདེ་ལེགས་ཞུ). It is **not** a general replacement for བྱེད (ངས་ལས་ཀ་ཞུ is wrong). High literary honorific: མཛད. | general knowledge |
| S19 | འགྲོ → hon. ཕེབས, hum. བཅར | VERIFIED | བཅར is "to go/come to a respected person's place" (ཁྱེད་རང་གི་སར་བཅར་ཆོག་གམ). Plain ཕྱིན / འགྲོ is fine for the writer going anywhere else. | general knowledge |
| S20 | ཟ → hon. བཞེས, hum. ཞུ / གསོལ་བ་བཏབ | **WRONG (humilific)** | Honorific བཞེས / མཆོད is right (high: གསོལ). There is no general humilific "eat"; the writer simply uses ཟ. **གསོལ་བ་འདེབས** (past བཏབ) means "to pray, supplicate", not "eat". (Note the irony: bare གསོལ is a *high honorific* for eat/drink/wear, the opposite of humilific.) | general knowledge |
| S21 | སྡོད → hon. བཞུགས, hum. (སྡོད retained) | VERIFIED | correct, no humilific. | general knowledge |
| S22 | བཤད → hon. གསུང, hum. ཞུ | VERIFIED | present གསུང, past གསུངས; humilific present ཞུ, past ཞུས. | general knowledge |
| S23 | སྤྲོད → hon. གནང, hum. འབུལ | VERIFIED | direction matters: the respected person gives → གནང; the writer gives to a respected person → འབུལ (past ཕུལ). | Benjamins chapter on "give" in Tibetan (gnang / phul as honorific / humilific of sprad): https://www.jbe-platform.com/content/books/9789027260154-cal.29.07eri |
| S24 | 6.4: first-person pronouns never take honorific verbs or honorific noun prefixes; auto-rewrite | PARTIAL — must not auto-fix | True for the writer's **own actions and own body/belongings** (ང་ཕེབས་ → ང་འགྲོ). False as a sentence-level rule: (a) the honorific verb may belong to someone else in the same sentence (ངས་ཁྱེད་རང་ལ་ཕེབས་རོགས་གནང་ཞེས་ཞུས་པ་ཡིན "I asked you to please come"; ཁོང་གིས་ང་ལ་དཔེ་ཆ་གནང་བྱུང "he gave me a book"); (b) honorific nouns can be someone else's thing in a first-person sentence (ངས་རྒན་ལགས་ཀྱི་ཕྱག་དཔེ་ཀློག་པ་ཡིན "I read the teacher's book"); (c) fixed courtesy phrases (ཐུགས་རྗེ་ཆེ, དགོངས་དག, ཕེབས་པར་དགའ་བསུ་ཞུ) carry honorific words about the addressee. Must be FLAG-ONLY and only when ང / ངས / བདག is the *subject* of that verb. | general knowledge |
| S25 | 6.4 example ང་འགྲོ་གི་ཡིན "instead of ང་ཕེབས་གི་ཡིན" | WRONG (side error) | The bad example is also mis-spelled: after a ས suffix the connective is ཀྱི, so it would be ཕེབས་ཀྱི་ཡིན. The corrected ང་འགྲོ་གི་ཡིན is right. | particle sandhi rules |
| S26 | 6.1 example ཁོང་གིས་ཡི་གེ་བྲིས་སོང་ | WRONG (register) | ཁོང is the respectful "he/she", so the verb should be honorific: ཁོང་གིས་ཡི་གེ་བྲིས་གནང་སོང་ / ཕྱག་བྲིས་གནང་སོང་. (The spec's own example breaks the spec's own rule.) | general knowledge |
| S27 | 6.4 lists ངེད་ཅག among pronouns that can never take honorific | VERIFIED with caveat | ངེད་ཅག / བདག་ཅག are themselves humble "we". Caveat: plain ང་ཚོ can include a respected person (ང་ཚོ་དང་རྒན་ལགས) — writers then normally use the plain verb (they do not honour a group that contains themselves) — so do **not** flag a plain verb there, and do not force an honorific. | general knowledge |

### 1b. The team's verb mappings

| # | Claim | Verdict | Correction / note |
|---|---|---|---|
| M1 | འགྲོ → ཕེབས | VERIFIED | |
| M2 | ཕྱིན → ཕེབས | VERIFIED | Do not touch ཕྱིན inside compounds (ཕ་རོལ་ཕྱིན, ཕར་ཕྱིན "pāramitā"). |
| M3 | ཡོང → ཕེབས | PARTIAL | Only when ཡོང is the main verb "come" with a respected subject. ཡོང is also a future/eventual auxiliary and an "it happens" verb (ཆར་པ་ཡོང་གི་རེད "it will rain"; V+ཡོང "will come about") — never honorify those. |
| M4 | སྡོད / བསྡད → བཞུགས | VERIFIED | Includes "live, reside". Also the progressive V+ནས་བསྡད་ཡོད → V+ནས་བཞུགས་ཡོད for a respected subject (UNVERIFIED as a must). |
| M5 | ཟ / བཟས / འཐུང → བཞེས or མཆོད | VERIFIED | Both are standard; མཆོད is very common for eat/drink (ཇ་མཆོད་རོགས་གནང). High honorific (for lamas): གསོལ. Use གསོལ་ཇ / ཞལ་ལག for the honorific nouns. |
| M6 | བཤད / ལབ / ཟེར → གསུང / གསུངས | PARTIAL | Correct for the verb "say". **Never** for the reported-speech / hearsay ཟེར (…རེད་ཟེར། "they say", …ཟེར་གྱི་འདུག) or the quotative ཞེས / ཅེས — those mark the source of information, not a respected speaker. Tense: present གསུང, past གསུངས. |
| M7 | ལྟ / བལྟས → གཟིགས | VERIFIED | |
| M8 | ཉོ / ཉོས → གཟིགས | VERIFIED (likely) | Standard Lhasa usage (Goldstein lists gzigs as hon. of nyo). Native reviewer to confirm for exile written usage. |
| M9 | ཤེས → མཁྱེན | VERIFIED | |
| M10 | ཧ་གོ → མཁྱེན | UNVERIFIED | Plausible (ཧ་གོ་སོང → མཁྱེན་སོང); alternative ཐུགས་ལ་ཆུད. Reviewer. |
| M11 | hum. བྱེད → ཞུ | PARTIAL | see S18. |
| M12 | hum. འགྲོ → བཅར | VERIFIED | see S19. |
| M13 | hum. ཟ → ཞུ | **WRONG** | see S20; no humilific "eat". |
| M14 | hum. བཤད → ཞུ | VERIFIED | |
| M15 | hum. སྤྲོད → འབུལ | VERIFIED | past ཕུལ. |
| M16 | noun + བྱེད → noun + གནང | VERIFIED (with limits) | Correct for light-verb compounds with a respected agent (སློབ་སྦྱོང་བྱེད → སློབ་སྦྱོང་གནང). Limits: (1) if the noun itself has an honorific, swap both (ལས་ཀ་བྱེད → ཕྱག་ལས་གནང, ཁ་པར་རྒྱག → ཞལ་པར་གནང); (2) never touch བྱེད in nominal words (བྱེད་པོ "agent", བྱེད་སྒོ "activity", བྱེད་སྟངས "method", བྱེད་སྒྲ "ergative"); (3) with a first-person agent stay plain. |
| M17 | ལས་ཀ → ཕྱག་ལས | VERIFIED | |
| M18 | "A first-person subject must never take an honorific verb; rewrite to plain or humilific" | PARTIAL — FLAG-ONLY | The rule is sound for the writer's own action. Exceptions found: (1) **quoted speech** of a respected person about themselves: the respected speaker uses plain words for their own acts, and in indirect speech the reporter honours them: བླ་མས་སང་ཉིན་ཆོས་གསུང་རྒྱུ་ཡིན་ཞེས་གསུངས། — inside a direct quote «ང་སང་ཉིན་ཆོས་བཤད་ཀྱི་ཡིན» stays plain. A checker must not "fix" the plain verb inside the quote, and must not flag the reported honorific. (2) **ང་ཚོ including a respected person** — keep plain; do not flag either way. (3) **Addressee's action inside a first-person sentence**: ངས་ཁྱེད་རང་ལ་ཡི་གེ་འདི་གཟིགས་རོགས་ཞུ་རྒྱུ་ཡིན — the subject is ང, but གཟིགས is the addressee's action in the embedded request; correct. (4) **Benefactive / recipient**: ཁོང་གིས་ང་ལ་ལམ་སྟོན་གནང་བྱུང — ང is the recipient, not the agent. (5) **Courtesy formulas**: ཐུགས་རྗེ་ཆེ, དགོངས་དག, ཕེབས་པར་དགའ་བསུ་ཞུ. (6) **Rewriting direction**: "plain or humilific" must be chosen by meaning — ང་ཕེབས → ང་འགྲོ (plain) unless the writer is going *to a respected person* (→ བཅར); ངས་གནང → ངས་སྤྲད (plain) or ངས་ཕུལ (humilific, if the recipient is respected). Code cannot choose this safely → FLAG with both options. |

### 1c. Our seed list (`backend/src/utils/tibetan/honorifics.ts`) and the prompt list (`grammar.prompt.ts`)

The prompt addendum repeats the seed list, so every fix below applies to both (a test keeps them in step).

| Pair in seed list | Verdict | Fix |
|---|---|---|
| བལྟས→གཟིགས, ལྟ→གཟིགས, བལྟ→གཟིགས | VERIFIED | — |
| ཉལ→གཟིམས | VERIFIED | present stem is གཟིམ, past གཟིམས; prefer ཉལ→གཟིམ and add ཉལ་(past)→གཟིམས only when past context (ཉལ is both). |
| འགྲོ→ཕེབས, ཕྱིན→ཕེབས, སླེབས→ཕེབས | VERIFIED | — |
| ཡོང→ཕེབས | PARTIAL | auxiliary ཡོང must be excluded (M3). |
| མགོ→དབུ, ལག་པ→ཕྱག, ལག→ཕྱག | VERIFIED | ལག as a bare token is risky (ཁ་ལག is one word; a tokenizer split would produce ཁ་ཕྱག). Match only whole tokens. |
| བཤད→གསུངས, ཟེར→གསུངས, ཟེར་བ→གསུངས་པ, ལབ→གསུངས | PARTIAL | tense (present → གསུང); hearsay ཟེར excluded (M6). |
| ལངས→བཞེངས | VERIFIED | — |
| ཟ→བཞེས, བཟས→བཞེས | VERIFIED | also མཆོད. |
| ཁ→ཞལ | PARTIAL / risky | ཁ is also "surface, top" and part of many words (ཁ་ཤས "some", ཁ་སང "yesterday", ཁ་བྱང "address", སྒོ་ཁ "doorway"). Only as whole token meaning mouth/face of a respected person. FLAG-ONLY. |
| ཁང་པ→གཟིམ་ཤག | UNVERIFIED | Goldstein-style usage gives གཟིམ་ཤག as hon. "room/house"; for a lama's residence བཞུགས་སྒར; bedroom གཟིམ་ཁང. Reviewer. |
| **སྤྲད་པ→ཕུལ་བ, སྤྲད→ཕུལ, སྤྲོད→ཕུལ, སྤྲོད→འབུལ** | **WRONG (as honorific)** | ཕུལ / འབུལ are **humilific** (the writer or a lower person gives *to* a respected one). Labelling them "honorific" makes the classifier explain a correct humilific as an honorific and lets the prompt push ཕུལ onto a respected *giver* ("the teacher ཕུལ me a book" is wrong; it is གནང). Also སྤྲོད (present) → ཕུལ (past) mixes tenses: present humilific is འབུལ. Move these to a separate HUMILIFIC_PAIRS list with a direction note. The seed list also has སྤྲོད→གནང and སྤྲད→གནང — both right for a respected giver — so the list currently contradicts itself. |
| ཟེར་བ→གསུངས་པ | VERIFIED | (tense-neutral nominal is fine) |
| ལུས་པོ→སྐུ་གཟུགས | VERIFIED | |
| མིང→མཚན | VERIFIED | |
| **ལྟ→མཇལ** | **WRONG** | མཇལ is **humilific**: "to see / meet / have audience with a respected person" (ངས་རྒན་ལགས་མཇལ་བྱུང). The honorific of ལྟ is གཟིགས (already in the list). Remove or move to humilific list as མཐོང / ཐུག → མཇལ. (When two respected people meet, MST uses མཇལ་འཕྲད་གནང.) |
| ཤེས→མཁྱེན | VERIFIED | |
| སྤྲོད→གནང, སྤྲད→གནང | VERIFIED | for a respected giver. |
| **སྦྱོང→གནང** | **WRONG** | Replacing the verb loses its meaning: ཡི་གེ་སྦྱོང ("learn letters") → ཡི་གེ་གནང ("give letters"). The honorific is **སྦྱོང་གནང** / **སློབ་སྦྱོང་གནང** — add གནང, do not replace. Same for any content verb: V → V + གནང. |
| བྱེད→གནང, བྱས→གནང, བྱས་པ→གནང་བ | VERIFIED | light verb only (M16). |
| བསྡད→བཞུགས, སྡོད→བཞུགས | VERIFIED | |
| རྒྱག→གནང | PARTIAL | only as light verb in a noun + རྒྱག compound with an honorific substitute (ཁ་པར་རྒྱག → ཞལ་པར་གནང, སྐོར་བ་རྒྱག → སྐོར་བ་གནང). Literal "hit, throw, build" must not change. |
| སྐད་ཆ་དྲིས→བཀའ་འདྲི་གནང | VERIFIED | "asked (hon.)". |
| ལས་ཀ→ཕྱག་ལས | VERIFIED | |
| **ལྟད→གཟིགས** | **WRONG** | ལྟད is not a verb; it occurs in ལྟད་མོ "show, spectacle". The honorific of ལྟད་མོ་ལྟ is ལྟད་མོ་གཟིགས — the noun stays. If a tokenizer ever splits ལྟད་མོ, this pair produces གཟིགས་མོ. Remove. |
| **ན→སྐུ་བསྙུང** | **WRONG / dangerous** | (1) ན is one of the most frequent particles in Tibetan (locative "in", conditional "if": ཡིན་ན, and part of ནས). Any token match on ན will mass-produce false corrections. (2) The honorific of the verb ན "be ill" is **སྙུང** (ཁོང་སྙུང་གི་འདུག) or the phrase **སྐུ་ཁམས་མ་བདེ**; "སྐུ་བསྙུང" is UNVERIFIED as a form. Remove from the auto list; keep only as a prompt hint "ན་ (be ill) → སྙུང / སྐུ་ཁམས་མ་བདེ". |
| ཉན→གསན | VERIFIED | |

Prompt rule text (`GRAMMAR_SYSTEM` Tibetan rules) — two more problems:

- `Casual: རང་ ང་ ཁྱེད་` is **WRONG**. ཁྱེད / ཁྱེད་རང is the *polite* "you" (the honorific counterpart of ཁྱོད); the casual
  "you" is ཁྱོད / ཁྱོད་རང. ང is neutral first person, not "casual". Suggested replacement:
  `Plain: ཁྱོད་ ཁོ་ མོ་ མགོ་ ལག་པ་ ཁ་ | Polite/honorific: ཁྱེད་རང་ ཁོང་ དབུ་ ཕྱག་ ཞལ་ སྐུ་ གསུང་ ཐུགས་ | Humble (writer): བདག་ ཞུ་ འབུལ་ བཅར་ མཇལ་`.
- `GRAMMAR_TIBETAN_ADDENDUM` rule 1 says "parent of a respected person". In Tibetan usage one's **own** parents and elders are
  normally spoken of with honorifics too (ཨ་མ་ལགས་ཕེབས་སོང). Suggest "a parent or elder (including the writer's own)".
- Rule 4 "no tsheg before shad except after ང" is VERIFIED (see PUNCT-02).

---

## 2. The system

### 2.1 Three levels

| Level | Tibetan name | Used for | Examples |
|---|---|---|---|
| Plain | ཕལ་སྐད / ཕལ་ཚིག | the writer's own body, things and actions; peers, juniors, animals, objects | མགོ, ཟ, འགྲོ, བཤད |
| Honorific | ཞེ་ས (high honorific ཞེ་ས་མཐོ་པོ for the Dalai Lama and high lamas) | body, belongings, kin, actions and states of a respected person (the addressee, teacher, lama, elder, official, guest, the writer's own parents and elders) | དབུ, བཞེས, ཕེབས, གསུང; high: མཛད, གསོལ, སྐུ་གཤེགས |
| Humilific | humble forms (the team's name "ཐོབ་སྐད" is UNVERIFIED) | the writer's (or a lower person's) action **directed at** a respected person: giving, saying, asking, visiting, meeting, receiving | འབུལ / ཕུལ, ཞུ / ཞུས, བཅར, མཇལ, ཞུ་ཡིག |

Key facts (VERIFIED: general knowledge, and the Kyoto University Linguistic Research 42 (2023) paper says verbs have honorific and humilific forms, nouns mostly only honorific, honorifics far outnumber humilifics, the first person has humble pronouns and the 2nd/3rd person only honorific ones. https://repository.kulib.kyoto-u.ac.jp/dspace/bitstream/2433/287601/1/kulr_42_59.pdf, read via a search summary because the PDF text could not be fetched):

1. Only a **closed set** of verbs has humilific forms: give, say / ask / request, go or come to, meet / see, receive, serve. Everything else the writer does stays plain.
2. The honorific depends on **who the word belongs to**, not on who is talking. That is the agent of a verb, the owner of a body part or object, or the person in a state (ill, happy, tired, born, dead).
3. Honorific nouns and verbs **agree**. A respected agent gets an honorific verb *and* honorific nouns for their own things (ཁོང་གིས་ཞལ་ལག་བཞེས་སོང). ཁོང་གིས་ཁ་ལག་བཞེས་སོང is a weaker but common mix.
4. A respected person talks about **themselves in plain words**. Honouring yourself is a strong error, or a joke.

### 2.2 How honorific nouns are built

Most honorific nouns are compounds. An honorific "classifier" syllable is joined to the meaning syllable of the plain word, or to another syllable. The classifier shows the domain.

| Prefix | Domain | Examples (plain → honorific) |
|---|---|---|
| དབུ "head" | head, things on the head | སྐྲ → དབུ་སྐྲ; ཞྭ་མོ → དབུ་ཞྭ |
| སྤྱན "eye" | eye, seeing | མིག → སྤྱན; མིག་ཆུ → སྤྱན་ཆབ; མིག་ཤེལ → སྤྱན་ཤེལ |
| ཞལ "mouth, face" | mouth, face, eating, promises | ཁ་ལག → ཞལ་ལག; ཁ་པར → ཞལ་པར; ཁ་ཆེམས → ཞལ་ཆེམས; ཁས་ལེན → ཞལ་བཞེས |
| གསུང "speech" | speech, voice, teaching | སྐད → གསུང་སྐད; སྐད་ཆ → གསུང; ཆོས་བཤད → གསུང་ཆོས |
| ཐུགས "mind" | mind, feelings, intentions | སེམས → ཐུགས; སེམས་ཁྲལ → ཐུགས་ཁྲལ; སྙིང → ཐུགས་ཀ; དོ་སྣང → ཐུགས་སྣང |
| ཕྱག "hand" | hands, things handled, work, writing | ལག་པ → ཕྱག; ལས་ཀ → ཕྱག་ལས; དཔེ་ཆ → ཕྱག་དཔེ; ཡོ་བྱད → ཕྱག་ཆས; སྨྱུ་གུ → ཕྱག་སྨྱུག |
| ཞབས "foot" | feet, going; humilific use in ཞབས་ཞུ, ཞབས་ཏོག "service" | རྐང་པ → ཞབས |
| སྐུ "body" | body, health, life, image, the people around them | ལུས་པོ → སྐུ་གཟུགས; ཁམས → སྐུ་ཁམས; ཚེ → སྐུ་ཚེ; པར → སྐུ་པར; ཁྲུས → སྐུ་ཁྲུས |
| གཟིམ "sleep" | sleeping, rooms | ཉལ་ཁང → གཟིམ་ཁང; ཉལ་ཁྲི → གཟིམ་ཁྲི |
| གསོལ "eat / drink (high)" | food, drink, kitchen | ཇ → གསོལ་ཇ; ཟས → གསོལ་ཟས; ཐབ་ཚང → གསོལ་ཐབ |
| བཞུགས "sit / stay" | seats, residence | སྟན → བཞུགས་གདན; བཞུགས་ཁྲི; བཞུགས་སྒར |
| ན་བཟའ | clothes | གོས / གྱོན་ཆས → ན་བཟའ |
| དགུང | age | ལོ (age) → དགུང་ལོ |
| འཁྲུངས "be born" | birth | སྐྱེས་སྐར → འཁྲུངས་སྐར; སྐྱེས་ཡུལ → འཁྲུངས་ཡུལ |
| བཀའ "word, command" | speech of high persons, kindness, reply | ལན → བཀའ་ལན; དྲིན → བཀའ་དྲིན; སློབ་སྟོན → བཀའ་སློབ |

Some honorifics are single, unrelated words: ཤངས (nose), ལྗགས (tongue), ཚེམས (teeth), མགུལ (neck), སྙན (ear), ཆབ (water), ཆིབས (horse, to ride), མཚན (name), ཡབ / ཡུམ (father / mother), སྲས (son, child).

**False-positive warning for code:** a word that *starts* with one of these prefixes is not always honorific. Examples: དབུ་མ (Madhyamaka), དབུ་ཅན / དབུ་མེད (script styles), དབུས (centre, Ü), དབུ་ཁྲིད (leadership), ཕྱག་འཚལ (to prostrate, a humble act), ཞབས་ཞུ / ཞབས་ཏོག (service, humilific), སྐུ་ཞབས (Mr., a title), ཞལ་འདེབས (donation), གསུང་རབ (scripture). A detector must use a word list, not the first syllable.

### 2.3 Honorific verbs: two mechanisms

1. **Suppletive verbs** (a different word): འགྲོ/ཡོང/ཕྱིན → ཕེབས; སྡོད → བཞུགས; ཟ/འཐུང → བཞེས/མཆོད; བཤད/ཟེར → གསུང; ལྟ/མཐོང/ཉོ → གཟིགས; ཉན → གསན; ཤེས → མཁྱེན; བསམ → དགོངས; ཉལ → གཟིམ; ལང → བཞེངས; ཁྱེར → བསྣམས; གྱོན → གསོལ; སྐྱེ → འཁྲུངས; ཤི → གྲོངས / སྐུ་གཤེགས; ན → སྙུང; སྤྲོད → གནང; ལེན → བཞེས.
2. **Light-verb compounds**: a plain noun + བྱེད / རྒྱག / གཏོང becomes (the honorific noun, if one exists) + **གནང**. The high literary form is **མཛད**. A content verb with no honorific of its own takes **V + གནང**: བྲིས → བྲིས་གནང; ཀློག → ཀློག་གནང; སློབ → སློབ་ཁྲིད་གནང. For requests, V-རོགས་གནང "please V" is polite toward any addressee.

### 2.4 Agreement rules for the checker

- **A1 Respected agent → honorific verb.** If the clause's agent or subject is a respect trigger (2.5), its main verb should be honorific or V+གནང.
- **A2 Writer's own action → plain (or humilific toward a respected person).** If the agent is ང / ངས / ང་ཚོ / བདག / ངེད, the verb must not be a pure honorific verb: ཕེབས, བཞུགས, གནང ("give / do"), གསུང, གཟིགས, མཁྱེན, བཞེས, མཆོད, གསན, གཟིམ, དགོངས, བཞེངས, མཛད.
- **A3 Writer acts toward a respected person → humilific** where one exists: give → འབུལ/ཕུལ, say or ask → ཞུ, go to → བཅར, meet → མཇལ. Plain here is a mild and common error; honorific is a strong error.
- **A4 Possessor agreement.** A body part or belonging of a respected person takes the honorific noun (ཁོང་གི་དབུ, not ཁོང་གི་མགོ). The writer's own takes the plain noun (ངའི་མགོ, never ངའི་དབུ).
- **A5 No mixing in one clause.** A respected agent should not take a plain verb when an honorific exists. Common real errors: ཁོང་འགྲོ་གི་རེད (→ ཕེབས་ཀྱི་རེད); རྒན་ལགས་ཀྱིས་བཤད་སོང (→ གསུངས་སོང); ཁྱེད་རང་ཟ་རོགས (→ བཞེས་རོགས / མཆོད་རོགས); ཁྱེད་རང་ག་པར་འགྲོ་གི་ཡིན (→ ཕེབས་ཀྱི་ཡིན). The reverse errors: ང་ཕེབས་པ་ཡིན (→ ཕྱིན་པ་ཡིན); ངས་ཁོང་ལ་དེབ་གནང་བ་ཡིན (→ ཕུལ་བ་ཡིན).
- **A6 Pronoun and verb agreement.** ཁྱོད (plain "you") or ཁོ (plain "he") with an honorific verb is a register mix. Usually the pronoun is the error (ཁྱོད་ཕེབས → ཁྱེད་རང་ཕེབས). FLAG.

### 2.5 Words that signal a respected referent (trigger list for code)

- Pronouns: ཁྱེད, ཁྱེད་རང, ཁྱེད་རང་ཚོ, ཁྱེད་ཚོ, ཁྱེད་རྣམས, ཁྱེད་ཅག (literary), ཁོང, ཁོང་ཚོ, ཁོང་རང, ཁོང་རྣམ་པ, ཁོང་རྣམས.
- Any noun or name followed by **ལགས**: རྒན་ལགས, ཨ་མ་ལགས, ཨ་ཅག་ལགས, ཇོ་ལགས, པོ་ལགས, མོ་ལགས, ཀུ་ཤོ་ལགས, [name]ལགས.
- Titles: སྐུ་ཞབས, བླ་མ, རིན་པོ་ཆེ, དགེ་བཤེས, མཁན་པོ, སློབ་དཔོན, དགེ་རྒན, སྲིད་སྐྱོང, བཀའ་བློན, any noun + མཆོག, གོང་ས་མཆོག, སྐྱབས་མགོན, ཡིད་བཞིན་ནོར་བུ, ཀུན་གཟིགས, ཡབ, ཡུམ, ཡབ་ཡུམ, སྲས.
- Kin terms for elders and the parent generation: ཨ་ཕ, ཨ་མ, པ་ལགས, ཨ་ཅག, ཨ་ཇོ, ཨ་ཁུ, ཨ་ནེ, ཨ་ཞང, ཨ་མྱེས, མོ་མོ, རྨོ་ལགས. Younger siblings, children and friends take plain words.
- Respect depends on context. ཁོ / མོ / ཁྱོད mark a plain referent; when the agent is one of these, A1 does not apply.

Words that look like triggers but are not: ཁོང inside ཁོང་ཁྲོ "anger" and ཁོང་པ "interior"; རྒྱལ་བ "victory" (also "Buddha"). Match whole words only.

### 2.6 HON rules

| ID | Rule | Correct (gloss) | Wrong | Check type | False-positive risk | Action |
|---|---|---|---|---|---|---|
| HON-01 | The writer's own action must not use a pure honorific verb. | ང་ཁ་སང་ལྷ་སར་ཕྱིན་པ་ཡིན། "I went to Lhasa yesterday." | ང་ཁ་སང་ལྷ་སར་ཕེབས་པ་ཡིན། | word list + subject detection: ང/ངས/ང་ཚོ/ང་ཚོས/བདག/བདག་གིས/ངེད at clause start, and the honorific verb is the last verb before that clause's auxiliary, with no clause marker (ནས/ཏེ/སྟེ/ཅིང/ཞེས/ཟེར/རོགས) in between | Medium: quotes, embedded requests (ངས་ཁྱེད་རང་ལ་ཕེབས་རོགས་ཞུས), ང as recipient (ང་ལ…གནང་བྱུང). Exclude a verb followed by རོགས, ང marked with ལ, and text inside «» “” or before ཞེས/ཅེས/ཟེར | FLAG-ONLY (offer plain and humilific options) |
| HON-02 | Writer giving to a respected person uses humilific འབུལ / ཕུལ, not honorific གནང. | ངས་རྒན་ལགས་ལ་ཕྱག་རྟེན་ཕུལ་བ་ཡིན། "I offered the teacher a gift." | ངས་རྒན་ལགས་ལ་ཕྱག་རྟེན་གནང་བ་ཡིན། | word list: ངས + trigger + ལ + གནང before a final auxiliary | Low to medium (གནང also appears in V+གནང requests) | FLAG-ONLY; AUTO-FIX for the exact pattern `ངས … [trigger]ལ … གནང་(བ་ཡིན/པ་ཡིན)` once the reviewer approves |
| HON-03 | Respected agent + plain suppletive verb → honorific verb. | རྒན་ལགས་ཁ་སང་ལྷ་སར་ཕེབས་སོང་། "The teacher went to Lhasa yesterday." | རྒན་ལགས་ཁ་སང་ལྷ་སར་ཕྱིན་སོང་། | word list: trigger at clause start, plain verb from the list right before the auxiliary | Medium: the trigger may not be the agent (རྒན་ལགས་ཀྱི་སར་ང་ཕྱིན), auxiliary ཡོང, hearsay ཟེར | FLAG-ONLY |
| HON-04 | Respected possessor + plain body-part or belonging noun → honorific noun. | ཁོང་གི་དབུ་ན་གི་འདུག "His head aches." | ཁོང་གི་མགོ་ན་གི་འདུག | word list: `[trigger] + genitive` directly followed by a plain noun from the list | Low (genitive adjacency is precise) | AUTO-FIX for VERIFIED nouns; FLAG otherwise |
| HON-05 | The writer's own body part or belonging must not be honorific. | ངའི་མགོ་ན་གི་འདུག "My head aches." | ངའི་དབུ་ན་གི་འདུག | word list: ངའི/ང་ཚོའི/བདག་གི/ངེད་ཀྱི directly followed by an honorific noun | Low. Exclude kin and title nouns (ང་ཚོའི་རྒན་ལགས་ཀྱི་ཕྱག་དཔེ). Check only the noun directly after the first-person genitive. | AUTO-FIX (direct adjacency only) |
| HON-06 | Plain pronoun + honorific verb → polite pronoun. | ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན། "Where are you going?" | ཁྱོད་ག་པར་ཕེབས་ཀྱི་ཡིན། | word list | Medium (sarcasm, quotes, deliberately mixed dialogue) | FLAG-ONLY |
| HON-07 | Never replace a content verb with bare གནང; use V + གནང. | རྒན་ལགས་ཀྱིས་ཡི་གེ་བྲིས་གནང་སོང་། "The teacher wrote a letter." | རྒན་ལགས་ཀྱིས་ཡི་གེ་གནང་སོང་། ("…gave a letter": meaning changed) | letters alone (checks our own fixes) | none | internal guard |
| HON-08 | An honorific noun with a plain light verb → གནང. | ཁོང་གིས་ཞལ་པར་གནང་བྱུང་། "He phoned (me)." | ཁོང་གིས་ཞལ་པར་བཏང་བྱུང་། / …ཞལ་པར་བརྒྱབ་བྱུང་། | word list: honorific noun + བྱེད/བྱས/རྒྱག/བརྒྱབ/གཏོང/བཏང | Low (the honorific noun already shows a respected agent) | AUTO-FIX |
| HON-09 | A plain noun with honorific light verb → honorific noun, where a VERIFIED pair exists. | ཁོང་ཕྱག་ལས་གནང་གི་འདུག "He is working." | ཁོང་ལས་ཀ་གནང་གི་འདུག | word list | Low to medium (ལས་ཀ་གནང is common and some reviewers accept it) | FLAG-ONLY (style) |
| HON-10 | Hearsay and quotative ཟེར, ཞེས, ཅེས are never made honorific. | ཁོང་སང་ཉིན་ཕེབས་ཀྱི་རེད་ཟེར། "They say he will come tomorrow." | ཁོང་སང་ཉིན་ཕེབས་ཀྱི་རེད་གསུངས། (now means "he said") | letters alone: ཟེར directly after a final auxiliary (རེད/ཡིན/ཡོད/འདུག/སོང) | none | internal guard (block ཟེར→གསུངས there) |
| HON-11 | The auxiliaries ཡོང / སོང / བྱུང are never made honorific. | ཁོང་ཕེབས་ཡོང་། "He will come." | ཁོང་ཕེབས་ཕེབས་། | letters alone: ཡོང/སོང/བྱུང directly after a verb | none | internal guard |
| HON-12 | First person inside a direct quote stays plain. | བླ་མས་«ང་སང་ཉིན་ཡོང་གི་ཡིན»ཞེས་གསུངས། "The lama said, 'I will come tomorrow.'" | changing the inner ཡོང to ཕེབས | letters alone: skip spans inside «» “” "" or ending in ཞེས/ཅེས/ཟེར | none | internal guard (stops HON-01/03 inside quotes) |
| HON-13 | A respected agent should not take a humilific verb. | རྒན་ལགས་ཀྱིས་ང་ལ་དཔེ་ཆ་གནང་བྱུང་། "The teacher gave me a book." | རྒན་ལགས་ཀྱིས་ང་ལ་དཔེ་ཆ་ཕུལ་བྱུང་། | word list: trigger agent + ཕུལ/འབུལ/ཞུས/བཅར/མཇལ | Medium: between two respected people humilific is correct (a minister ཕུལ to the Dalai Lama) | FLAG-ONLY |
| HON-14 | Fixed courtesy formulas are never flagged: ཐུགས་རྗེ་ཆེ, བཀའ་དྲིན་ཆེ, དགོངས་དག, སྐུ་ཁམས་བཟང, ཕེབས་པར་དགའ་བསུ་ཞུ, བཀྲ་ཤིས་བདེ་ལེགས་ཞུ, ག་ལེར་ཕེབས, ག་ལེར་བཞུགས, ལགས་སོ, ལགས་ཡིན. | — | — | word list | — | whitelist |
| HON-15 | Remove the dangerous seed pairs (ན→སྐུ་བསྙུང, ལྟད→གཟིགས, ལྟ→མཇལ, སྦྱོང→གནང) and split ཕུལ/འབུལ into a humilific list. | — | — | data fix | — | data fix (one PR) |

---

## 3. Pair list and register examples (files)

- `03-honorifics.json`: 273 entries `{plain, honorific, humilific, pos, gloss, verified, note?}`, with 174 VERIFIED, 75 LIKELY and 24 UNVERIFIED.
  VERIFIED means a standard pair I am confident of from general MST knowledge, consistent with the sources in section 7.
  **No entry has been checked by a native reviewer yet.** Entries with `plain: null` are honorific-only or humilific-only words
  (ཐུགས་རྗེ་ཆེ, ཕྱག་འཚལ, མཇལ་ཁ…). Notes flag the risky tokens (ཁ, ལག, ན, ཡོང, སོང, ཟེར).
- For code, use only `VERIFIED` rows whose `note` has no "never"/"only"/"risky" warning for AUTO-FIX. Everything else is FLAG or prompt-hint only.
- `03-register-examples.json`: 8 sets × 6 styles (simple, standard, formal, academic, shorter, longer) with glosses and a
  confidence of medium or low per sentence. Sets REG-04, REG-06 and REG-08 are also good **negative tests** for HON-01: they are
  first-person sentences that correctly contain honorific words for the addressee.

---

## 4. Word order

### 4.1 Facts (VERIFIED unless marked)

Wikipedia's Lhasa Tibetan article supports the core facts: verb-final, loosely SOV, objects and adverbs before the verb,
adjectives after the noun, genitive before its head, and demonstratives and numerals after the noun
(https://en.wikipedia.org/wiki/Lhasa_Tibetan, "Syntax and word order").

- **Clause:** [Time] [Agent(-ERG)] [Place / Recipient / other adverbials] [Object] [Verb] [Auxiliary / evidential] [final particle]. Time
  words usually come first or right after the subject (ཁ་སང, དེ་རིང, ཉིན་རེར, ཆུ་ཚོད་བརྒྱད་ལ). The order of the noun phrases before the verb is
  fairly free, because case particles mark their roles. The **verb complex is always last**.
- **Noun phrase:** Noun + Adjective + Numeral + Demonstrative + Plural/case: ཁང་པ་ཆེན་པོ་གསུམ་པོ་དེ་ཚོ "those three big houses";
  indefinite ཞིག/ཅིག/ཤིག comes last (དེབ་གསར་པ་ཞིག). An adjective linked by the genitive comes before the noun (ཆེན་པོའི་ཁང་པ, literary).
- **Genitive phrase** comes before its head: ངའི་དེབ, not དེབ་ངའི. A predicate genitive at the end is fine: དེབ་འདི་ངའི་རེད "this book is mine".
- **Negation** sits directly before the verb stem, or is fused into the auxiliary:
  - མི + present/future stem; མ + past stem or imperative: མི་འགྲོ, མ་སོང, མ་འགྲོ (don't go). A wrong pairing such as མི་བྱས is an error (→ མ་བྱས).
  - Negative copulas and auxiliaries: ཡིན→མིན / མ་ཡིན / མ་རེད; ཡོད→མེད / ཡོད་མ་རེད; འདུག→མི་འདུག. With V+gi+aux, the
    negation goes on the auxiliary: འགྲོ་གི་མེད, འགྲོ་གི་མ་རེད, not མི་འགྲོ་གི་ཡོད.
  - Noun+verb compounds take the negation on the verb part: ལས་ཀ་མི་བྱེད, not མི་ལས་ཀ་བྱེད. The same holds for honorifics: ཕྱག་ལས་མི་གནང.
- **Questions:** a yes/no question takes a question particle after the auxiliary. The particle agrees with the final letter:
  གམ ངམ དམ ནམ བམ མམ འམ རམ ལམ སམ ཏམ (ཡིན་ནམ, ཡོད་དམ, རེད་དམ, འདུག་གམ). Colloquial forms are ཡོད་པས, རེད་པས, ཡིན་པས.
  A question with a question word (ག་རེ, སུ, ག་པར, ག་དུས, ཅི, ག་ཚོད) normally takes **no** yes/no particle in MST:
  ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན། Classical texts do allow ཅི་ཞིག་ཡིན་ནམ, so treat this as FLAG-ONLY (UNVERIFIED as an error in literary style).
  A question particle in the middle of a sentence is legitimate in "whether…or" and embedded questions: ཡོང་གི་ཡིན་མིན་ང་ལ་ཤེས་ཀྱི་མེད.
- **Auxiliary closes the clause:** nothing but final particles (ས, ཀ, ལགས, ཟེར, a question particle, a slar-bsdu ending) may
  follow the sentence-final auxiliary before the shad.

### 4.2 The test sentence

`ཁོ་ཚོས་ཉིན་རེར་སློབ་གྲྭ་འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ།` → `ཁོ་ཚོ་ཉིན་རེར་ཆུ་ཚོད་བརྒྱད་ལ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།`

This has three separate errors:
1. **Order:** the time phrase ཆུ་ཚོད་བརྒྱད་ལ is placed after the auxiliary. It must move before the verb phrase, next to ཉིན་རེར.
2. **Case:** འགྲོ is intransitive, so ཁོ་ཚོས → ཁོ་ཚོ (no ergative). The destination needs the la-don: སློབ་གྲྭ → སློབ་གྲྭར (ར after a vowel ending).
3. **Evidential (UNVERIFIED, flag only):** in spoken-standard Lhasa grammar, ཡོད after a 3rd-person subject is "egophoric" (it is
   normally for the speaker). Habitual 3rd person is usually འགྲོ་གི་ཡོད་རེད or འགྲོ་གི་རེད. Written exile and news Tibetan often uses
   bare ཡོད neutrally, so the proposed correction is acceptable in written style. Do not auto-fix; at most suggest it.

### 4.3 Can code detect "material after the final auxiliary before the shad"?

**Yes, as FLAG-ONLY, with a narrow pattern.** It is not safe as an auto-fix: moving phrases needs parsing, and the moved phrase
also needs its case particle fixed.

Algorithm (per shad-delimited segment, after tokenizing, e.g. botok):
1. Skip the segment if it is inside quotes («» “” "" ‘’), is a heading, list item, caption or date line, or the document is
   marked as poetry or verse. Verse lines have equal syllable counts and end in ། ། or ༎ — skip when 3 or more consecutive segments
   have equal syllable counts.
2. Find the **last finite ender** E in the segment (list below), counting only an ender that is not followed by a
   nominalizer or connective (པ/བ/པའི/བའི/ན/ནས/ཀྱང/ཡང/པས/བས/དང/ཏེ/སྟེ/དེ/ཅིང/ཞིང/ཤིང/གིན/བཞིན/མཁན/རྒྱུ/ཙང/ཟེར/ཞེས/ཅེས).
3. If tokens follow E, and **every** token after E is in the allowed tail set (another auxiliary such as རེད after ཡོད, an evidential,
   a question particle, ས, ཀ, ལགས, ཟེར, ཞུ, ཨ, a slar-bsdu ending), do nothing.
4. Otherwise, if the tail is a **noun phrase ending in a case or postposition particle** (ལ, ར, རུ, དུ, ཏུ, སུ, ན, ནས, ལས, གིས, ཀྱིས, གྱིས,
   ཡིས, སྐབས་སུ, རྗེས་སུ, སྔོན་ལ, ནང་དུ, ཐོག་ལ), FLAG ORDER-01 and suggest moving the tail before the verb phrase.
5. In all other cases do nothing. The tail may be a second sentence that is missing its shad; PUNCT-04 handles that.

**Finite enders and auxiliaries** (the stems the check must know, with negated forms):
- Copulas and existentials: ཡིན, མིན, མ་ཡིན, རེད, མ་རེད, ཡོད, མེད, འདུག, མི་འདུག, ཡོད་རེད, ཡོད་མ་རེད, ཡོང, ཡོང་གི་རེད, ལགས.
- Aspect / evidential auxiliaries after a verb: (གི/ཀྱི/གྱི/ཡི)་ཡོད, …ཡོད་རེད, …རེད, …འདུག; (པ/བ)་ཡིན, …རེད; སོང, བྱུང, ཡོང, མྱོང,
  ཚར, ཟིན, ཐུབ, ཆོག, དགོས, འདོད, ཤོར; (རྒྱུ)་ཡིན/རེད/ཡོད/མེད; བཞིན་ཡོད, བཞིན་འདུག, བཞིན་པ་རེད, བཞིན་པ་ཡིན (news style); ཡོད་པ་རེད,
  ཡོད་པ་ཡིན, ཡོང་གི་རེད; ཡོད་ས་རེད, འགྲོ་ས་རེད (probability).
- Literary finals (slar bsdu): གོ ངོ དོ ནོ བོ མོ འོ རོ ལོ སོ ཏོ, plus ཡིན་ནོ, ལགས་སོ, འགྱུར་རོ.
- Imperatives and requests: ཤོག, ཅིག/ཞིག/ཤིག (after an imperative verb), རོགས་གནང, རོགས་ཞུ, རོགས, ཨ (softener), ཞུ (letters).
- Question particles: the -མ set above, plus པས, ཡོད་པས, རེད་པས, ག.

**Exceptions (must not flag):**
- Afterthoughts in transcribed speech or chat: ཁོ་ཡོང་གི་རེད། སང་ཉིན། (a separate fragment after a shad is fine; only the same-segment tail is flagged).
- Poetry and songs (inversion is common), quotes, lists, headings, dates ("ཟླ་ ༡༡ ཚེས་ ༩ ཉིན།"), table cells.
- Clause-level shads after adverbial phrases are normal in written Tibetan: ལོ་ ༡༩༥༩ ལོའི་སྐབས་སུ། བོད་མི་… The rule only fires when a
  finite ender comes **before** the tail in the same segment, so this case is safe.
- Relative and nominal clauses: ཁོ་ཡོད་པའི་ཁང་པ…, ཡིན་ན, ཡོད་ཀྱང (step 2 handles these).
- Reported speech: …ཡིན་ཟེར་ནས་ཁོ་ལ་… The ender is followed by ཟེར/ཞེས, so it does not count as the final ender.

### 4.4 ORDER rules

| ID | Rule | Correct | Wrong | Check type | FP risk | Action |
|---|---|---|---|---|---|---|
| ORDER-01 | No adverbial phrase between the final auxiliary and the shad. | ཁོ་ཚོ་ཉིན་རེར་ཆུ་ཚོད་བརྒྱད་ལ་སློབ་གྲྭར་འགྲོ་གི་ཡོད། "They go to school every day at eight." | ཁོ་ཚོས་ཉིན་རེར་སློབ་གྲྭ་འགྲོ་གི་ཡོད་ཆུ་ཚོད་བརྒྱད་ལ། | word list (enders, particles) + tokenizer | Low with the 4.3 algorithm; medium in chat and speech transcripts | FLAG-ONLY |
| ORDER-02 | Negation goes on the auxiliary in V+gi+aux. | ཁོ་འགྲོ་གི་མ་རེད། "He won't go." | ཁོ་མི་འགྲོ་གི་རེད། | letters alone + word list (མི before a verb that is followed by གི/ཀྱི/གྱི + aux) | Low | FLAG (AUTO-FIX for the exact patterns མི V gi ཡོད → V gi མེད and མི V gi རེད → V gi མ་རེད, after review) |
| ORDER-03 | མི takes a present/future stem, མ a past stem or imperative. | ངས་བྱས་མེད། / ང་མ་བྱས། "I didn't do it." | ང་མི་བྱས། | word list (verb stem tables) | Low for verbs with distinct stems (བྱེད/བྱས, ལྟ/བལྟས); none for invariant stems | FLAG-ONLY (verb tables belong to another research topic) |
| ORDER-04 | Negation on the verb part of a noun+verb compound. | ལས་ཀ་མི་བྱེད། | མི་ལས་ཀ་བྱེད། | word list (མི/མ directly before a noun from the compound list) | Low | AUTO-FIX for listed compounds |
| ORDER-05 | Numeral and demonstrative follow the noun. | དེབ་གསུམ་པོ་དེ "those three books" | གསུམ་དེབ / དེ་དེབ | word list | High (lexicalized numeral-first compounds: བཞི་མདོ, གསུམ་ལྡན; classical preposed དེ) | FLAG-ONLY, low priority |
| ORDER-06 | A genitive modifier precedes its head. | ངའི་དེབ། | དེབ་ངའི་ཡག་པོ་འདུག | needs meaning (predicate genitive དེབ་འདི་ངའི་རེད is fine) | High | do not code; leave to the model |
| ORDER-07 | A yes/no question particle comes at the end, after the auxiliary. | ཁྱེད་རང་ཕེབས་ཀྱི་ཡིན་ནམ། | ཁྱེད་རང་ནམ་ཕེབས་ཀྱི་ཡིན། (ནམ "when" is a word, fine) / ཁྱེད་རང་ཡིན་ནམ་ཕེབས། | word list | Medium (ནམ is also "when"; མིན་ནམ in "whether") | FLAG-ONLY |
| ORDER-08 | A question word plus a yes/no particle in MST prose is redundant. | ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན། "Where are you going?" | ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན་ནམ། | word list | Medium (classical and rhetorical use) | FLAG-ONLY, style |
| ORDER-09 | An intransitive verb does not take an ergative subject (from the test sentence; owned by the case-rules topic). | ཁོ་ཚོ་སློབ་གྲྭར་འགྲོ། | ཁོ་ཚོས་སློབ་གྲྭར་འགྲོ། | word list (intransitive verb list) | Medium (ergative marks contrastive focus in Lhasa speech) | FLAG-ONLY |

---

## 5. Sentence-level punctuation

Sources: DigitalTibetan formatting rules (https://digitaltibetan.github.io/DigitalTibetan/docs/tibetan_formatting.html),
Unicode line-breaking notes (https://www.unicode.org/L2/L2005/05073-tibetan-linebreak.html), W3C Tibetan layout requirements
(https://deploy-preview-10--tlreq.netlify.app, discussed at https://lists.w3.org/Archives/Public/public-i18n-archive/2024JanMar/0335.html),
and Wikiversity "Tibetan Language/Punctuation and terma marks". The Rangjung Yeshe wiki page on punctuation returned 403.

| ID | Rule | Correct | Wrong | Check type | FP risk | Action |
|---|---|---|---|---|---|---|
| PUNCT-01 | No tsheg before a shad, except after ང (PUNCT-02). | ཡིན། | ཡིན་། | letters alone | none | AUTO-FIX |
| PUNCT-02 | After a syllable ending in ང (final letter ང, with or without a vowel sign), keep a tsheg before the shad. Some fonts use U+0F0C (non-breaking tsheg) here; accept both. | སོང་། ཡོང་། ངོ་། | སོང། | letters alone | none (only ང-final syllables) | AUTO-FIX |
| PUNCT-03 | After a syllable whose **last letter is ཀ or ག** (a root ཀ/ག with or without a vowel sign, or a suffix ག), and where that letter has no superscript or subscript, the single shad is omitted and a space is written instead. Where a double shad would be written, write ག + space + one shad: ག །. After གས / ཀས (post-suffix ས) the shad is kept. With a stacked root (སྐ, གྲ, སྒ) the shad is kept: སྐུ། གྲུ། | ཡག་པོ་འདུག ཁོ་… / …ཐོག ། | ཡག་པོ་འདུག། / ཡག་པོ་འདུག ། (single position) | letters alone | Low. Some modern writers, newspapers and software put a shad after ག anyway, and dictionaries keep it, so make it a style setting. The DigitalTibetan guide states the rule for line ends. Common modern practice (and Tibetan school grammar) applies it at every sentence end — UNVERIFIED as a universal rule. | AUTO-FIX when the style setting is "traditional" (proposed default); otherwise FLAG |
| PUNCT-04 | A sentence that ends in a finite ender (4.3 list) must be followed by a shad (or by a space, per PUNCT-03) before the next sentence starts. | ཁོ་ཡོང་གི་རེད། ང་འགྲོ་གི་ཡིན། | ཁོ་ཡོང་གི་རེད་ང་འགྲོ་གི་ཡིན། | word list + tokenizer: finite ender followed directly by a new subject (pronoun or noun + ergative or absolutive) | Medium (རེད inside relative or nominal clauses is excluded by the 4.3 step-2 list) | FLAG-ONLY |
| PUNCT-05 | Clause-level shad (like a comma) is allowed after subordinate clauses: …ན། …ཀྱང་། …སྟེ། …ཅིང་། …ནས། …སྐབས་སུ། Do **not** flag these as "sentence ended without a verb". | གལ་སྲིད་ཆར་པ་བབས་ན། ང་མི་འགྲོ། "If it rains, I won't go." | — | word list | — | whitelist |
| PUNCT-06 | The end of a paragraph, section, verse or document takes a double shad: ། ། (shad, space, shad) or ༎ (U+0F0E). Do not insert a line break between the two marks. | …ཡིན། ། | …ཡིན། (at paragraph end) | letters alone | High: modern prose, news and chat often use a single shad at paragraph end | FLAG-ONLY as a style option; never an error |
| PUNCT-07 | Normalize the doubled shad: ༎ ⇄ "། །" are the same. Reject "།།" without a space only in style "traditional"; never change content. | ། ། | །། | letters alone | Low | AUTO-FIX (to "། །") only when the user's style setting asks for it |
| PUNCT-08 | Rin chen spungs shad ༑ (U+0F11) replaces a shad when the last syllable of a phrase is carried over to a new line. It is a typesetting device: accept ༑ wherever ། is valid, never insert it, and never flag it. | — | — | letters alone | — | whitelist |
| PUNCT-09 | Space: put a space after a shad (or double shad) before the next word, and none before a shad, except the ka/ga case (PUNCT-03) and the double-shad space. | ཡིན། ཁོ་… | ཡིན །ཁོ… | letters alone | Low | AUTO-FIX for the "space before shad" case where the preceding letter is not ཀ/ག; FLAG-ONLY for the missing space after a shad (many sources omit it) |
| PUNCT-10 | A shad never begins a line or segment (except after a document opener ༄༅།, sbrul shad ༈ and similar marks). | ཁོ་ཡོང་། | ། ཁོ་ཡོང་། (stray leading shad) | letters alone | Low (༄༅། ། and ༈ are allowed) | AUTO-FIX (delete a stray leading shad) |
| PUNCT-11 | Do not use Western punctuation (. , ? !) inside Tibetan sentences. Use shad. (Exception: mixed Latin text, numbers like ༡.༥ or 1.5, URLs.) | ཡིན་ནམ། | ཡིན་ནམ? | letters alone | Low | FLAG (AUTO-FIX "?" or "." after a Tibetan syllable → ། after review) |
| PUNCT-12 | No shad between a noun and its own case particle, and no shad inside a word. | ཁོང་གིས་… | ཁོང།གིས་… | letters alone (shad followed by a particle such as གི/གིས/ལ/ནས/དང) | Low (a particle never starts a clause; exception: ཞེས after a quoted sentence's shad: …ཡིན། ཞེས་ is fine) | FLAG |
| PUNCT-13 | Gter shad ༔, yig mgo ༄༅, sbrul shad ༈ and the tsheg-shad ༏ are special marks: accept them and never edit them. | — | — | letters alone | — | whitelist |

---

## 6. Open questions for the native reviewer

1. ཕྱག་རྟགས: gift or signature? Is ཞབས་སྟེགས ever "chair"?
2. Honorific of ན "be ill": སྙུང, སྐུ་ཁམས་མ་བདེ, or both? Is "སྐུ་བསྙུང" a real form?
3. ཉོ → གཟིགས in written exile Tibetan?
4. ཧ་གོ → མཁྱེན or ཐུགས་ལ་ཆུད?
5. Shoes: ཞབས་ལྷམ or ཕྱག་ལྷམ? House: གཟིམ་ཤག?
6. PUNCT-03 (no shad after ག) at every sentence end, or only at line end? Which should be Yigly's default?
7. Is bare ཡོད with a 3rd-person subject acceptable in written standard (the test sentence)?
8. All register examples marked "low" in 03-register-examples.json.

## 7. Sources

- Kyoto University Linguistic Research 42 (2023), paper on honorific/humilific forms (read via search summary; the PDF text could not be fetched): https://repository.kulib.kyoto-u.ac.jp/dspace/bitstream/2433/287601/1/kulr_42_59.pdf
- "Emergence of the honorific register in Tibetic languages" (LTBA): https://benjamins.com/catalog/ltba.23010.bia
- Chapter on the verb "give" in Tibetan (gnang / phul): https://www.jbe-platform.com/content/books/9789027260154-cal.29.07eri
- Wikibooks, Tibetan/Nouns (honorific noun examples; contains typos ཞེལ་པར, ཕྱག་དབ): https://en.wikibooks.org/wiki/Tibetan/Nouns
- Wikipedia, Lhasa Tibetan (registers; syntax and word order): https://en.wikipedia.org/wiki/Lhasa_Tibetan
- THL / UVA subject pages on ཞེ་ས and ཞེ་ས་མཐོ་པོ: https://subjects.kmaps.virginia.edu/features/264 , https://mandala.library.virginia.edu/subjects/263/overview/nojs
- Walter & Taube honorific manual (catalogue entry only): https://sources.mandala.library.virginia.edu/node/125333
- Kaikki/Wiktionary ཞེ་ས entry: https://kaikki.org/dictionary/Tibetan/meaning/ཞ/ཞེ/ཞེ་ས.html
- DigitalTibetan formatting rules (shad, ka/ga rule, nga+tsheg, rin chen spungs shad): https://digitaltibetan.github.io/DigitalTibetan/docs/tibetan_formatting.html
- Unicode Tibetan line-breaking rules: https://www.unicode.org/L2/L2005/05073-tibetan-linebreak.html
- W3C Tibetan layout discussion: https://lists.w3.org/Archives/Public/public-i18n-archive/2024JanMar/0335.html
- Wikiversity, Tibetan punctuation: https://en.wikiversity.org/wiki/Tibetan_Language/Punctuation_and_terma_marks
- Standard references used from memory and not fetched (the reviewer should check against them): Goldstein, *The New Tibetan-English Dictionary of Modern Tibetan*; Tournadre & Dorje, *Manual of Standard Tibetan*.

---

## 8. Codable rules, ranked

Ranked by value ÷ risk for an after-the-model rule layer. AUTO = auto-fix; FLAG = explanation only.

| Rank | ID | What | Type | Action | Why this rank |
|---|---|---|---|---|---|
| 1 | HON-15 | Fix the seed list: remove ན→སྐུ་བསྙུང, ལྟད→གཟིགས, ལྟ→མཇལ, སྦྱོང→གནང; move ཕུལ/འབུལ pairs to a HUMILIFIC list; fix "Casual: ཁྱེད" in the prompt | data | data fix | These pairs are wrong *now* and feed the model prompt and the classifier. No risk. |
| 2 | PUNCT-01 | No tsheg before shad (except ང) | letters | AUTO | zero false positives |
| 3 | PUNCT-02 | ང + tsheg + shad | letters | AUTO | zero false positives |
| 4 | HON-10, HON-11, HON-12, HON-07, HON-14 | Guards: hearsay ཟེར, auxiliary ཡོང/སོང/བྱུང, quotes, V+གནང, courtesy whitelist | letters / list | guard | Stop the model and our own fixes from doing damage; cheap |
| 5 | HON-08 | Honorific noun + plain light verb → གནང | list | AUTO | an honorific noun already proves a respected agent |
| 6 | HON-05 | ངའི + honorific noun → plain | list | AUTO | exact adjacency, very low FP |
| 7 | HON-04 | [trigger]+genitive + plain noun → honorific noun | list | AUTO (VERIFIED nouns) | exact adjacency |
| 8 | PUNCT-10, PUNCT-09 (space before shad) | stray shad / space | letters | AUTO | low FP |
| 9 | ORDER-04 | negation inside a noun+verb compound | list | AUTO | low FP with a listed compound set |
| 10 | PUNCT-03 | no shad after final ཀ/ག | letters | AUTO in "traditional" style, else FLAG | rule is clear; practice varies |
| 11 | HON-01 | writer's own action with an honorific verb | list + subject | FLAG | most valuable honorific check but needs subject detection |
| 12 | HON-02 | ངས…[respected]ལ…གནང → ཕུལ | list | FLAG → AUTO later | narrow pattern, common learner error |
| 13 | ORDER-01 | material after the final auxiliary | list + tokenizer | FLAG | catches the team's example; safe only as a flag |
| 14 | ORDER-02 | negation goes on the auxiliary | letters + list | FLAG (AUTO for exact patterns later) | |
| 15 | HON-03 | respected agent + plain verb | list | FLAG | the model already does this; the rule explains it |
| 16 | PUNCT-04, PUNCT-11, PUNCT-12 | missing shad between sentences, Western marks, shad before a particle | list / letters | FLAG | |
| 17 | HON-06, HON-09, HON-13 | pronoun mix, light-verb noun, humilific misuse | list | FLAG | medium FP |
| 18 | ORDER-03, ORDER-07, ORDER-08, ORDER-09, PUNCT-06, PUNCT-07 | stem/negation pairs, question particles, ergative, double shad | list | FLAG / style | needs other tables or is style |
| — | ORDER-05, ORDER-06 | numeral / genitive order | — | do not code | high FP, rare in real errors |

**Do not code (needs meaning):** choosing between the plain and humilific rewrite (ང་ཕེབས → འགྲོ or བཅར?), deciding whether a
third-person referent deserves respect when no trigger word is present, the evidential choice (ཡོད vs ཡོད་རེད vs འདུག), and
reordering phrases.
