// v5: v4 plus six short worked examples (written for this prompt, not taken from the benchmark cases).
import { system as v4 } from './v4-explained.mjs';
import { EXAMPLES } from './parts.mjs';
import { OUTPUT } from './output-format.mjs';

export const system = v4.replace(OUTPUT, `${EXAMPLES}\n\n${OUTPUT}`);
