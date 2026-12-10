// v8: today's app prompt unchanged, plus the six worked examples. Measures what examples alone add.
import { loadPrompts } from '../../scripts/lib/prompts.mjs';
import { EXAMPLES } from './parts.mjs';

const p = loadPrompts().prompts.grammar;
export const system = `${p.system}${p.tibetanAddendum}\n\n${EXAMPLES}`;
