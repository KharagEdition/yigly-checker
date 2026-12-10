// v10: the compact v7 with its honorific item replaced by the two-step honorific check, plus the line-break rule.
import { system as v7 } from './v7-compact.mjs';
import { HONORIFIC, NEWLINES } from './parts.mjs';

const start = v7.indexOf('1. Honorifics:');
const end = v7.indexOf('\n2. Ergative:');
if (start < 0 || end < 0) throw new Error('v7 honorific item not found');
export const system = `${v7.slice(0, start)}1. ${HONORIFIC}${v7.slice(end)}\n${NEWLINES}`;
