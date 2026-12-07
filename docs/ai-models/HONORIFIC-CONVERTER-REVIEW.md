# Honorific (ཞེ་ས།) converter — native review before it is switched on

**Status:** built, **switched off** (`AI_HONORIFIC_ENABLED` unset = off). The apps hide the
Honorific tile while `GET /v1/assist/capabilities` says `honorific: false`.
**Decision (Tashi, 2026-12-07):** Tibetan prompts wait for a native reviewer before they go live.

## What the reviewer checks

1. **The prompt** — `backend/src/modules/assist/honorific.prompt.ts`. The instructions are in English;
   the word lists come from `backend/src/utils/tibetan/honorifics.ts` (the grammar engine's seed table,
   already reviewed for the grammar check). Questions:
   - Is the rule "honour the addressee, teachers, lamas, elders; never the writer's own self" right
     for everyday messages? Should parents always be honoured?
   - Should the converter honour third persons the writer speaks of plainly, or leave them?
   - Are any of the KNOWN PAIRS wrong *for conversion* (fine to recognise, wrong to produce)?
2. **The fixed test set** — `benchmark/data/honorific/bo.jsonl` (22 cases, all `review_status:
   "unreviewed"`). For each case, please mark: input correct? `expect_words` right? `keep_words`
   right? Add the full reference output you would write. Cases written by an AI from the seed table;
   expect some to be unnatural.

| id | direction | input | must contain | must keep | note |
|---|---|---|---|---|---|
| hon-bo-001 | to_honorific | ཁྱེད་རང་གི་མིང་ལ་ག་རེ་ཟེར། | མཚན | — | addressee's name |
| hon-bo-002 | to_honorific | རྒན་ལགས་སང་ཉིན་ཡོང་གི་རེད་དམ། | ཕེབས | — | teacher comes |
| hon-bo-003 | to_honorific | ཨ་མ་ལགས་ཁང་པའི་ནང་ལ་སྡོད་ཀྱི་འདུག | བཞུགས | — | elder stays/sits; ཁང་པ of own family may stay plain |
| hon-bo-004 | to_honorific | བླ་མས་ཆོས་བཤད་བྱུང་། | གསུངས | — | lama teaches/speaks |
| hon-bo-005 | to_honorific | ཁྱེད་རང་ད་ལྟ་ཉལ་ཡོད་དམ། | གཟིམས | — | addressee sleeps |
| hon-bo-006 | to_honorific | ཁྱེད་རང་གིས་ཇ་འཐུང་རོགས། | མཆོད | — | please drink tea |
| hon-bo-007 | to_honorific | ཁྱེད་རང་གི་ལག་པ་ན་གི་འདུག་གམ། | ཕྱག | — | addressee's hand |
| hon-bo-008 | to_honorific | ཁྱེད་རང་གིས་དེབ་འདི་བལྟས་སོང་ངམ། | གཟིགས | — | addressee read/looked |
| hon-bo-009 | to_honorific | རྒན་ལགས་ཀྱིས་ལན་འདི་ཤེས་ཀྱི་རེད། | མཁྱེན | — | teacher knows |
| hon-bo-010 | to_honorific | ཁྱེད་རང་གི་མགོ་ན་གི་འདུག་གམ། | དབུ | — | addressee's head |
| hon-bo-011 | to_honorific | ཁྱེད་རང་ག་དུས་སླེབས་པ་ཡིན། | ཕེབས | — | addressee arrived |
| hon-bo-012 | to_honorific | ཁྱེད་རང་གིས་ལས་ཀ་ཡག་པོ་བྱས་སོང་། | ཕྱག་ལས, གནང | — | addressee's work, did |
| hon-bo-013 | to_honorific | ང་སང་ཉིན་ཁྱེད་རང་གི་ཁང་པར་ཡོང་གི་ཡིན། | གཟིམ་ཤག | ཡོང | writer's own coming stays plain/humble; addressee's house honorific |
| hon-bo-014 | to_honorific | ངའི་མིང་ལ་བསྟན་འཛིན་ཟེར། | — | མིང, ཟེར | writer's own name stays plain — must NOT become མཚན |
| hon-bo-015 | to_honorific | ང་ཚོས་ཁ་ལག་ཟས་ཚར། | — | ཁ་ལག | writer's own eating stays plain |
| hon-bo-016 | to_honorific | ཕ་ལགས་ཀྱིས་ཁ་ལག་ཟས་སོང་། | བཞེས | — | father eats (elder) |
| hon-bo-017 | to_honorific | ཁྱེད་རང་གི་མིག་ན་གི་འདུག་གམ། | སྤྱན | — | addressee's eye |
| hon-bo-018 | to_honorific | ཁྱེད་རང་གང་དུ་སྐྱེས་པ་ཡིན། | འཁྲུངས | — | addressee was born |
| hon-bo-019 | to_plain | ཁྱེད་རང་གི་མཚན་ལ་ག་རེ་ཞུ་གི་ཡོད། | མིང | — | back to plain: name |
| hon-bo-020 | to_plain | རྒན་ལགས་སང་ཉིན་ཕེབས་ཀྱི་རེད། | ཡོང | — | back to plain: comes (ཡོང or འགྲོ acceptable — reviewer to confirm) |
| hon-bo-021 | to_plain | བླ་མས་ཆོས་གསུངས་བྱུང་། | བཤད | — | back to plain: spoke |
| hon-bo-022 | to_plain | ཁྱེད་རང་ཇ་མཆོད་རོགས་གནང་། | འཐུང | — | back to plain: drink |

3. **A live run** (after the set is reviewed): set a real key locally and run
   `npx jest tests/eval/honorific-eval.test.ts --runInBand` in `backend/` (by hand, billed, never in
   CI). It prints, per case, the model's output and whether every `expect_words` appears and no
   `keep_words` was changed. Target before switching on: all reviewed cases pass, and the reviewer
   reads every output.

## Switching it on

1. Reviewer approves the prompt and the set (set `review_status: "reviewed"` per case, fix the prompt).
2. Live eval passes.
3. Heroku config: `AI_HONORIFIC_ENABLED=true` (Tashi). No app release needed: the tile appears when
   `capabilities.honorific` turns true. Turning it off again is the same switch.
