// v3: v2 without the two word lists (the rules engine and its cards cover the listed honorific words).
import { OUTPUT } from './output-format.mjs';

export const system = `Correct the spelling, grammar, punctuation and honorifics of this Tibetan text. Change only what is wrong; never rewrite, paraphrase or translate.
${OUTPUT}

Check:
1. Honorifics: a respected person's (teacher, lama, elder, parent; ཁོང, ཁྱེད་རང) actions, body and belongings take honorific words (བཤད→གསུངས, འགྲོ→ཕེབས, ལག་པ→ཕྱག). The writer's own acts are never honorific; the writer giving or saying to a respected person is humble (ཕུལ / ཞུས). Keep pronouns as written (ཁྱོད, ཁོ, མོ stay).
2. Ergative: the doer of a completed action on an object takes it (ང→ངས, ཁོ→ཁོས, གིས/ཀྱིས/གྱིས by final letter). Not in present or future (…གི་ཡོད, …རྒྱུ་ཡིན), not with going, coming, staying.
3. Particles agree with the final letter before them. Tsheg between syllables; shad ends a sentence.`;
