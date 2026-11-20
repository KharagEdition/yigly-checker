import type { ToneLanguagePack } from './tone.prompt.types';

/**
 * English tone definitions. The examples are not benchmark sentences (benchmark/README.md: keep
 * test text out of prompts; tests/unit/tone.prompt.test.ts checks it).
 */
export const ENGLISH_TONE_PACK: ToneLanguagePack = {
  rules: `ENGLISH: plain words a person would write; no AI clichés such as utilize, leverage, facilitate, delve, furthermore, "please be advised".`,
  tones: {
    formal: `formal: polite and professional, as a careful professional would write it; not legal or stiff.`,
    simple: `simple: common words and short sentences a 12-year-old could follow; every point stays.`,
    standard: `standard: clean, neutral, correct; fix slang and typos, keep the writer's words where fine.`,
    longer: `longer: one and a half to two times as long by spelling out what is there; no new facts.`,
    shorter: `shorter: at most two thirds as long; cut filler, keep every fact and request.`,
    academic: `academic: precise, measured, as in a report; no inflated words, no invented sources.`,
    funny: `funny: light, good-natured humour in the writer's voice; every fact still comes through.`,
  },
};
