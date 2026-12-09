/**
 * Tibetan word segmenter. No dependencies; nothing here imports from outside this folder.
 *
 *   import { segment } from './segmenter';
 *   segment('བོད་ཀྱི་སྐད་ཡིག');
 *   // → བོད་ (word) · ཀྱི་ (particle) · སྐད་ཡིག (word)
 *
 * See README.md in this folder for the design, the numbers and the limits.
 */
import { DICTIONARY_DATA } from './data';
import { loadModel, withWords, wordCost, wordKey } from './dictionary';
import { segmentWith } from './segmenter';
import type { Model, SegmentOptions, Token } from './types';

export type { Affix, ExtraWords, Model, SegmentOptions, Token, TokenKind } from './types';
export { loadModel, withWords, wordCost, wordKey } from './dictionary';
export { segmentWith } from './segmenter';

let defaultModel: Model | undefined;

/** The built-in dictionary, read on first use (about 30 ms) and then kept. */
export function getDefaultModel(): Model {
  if (!defaultModel) defaultModel = loadModel(DICTIONARY_DATA);
  return defaultModel;
}

/**
 * Cut `text` into tokens. Lossless for any input: the tokens' texts joined give `text` back,
 * and `text.slice(token.start, token.end) === token.text`. Never throws.
 */
export function segment(text: string, options?: SegmentOptions): Token[] {
  return segmentWith(getDefaultModel(), typeof text === 'string' ? text : String(text ?? ''), options);
}

export interface Segmenter {
  segment(text: string, options?: SegmentOptions): Token[];
  /** True when the word (as written, with or without final tsheg) is in this segmenter's dictionary. */
  isKnownWord(word: string): boolean;
}

/** A segmenter with extra words on top of the built-in dictionary (personal dictionary, names, new terms). */
export function createSegmenter(config?: { words?: Iterable<string | readonly [string, number]>; model?: Model }): Segmenter {
  const base = config?.model ?? getDefaultModel();
  const model = config?.words ? withWords(base, config.words) : base;
  return {
    segment: (text, options) => segmentWith(model, typeof text === 'string' ? text : String(text ?? ''), options),
    isKnownWord: (word) => wordCost(model, wordKey(word)) !== undefined,
  };
}

/** True when the word is in the built-in dictionary. */
export function isKnownWord(word: string): boolean {
  return getDefaultModel().cost.has(wordKey(word));
}
