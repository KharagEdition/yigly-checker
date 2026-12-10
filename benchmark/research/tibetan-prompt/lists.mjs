// The honorific and humble word lists, taken from the app's compiled Tibetan checklist
// (backend/src/utils/tibetan/honorifics.ts through grammar.prompt.ts), so every variant uses the same lists.
import { loadPrompts } from '../../scripts/lib/prompts.mjs';

const addendum = loadPrompts().prompts.grammar.tibetanAddendum;
const line = (start) => {
  const l = addendum.split('\n').find((x) => x.startsWith(start));
  if (!l) throw new Error(`list "${start}" not found in the app's Tibetan checklist`);
  return l;
};
export const HONORIFIC_LIST = line('Common plain → honorific words:');
export const HUMBLE_LIST = line('Plain → humble words');
