// v4b: v4 plus one line on writing line breaks as \n (v4 broke the JSON on 3% of texts, all multi-paragraph).
import { system as v4 } from './v4-explained.mjs';
import { NEWLINES } from './parts.mjs';

export const system = `${v4}\n${NEWLINES}`;
