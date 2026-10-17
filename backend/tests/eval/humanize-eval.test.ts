/**
 * Humanize eval — runs AI-sounding samples through the REAL model and checks
 * what can be checked automatically. Naturalness itself needs a human reader,
 * so every rewrite is printed side by side for review.
 *
 * Calls the live AI provider (costs tokens), so it is opt-in and not part of CI:
 *   npm run eval:humanize
 * Needs backend/.env with the AI key and Firebase credentials. Skipped when no
 * real AI key is set.
 */

import dotenv from 'dotenv';
import path from 'path';

// Uses the real .env: the AI budget check reads Firestore, so it needs real
// Firebase credentials as well as the AI key. No user quota is charged.
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

import { humanizeService } from '../../src/modules/humanize/humanize.service';
import { detectLanguage } from '../../src/utils/language.detector';
import type { HumanizeVoice } from '../../src/modules/humanize/humanize.schema';

const HAS_REAL_KEY = !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'test-gemini-key';

/** Stock words the prompt tells the model to remove (English cases only). */
const STOCK_WORDS = [
  'delve', 'tapestry', 'realm', 'landscape', 'crucial', 'pivotal', 'robust', 'seamless',
  'leverage', 'foster', 'underscore', 'navigate', 'intricate', 'multifaceted', 'vibrant',
  'embark', 'elevate', 'unlock', 'harness', 'showcase', 'testament', 'moreover', 'furthermore',
];

interface Case {
  id: string;
  voice: HumanizeVoice;
  text: string;
  voiceSample?: string;
}

const CASES: Case[] = [
  {
    id: 'en-blog',
    voice: 'natural',
    text:
      "In today's fast-paced world, learning a language plays a pivotal role in personal growth. Moreover, it allows us to delve into a rich tapestry of cultures. It's not just about words — it's about connection. Ultimately, embarking on this journey can unlock new opportunities.",
  },
  {
    id: 'en-email',
    voice: 'natural',
    text:
      'I hope this email finds you well. I wanted to reach out regarding the upcoming meeting on March 14. Furthermore, it is important to note that the budget has increased by 12%. Please let me know if you have any questions. I hope this helps!',
  },
  {
    id: 'en-essay',
    voice: 'scholar',
    text:
      'The Tibetan script, developed in the 7th century, stands as a testament to the intricate and multifaceted history of the region. Experts say it fostered a vibrant literary culture. Furthermore, it continues to underscore the crucial importance of preserving linguistic heritage.',
  },
  {
    id: 'en-story',
    voice: 'storyteller',
    text:
      'The village was located in a valley. It was known for its robust community spirit, seamless cooperation, and vibrant festivals. Every year, the villagers would gather to celebrate the harvest, showcasing their unique traditions.',
  },
  {
    id: 'en-concise',
    voice: 'concise',
    text:
      'In order to ensure that we are able to effectively leverage our resources, it is crucial that we take the time to carefully consider all of the various options that are available to us at this point in time.',
  },
  {
    id: 'en-custom',
    voice: 'custom',
    voiceSample:
      "Quick update. Shipped the fix last night. Two things broke, both small. I'll patch them today. Nothing to worry about, honestly.",
    text:
      'I am pleased to inform you that the update has been successfully deployed. Moreover, two minor issues have been identified, which will be seamlessly resolved in a timely manner.',
  },
  // Tibetan samples: placeholders until native speakers provide real AI-written Tibetan.
  {
    id: 'bo-intro',
    voice: 'natural',
    text: 'འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན། མཉེན་ཆས་འདིས་ཁྱེད་རང་གི་ཡི་གེ་ལེགས་སུ་གཏོང་ཐུབ།',
  },
  {
    id: 'bo-formal',
    voice: 'scholar',
    text: 'བོད་ཀྱི་ཡི་གེ་ནི་དུས་རབས་བདུན་པར་བཟོས་པ་ཡིན། དེས་བོད་ཀྱི་རིག་གཞུང་ལ་ཕན་ཐོགས་ཆེན་པོ་བྱུང་ཡོད།',
  },
];

const numbersIn = (s: string) => s.match(/\d+(?:[.,]\d+)?%?/g) ?? [];
const stockWordsIn = (s: string) =>
  STOCK_WORDS.filter((w) => new RegExp(`\\b${w}`, 'i').test(s));

(HAS_REAL_KEY ? describe : describe.skip)('humanize eval (live model)', () => {
  jest.setTimeout(120_000);

  const results: { c: Case; out: string }[] = [];

  beforeAll(async () => {
    for (const c of CASES) {
      const r = await humanizeService.humanize({
        text: c.text,
        voice: c.voice,
        voiceSample: c.voiceSample,
        language: 'auto',
      });
      results.push({ c, out: r.humanized });
    }

    const lines = ['', '══ Humanize eval: review each rewrite by eye ══'];
    for (const { c, out } of results) {
      lines.push('', `── ${c.id} (${c.voice}) ──`, `IN : ${c.text}`, `OUT: ${out}`);
      lines.push(`     length ${(out.length / c.text.length).toFixed(2)}x · stock words left: ${stockWordsIn(out).join(', ') || 'none'}`);
    }
    // eslint-disable-next-line no-console
    console.log(lines.join('\n'));
  });

  it('keeps the language of every input', () => {
    for (const { c, out } of results) {
      expect({ id: c.id, lang: detectLanguage(out) }).toEqual({ id: c.id, lang: detectLanguage(c.text) });
    }
  });

  it('keeps every number from the input', () => {
    for (const { c, out } of results) {
      for (const n of numbersIn(c.text)) {
        expect({ id: c.id, number: n, kept: out.includes(n) }).toEqual({ id: c.id, number: n, kept: true });
      }
    }
  });

  it('removes the stock AI vocabulary from English text', () => {
    for (const { c, out } of results.filter((r) => detectLanguage(r.c.text) === 'en')) {
      expect({ id: c.id, left: stockWordsIn(out) }).toEqual({ id: c.id, left: [] });
    }
  });

  it('keeps a sensible length (concise may shrink more)', () => {
    for (const { c, out } of results) {
      const ratio = out.length / c.text.length;
      // Concise is meant to shrink; a terse custom sample can too.
      const min = c.voice === 'concise' ? 0.3 : 0.5;
      expect({ id: c.id, ok: ratio >= min && ratio <= 1.4 }).toEqual({ id: c.id, ok: true });
    }
  });

  it('ends Tibetan sentences with a shad', () => {
    for (const { c, out } of results.filter((r) => detectLanguage(r.c.text) === 'bo')) {
      expect({ id: c.id, endsWithShad: /།\s*$/.test(out) }).toEqual({ id: c.id, endsWithShad: true });
    }
  });
});

if (!HAS_REAL_KEY) {
  it('humanize eval skipped: set GEMINI_API_KEY to run against the live model', () => {
    expect(HAS_REAL_KEY).toBe(false);
  });
}
