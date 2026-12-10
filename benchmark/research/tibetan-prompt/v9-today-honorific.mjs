// v9: today's app prompt with only its honorific item replaced by the two-step honorific check from v4b
// (round 2: that step alone gained +2.4 on honorific cases), plus the line-break rule. Everything else unchanged.
import { loadPrompts, fill } from '../../scripts/lib/prompts.mjs';
import { HONORIFIC, NEWLINES } from './parts.mjs';

const p = loadPrompts().prompts.grammar;
const addendum = fill(p.tibetanAddendum, {});
const lines = addendum.split('\n');
const i = lines.findIndex((l) => l.startsWith('1. Honorifics:'));
if (i < 0) throw new Error("today's honorific item not found");
lines[i] = `1. ${HONORIFIC}`;
export const system = `${fill(p.system, {})}${lines.join('\n')}\n${NEWLINES}`;
