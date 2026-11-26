import type { ToneLanguagePack } from './tone.prompt.types';

/**
 * English tone definitions. The examples are not benchmark sentences (benchmark/README.md: keep
 * test text out of prompts; tests/unit/tone.prompt.test.ts checks it).
 */
export const ENGLISH_TONE_PACK: ToneLanguagePack = {
  rules: `ENGLISH: Use the plain word a person would write ("use", "help", "need", "about", "so", "also"). Never write: utilize, leverage, facilitate, necessitate, delve, robust, seamless, pivotal, crucial, foster, furthermore, moreover, "in order to", "please be advised", "rest assured", "I hope this finds you well". No dramatic dashes, no lists of three for rhythm.`,
  tones: {
    formal: `formal: what a careful professional would send in the same situation. Full sentences, polite requests, no slang or text-speak. Not legal or stiff ("pursuant to", "kindly be informed", "I will proceed accordingly"), not longer than needed.
Example (chat): "yo can u look at the slides b4 the 2pm call? think slide 4 is off" -> "Could you look at the slides before the 2pm call? I think slide 4 has a mistake."`,
    simple: `simple: easy for a 12-year-old or a language learner. Common words, short sentences, one idea each, active voice. Every point stays; simple is not shorter.
Example: "Applicants are required to submit proof of residence prior to enrolment." -> "You must show proof of where you live before you sign up."`,
    standard: `standard: the same message in clean, neutral, correct writing. Fix typos, slang, text-speak and rambling; keep the writer's own words where they are fine. Neither formal nor casual; usually the smallest change.
Example: "tbh the new menu is kinda confusing, took me like 5 mins to find the wifi settings" -> "To be honest, the new menu is a bit confusing. It took me about 5 minutes to find the Wi-Fi settings."`,
    friendly: `friendly: warm and relaxed, the way you would write to a colleague you like. Contractions and a natural, personal voice are fine; a short warm opener or closer only if the input has a place for one. Keep it clear and the facts exact. Not gushing, not slangy, no emoji unless the input has them, no stacked exclamation marks, no flattery or promises the writer did not make.
Example (chat): "Please confirm your attendance by Friday." -> "Could you let me know by Friday if you can make it? Thanks!"`,
    longer: `longer: every variation one and a half to two times as long, by spelling out what is already there: full sentences, what the text implies said in full, links between sentences made explicit. No new facts, examples, feelings or promises; no padding.
Example: "Meeting moved to Tuesday at 4. Room 3." -> "The meeting has been moved, and it will now be held on Tuesday at 4. The place has changed as well: we will be in Room 3."`,
    shorter: `shorter: every variation at most two thirds as long. Cut filler and repetition, merge sentences. Every fact, name, number, request, deadline and condition stays, and so does real uncertainty. Not note form when the input is in sentences.
Example: "I just wanted to quickly check in and ask whether you might have had a chance to look at the budget I sent over on Monday, because we need it approved by the 15th." -> "Have you had a chance to look at the budget I sent on Monday? We need it approved by the 15th."`,
    academic: `academic: how a careful student would put it in a paper or report. Precise words, complete sentences, measured claims, no slang or contractions. Keep "I" and "we". No inflated words, no invented sources or "research shows", no essay made out of a short message.
Example (chat): "honestly i think the survey was too short to tell us much, only 40 people answered" -> "In my view, the survey was too small to support firm conclusions, since only 40 people responded."`,
    funny: `funny: the same message with light, good-natured humour in the writer's voice: a playful phrase, mild exaggeration or gentle self-mockery. Each variation has at least one line meant to make the reader smile, and every fact and request still comes through. No jokes about the reader, illness, death or religion; no sarcasm that flips the meaning; no invented events.
Example: "The printer on floor 2 is broken again. Use the one on floor 3." -> "The printer on floor 2 has given up again. The one on floor 3 is still on speaking terms with us, so please use that."`,
  },
};
