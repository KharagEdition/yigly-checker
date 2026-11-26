/**
 * Tone prompt: the parts the service and the clients depend on. The wording itself is measured by
 * the benchmark (docs/engineering/TONE-QUALITY.md), not here.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { buildToneSystemPrompt, toneLanguagePack, TONE_HUMAN_TEMPLATE, TONE_LANGUAGE_PACKS } from '../../src/modules/tone/tone.prompt';
import { GENERIC_TONE_PACK } from '../../src/modules/tone/tone.prompt.generic';
import { SUPPORTED_TONES, toneAdjustSchema } from '../../src/modules/tone/tone.schema';
import { toneOutputSchema } from '../../src/utils/ai-output';

const LANGUAGES = ['en', 'bo', 'zh'];

async function format(language: string, tone: (typeof SUPPORTED_TONES)[number], variations = 3) {
  const template = ChatPromptTemplate.fromMessages([
    ['system', buildToneSystemPrompt(language, tone)],
    ['human', TONE_HUMAN_TEMPLATE],
  ]);
  const [system, human] = await template.formatMessages({
    text: 'hey can u send the file {not a variable}',
    tone,
    variations: String(variations),
    language: 'English',
  });
  return { template, system: String(system.content), human: String(human.content) };
}

describe('tone prompt', () => {
  it('needs exactly the four variables the service passes, for every language and tone (brace escaping intact)', async () => {
    for (const language of LANGUAGES) {
      for (const tone of SUPPORTED_TONES) {
        const { template, system, human } = await format(language, tone);
        expect([...template.inputVariables].sort()).toEqual(['language', 'text', 'tone', 'variations']);
        expect(system).not.toMatch(/\{\{|\}\}/);
        expect(human).toContain(`Tone: ${tone}`);
        // Braces in the user's text are text, never a template variable.
        expect(human).toContain('{not a variable}');
      }
    }
  });

  it('sends only the requested tone', () => {
    const pack = toneLanguagePack('en');
    for (const tone of SUPPORTED_TONES) {
      const system = buildToneSystemPrompt('en', tone);
      expect(system).toContain(pack.tones[tone]);
      for (const other of SUPPORTED_TONES.filter((t) => t !== tone)) expect(system).not.toContain(pack.tones[other]);
    }
  });

  it('has a definition of every API tone in every language pack', () => {
    for (const pack of [...Object.values(TONE_LANGUAGE_PACKS), GENERIC_TONE_PACK]) {
      for (const tone of SUPPORTED_TONES) expect(pack.tones[tone]).toMatch(new RegExp(`^${tone}: \\S`));
      expect(pack.rules.length).toBeGreaterThan(0);
      // A brace would turn into a LangChain variable and break formatting.
      for (const text of [pack.rules, ...Object.values(pack.tones)]) expect(text).not.toMatch(/[{}]/);
    }
  });

  it('has the friendly tone: accepted by the API and defined in every language', () => {
    expect(toneAdjustSchema.safeParse({ text: 'hi', tone: 'friendly' }).success).toBe(true);
    expect(SUPPORTED_TONES).toContain('friendly');
    for (const language of LANGUAGES) {
      const system = buildToneSystemPrompt(language, 'friendly');
      expect(system).toContain(toneLanguagePack(language).tones.friendly);
      // Only the requested tone is sent: no formal or funny definition rides along.
      expect(system).not.toContain(toneLanguagePack(language).tones.formal);
      expect(system).not.toContain(toneLanguagePack(language).tones.funny);
    }
  });

  it('picks the language pack by language code, and the generic pack for any other language', () => {
    expect(buildToneSystemPrompt('en', 'formal')).toContain('ENGLISH:');
    expect(buildToneSystemPrompt('bo', 'formal')).toContain('tsheg (་)');
    expect(buildToneSystemPrompt('bo', 'formal')).toContain('ཞེ་ས།');
    expect(toneLanguagePack('zh')).toBe(GENERIC_TONE_PACK);
    expect(buildToneSystemPrompt('zh', 'formal')).not.toContain('ENGLISH:');
    expect(buildToneSystemPrompt('zh', 'formal')).not.toContain('tsheg');
  });

  it('keeps words in another script as they are and never translates', () => {
    const system = buildToneSystemPrompt('en', 'simple');
    expect(system).toContain('Never translate');
    expect(system).toMatch(/another language or script .* stays exactly as written/);
    // The language rule comes before the tone and the other rules.
    expect(system.indexOf('LANGUAGE:')).toBeLessThan(system.indexOf('RULES'));
    expect(system.indexOf('LANGUAGE:')).toBeLessThan(system.indexOf('TONE'));
  });

  it('shows an output example that passes the service output check', async () => {
    const { system } = await format('en', 'formal', 3);
    expect(system).toContain('EXACTLY 3 plain-text strings');
    const example = system.slice(system.lastIndexOf('{"variations"'));
    expect(toneOutputSchema('hey can u send the file', 3).parse(JSON.parse(example)).variations).toHaveLength(3);
  });

  it('stays short: every system prompt is under 4,000 characters', () => {
    // The old single prompt was 1,616 characters for all tones; the long round-1 rewrite was 8,607
    // (about 2,200 input tokens per call). Sending one tone keeps each call near the old cost.
    for (const language of LANGUAGES) for (const tone of SUPPORTED_TONES) expect(buildToneSystemPrompt(language, tone).length).toBeLessThan(4000);
  });

  it('does not contain benchmark test sentences', () => {
    // A test input inside the prompt would let the model copy the answer (benchmark/README.md).
    const all = LANGUAGES.flatMap((l) => SUPPORTED_TONES.map((t) => buildToneSystemPrompt(l, t))).join('\n');
    const dir = join(__dirname, '..', '..', '..', 'benchmark', 'data', 'tone-quality');
    for (const file of ['en.jsonl', 'bo.jsonl']) {
      const cases = readFileSync(join(dir, file), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l) as { input: string });
      expect(cases.length).toBeGreaterThan(0);
      for (const c of cases) {
        for (const sentence of c.input.split(/(?<=[.!?།])\s+/).filter((s) => s.length >= 25)) expect(all).not.toContain(sentence);
      }
    }
  });
});
