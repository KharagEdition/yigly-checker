import type { ToneLanguagePack } from './tone.prompt.types';

/**
 * Tibetan tone definitions. No Tibetan examples yet: they wait for a native reviewer (the
 * benchmark's Tibetan cases are unreviewed too). The definitions are in English on purpose; the
 * output must still be Tibetan only, which the core prompt's language rule enforces.
 */
export const TIBETAN_TONE_PACK: ToneLanguagePack = {
  rules: `TIBETAN: Every syllable ends with tsheg (་). Sentences end with shad (།), paragraphs with ། །. Tibetan numerals (༡༢༣) stay Tibetan numerals. Match the honorific register (ཞེ་ས།) to the tone: honorific words for the reader and for people spoken about, humble words for the writer, plain words for the writer's own family and things.`,
  tones: {
    formal: `formal: polite and respectful, with fitting honorifics (ཞེ་ས།) and humble forms for the writer. Polite, not ornate; not much longer than the input.`,
    simple: `simple: plain everyday Tibetan in short sentences that a child could follow. Every point stays.`,
    standard: `standard: neutral, clear, correct written Tibetan. Fix spelling and grammar; keep the writer's words where they are fine. Usually the smallest change.`,
    friendly: `friendly: warm, relaxed and personal, like writing to a friend or a colleague you like: gentle everyday words, softer endings, polite but not stiff. Every fact and request stays. No flattery and no new promises.`,
    longer: `longer: one and a half to two times as long, by spelling out what is already there. No new facts, scenes, feelings or promises.`,
    shorter: `shorter: at most two thirds as long. Cut filler and repetition; every fact, name, number and request stays.`,
    academic: `academic: precise, impersonal literary register (ཡིག་སྐད།) as in an essay or report, classical (chos skad) wording where the subject suits it. Measured claims; no invented sources.`,
    funny: `funny: light, good-natured humour that suits Tibetan culture, in the writer's voice. Every fact and request still comes through. No jokes about religion, illness or death.`,
  },
};
