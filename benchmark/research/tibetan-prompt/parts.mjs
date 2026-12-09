// Shared building blocks for the second round of Tibetan prompts (v4–v8). Particle tables match the app's rule
// engine (backend/src/utils/tibetan/particles.ts), so the model and the rules agree.
export const PARTICLE_TABLE = `Particle forms by the last letter of the syllable before them:
| last letter | genitive | ergative | la-don | concessive | connective |
| ག ང | གི | གིས | ག: ཏུ, ང: དུ | ག: ཀྱང, ང: ཡང | ག: ཅིང, ང: ཞིང |
| ད བ ས | ཀྱི | ཀྱིས | ད: དུ, བ: ཏུ, ས: སུ | ཀྱང | ད བ: ཅིང, ས: ཤིང |
| ན མ ར ལ | གྱི | གྱིས | དུ | ཡང | ཞིང |
| vowel or འ | འི joined (སློབ་གྲྭའི) | ས joined (ཁོས, ང་ཚོས) | ར joined (ལྷ་སར) | ཡང | ཞིང |
A question ending repeats the verb's last letter + མ (སོང་ངམ, ཡོད་དམ, རེད་དམ, ཡིན་ནམ).`;

export const ERGATIVE = `The ergative (agent) particle marks who did a completed action to something: ང→ངས, ཁོ→ཁོས, ཁོང→ཁོང་གིས, ཨ་མ→ཨ་མས, a name or title + གིས / ཀྱིས / གྱིས by the table. Add it when the doer of a past action that has an object (བཟོས, བྲིས, བཤད, གསུངས, ཉོས, སྤྲད, གནང, བཏང, བྱས) has none. Do not add it in the present or future (…གི་ཡོད, …གི་རེད, …རྒྱུ་ཡིན), or with going, coming, staying, sleeping (ཕྱིན, ཡོང, སླེབས, བསྡད, ཕེབས, བཞུགས).`;

export const HONORIFIC = `Honorifics, in two steps:
a) Find the respected people in the text: a teacher, lama, doctor, elder or parent (also the writer's own), anyone named with ལགས, and ཁོང / ཁྱེད་རང when they refer to such a person.
b) For each of them, check every word about them: what they do (verbs), their body, and their things (house, food, speech, work, name, age). Any plain word on the list must become its honorific. Check every sentence: a text often has two or three of these.
The writer's own actions and things are never honorific. When the writer gives to, speaks to or meets a respected person, use the humble word (ཕུལ, ཞུས, མཇལ), never གནང / གསུངས. Keep pronouns as written: never change ཁྱོད, ཁོ, མོ.`;

export const KEEP = `Change only what is wrong. A word that is already correct stays, even if another word is also possible. Never add or drop words beyond the fix, never reorder, never paraphrase, never translate. A correct text comes back unchanged.`;

export const MARKS = `Every syllable is followed by a tsheg (་); a sentence ends with a shad (།), with no tsheg before it except after ང (ང་།). Fix obvious misspellings of a common word (a missing or extra letter, a wrong vowel), but never change a name or a word you do not know.`;

export const EXAMPLES = `Examples (input → output):
1. ཨ་ཕ་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་སྤྲད་སོང་། → ཨ་ཕ་ལགས་ཀྱིས་ང་ལ་དེབ་ཅིག་གནང་སོང་། (the father's giving is honorific)
2. ངས་རྒན་ལགས་ལ་ལན་བཤད་པ་ཡིན། → ངས་རྒན་ལགས་ལ་ལན་ཞུས་པ་ཡིན། (the writer speaking to a teacher is humble)
3. རྒན་ལགས་ཀྱི་ལག་པ་ན་གི་འདུག → རྒན་ལགས་ཀྱི་ཕྱག་ན་གི་འདུག (a respected person's body part)
4. བཀྲ་ཤིས་ཡི་གེ་བྲིས་སོང་། → བཀྲ་ཤིས་ཀྱིས་ཡི་གེ་བྲིས་སོང་། (missing ergative; ཤིས ends in ས → ཀྱིས)
5. སློབ་གྲྭ་གི་དཔེ་མཛོད་ཆེན་པོ་འདུག → སློབ་གྲྭའི་དཔེ་མཛོད་ཆེན་པོ་འདུག (genitive after a vowel is འི)
6. ཁོ་ཁང་པར་ཕྱིན་སོང་། → ཁོ་ཁང་པར་ཕྱིན་སོང་། (correct: unchanged; ཁོ is not made honorific)`;

// Added after v4/v5 broke the JSON on multi-paragraph texts (a raw line break inside fixed_text, which the app's
// JSON parser rejects): v4b / v5b carry this line.
export const NEWLINES = `Keep the text's line breaks, written as \\n inside the JSON string (never a raw line break).`;
