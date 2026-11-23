import type { ToneLanguagePack } from './tone.prompt.types';

/**
 * Tone definitions for a language without its own file (Chinese, Hindi, French, ... today).
 * No examples: an English example would pull the output toward English. To give a language its
 * own rules and examples, add tone.prompt.<code>.ts and register it in tone.prompt.ts.
 */
export const GENERIC_TONE_PACK: ToneLanguagePack = {
  rules: `Write natural, idiomatic text in the target language, with its own punctuation and number style. Use the plain words a native speaker would use.`,
  tones: {
    formal: `formal: what a careful professional would send in the same situation, with the politeness forms this language uses. Not legal or stiff, not longer than needed.`,
    simple: `simple: common words and short sentences a child or learner could follow. Every point stays.`,
    standard: `standard: the same message in clean, neutral, correct writing. Usually the smallest change.`,
    friendly: `friendly: warm and relaxed, like writing to a colleague you like; clear, with every fact kept. No flattery, no new promises.`,
    longer: `longer: one and a half to two times as long, by spelling out what is already there. No new facts, feelings or promises.`,
    shorter: `shorter: at most two thirds as long. Cut filler; every fact, name, number and request stays.`,
    academic: `academic: precise, measured wording as in a paper or report. No inflated words, no invented sources.`,
    funny: `funny: light, good-natured humour in the writer's voice. Every fact and request still comes through.`,
  },
};
