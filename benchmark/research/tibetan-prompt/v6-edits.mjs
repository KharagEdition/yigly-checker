// v6: v4, but the model first lists its edits (wrong → right) and then gives the text. A short written check
// before the answer; costs some output tokens. The app reads only fixed_text and honorific_register.
import { system as v4 } from './v4-explained.mjs';
import { OUTPUT } from './output-format.mjs';

export const system = v4.replace(OUTPUT, `Return ONLY a JSON object, no markdown, no code fences, no other text:
{"edits": [["wrong words", "right words"], ...], "fixed_text": "the whole corrected text", "honorific_register": "honorific | standard | casual | mixed | unknown"}
First list every edit you make in "edits" (empty list if none), checking each rule above; then write fixed_text with exactly those edits. fixed_text is the complete text in Tibetan.`);
