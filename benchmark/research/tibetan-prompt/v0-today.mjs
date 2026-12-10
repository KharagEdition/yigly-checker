// v0: today's app prompt, sent again as a variant. A second run of the same prompt shows how much scores move
// between runs (noise), so a variant's gain can be compared with it.
import { loadPrompts, fill } from '../../scripts/lib/prompts.mjs';

const p = loadPrompts().prompts.grammar;
export const system = fill(p.system, {}) + fill(p.tibetanAddendum, {});
