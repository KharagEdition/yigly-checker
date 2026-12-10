// v5b: v5 plus one line on writing line breaks as \n (v5 broke the JSON on 2% of texts, all multi-paragraph).
import { system as v5 } from './v5-examples.mjs';
import { NEWLINES } from './parts.mjs';

export const system = `${v5}\n${NEWLINES}`;
