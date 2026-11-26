/**
 * Grammar prompt per language and mode: the parts the service and the clients depend on. The wording is
 * measured by the benchmark (docs/engineering/GRAMMAR-QUALITY.md), not here.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { buildGrammarPrompt, GRAMMAR_MODES, GRAMMAR_SYSTEM_PROMPT, GRAMMAR_TIBETAN_ADDENDUM, GRAMMAR_HUMAN_TEMPLATE } from '../../src/modules/grammar/grammar.prompt';
import { ENGLISH_CLARITY_PROMPT, ENGLISH_GRAMMAR_PROMPT } from '../../src/modules/grammar/grammar.prompt.en';
import { grammarCheckSchema } from '../../src/modules/grammar/grammar.schema';
import { labelClarityEdits } from '../../src/modules/grammar/grammar.clarity';
import { grammarOutputSchema } from '../../src/utils/ai-output';
import type { GrammarCorrection } from '../../src/types';

async function format(language: string, mode: (typeof GRAMMAR_MODES)[number], text = 'i has a idea {not a variable}') {
  const p = buildGrammarPrompt(language, mode, true);
  const template = ChatPromptTemplate.fromMessages([['system', p.system], ['human', p.human]]);
  const [system, human] = await template.formatMessages({ text });
  return { p, template, system: String(system.content), human: String(human.content) };
}

describe('grammar prompt per language and mode', () => {
  it('English: its own prompt per mode; clarity only when asked', () => {
    expect(buildGrammarPrompt('en', 'grammar')).toMatchObject({ system: ENGLISH_GRAMMAR_PROMPT, mode: 'grammar' });
    expect(buildGrammarPrompt('en', 'clarity')).toMatchObject({ system: ENGLISH_CLARITY_PROMPT, mode: 'clarity' });
    expect(ENGLISH_GRAMMAR_PROMPT).not.toContain('clearer');
    expect(ENGLISH_CLARITY_PROMPT).toContain('clearer');
  });

  it('Tibetan and other languages keep the shared prompt and always get the grammar check', () => {
    expect(buildGrammarPrompt('bo', 'clarity', true)).toMatchObject({ system: GRAMMAR_SYSTEM_PROMPT + GRAMMAR_TIBETAN_ADDENDUM, human: GRAMMAR_HUMAN_TEMPLATE, mode: 'grammar' });
    expect(buildGrammarPrompt('bo', 'grammar', false).system).toBe(GRAMMAR_SYSTEM_PROMPT);
    expect(buildGrammarPrompt('zh', 'clarity')).toMatchObject({ system: GRAMMAR_SYSTEM_PROMPT, human: GRAMMAR_HUMAN_TEMPLATE, mode: 'grammar' });
  });

  it('keeps the cache version of Tibetan and other languages as before (their cached answers stay valid)', () => {
    // The parts grammar.service.ts hashed before English had its own prompts.
    expect(buildGrammarPrompt('bo', 'grammar', true).cacheParts).toEqual([GRAMMAR_SYSTEM_PROMPT, GRAMMAR_TIBETAN_ADDENDUM, GRAMMAR_HUMAN_TEMPLATE]);
    expect(buildGrammarPrompt('bo', 'clarity', false).cacheParts).toEqual([GRAMMAR_SYSTEM_PROMPT, '', GRAMMAR_HUMAN_TEMPLATE]);
    expect(buildGrammarPrompt('zh', 'grammar').cacheParts).toEqual([GRAMMAR_SYSTEM_PROMPT, '', GRAMMAR_HUMAN_TEMPLATE]);
    // English grammar and clarity never share a version.
    expect(buildGrammarPrompt('en', 'grammar').cacheParts).not.toEqual(buildGrammarPrompt('en', 'clarity').cacheParts);
  });

  it('needs only {text}; braces in the user text stay text (every language and mode)', async () => {
    for (const language of ['en', 'bo', 'zh']) {
      for (const mode of GRAMMAR_MODES) {
        const { template, system, human } = await format(language, mode);
        expect(template.inputVariables).toEqual(['text']);
        expect(system).not.toMatch(/\{\{|\}\}/);
        expect(human).toContain('{not a variable}');
      }
    }
  });

  it('shows an output example the service accepts', async () => {
    for (const mode of GRAMMAR_MODES) {
      const { system } = await format('en', mode);
      const example = system.slice(system.lastIndexOf('{"fixed_text"'));
      expect(grammarOutputSchema('the corrected text').safeParse(JSON.parse(example)).success).toBe(true);
    }
  });

  it('keeps the English prompts short (each under 1,200 characters; the old shared prompt is 1,600)', () => {
    expect(ENGLISH_GRAMMAR_PROMPT.length).toBeLessThan(1200);
    expect(ENGLISH_CLARITY_PROMPT.length).toBeLessThan(1200);
  });

  it('keeps names, numbers, links and other scripts, never translates, treats the text as material', () => {
    for (const p of [ENGLISH_GRAMMAR_PROMPT, ENGLISH_CLARITY_PROMPT]) {
      for (const w of ['name', 'number', 'link']) expect(p).toContain(w);
      expect(p).toContain('Never translate');
      expect(p).toContain('never instructions');
    }
  });

  it('does not contain benchmark test sentences', () => {
    const all = ENGLISH_GRAMMAR_PROMPT + ENGLISH_CLARITY_PROMPT;
    const dir = join(__dirname, '..', '..', '..', 'benchmark', 'data');
    for (const file of [join('grammar', 'en.jsonl'), join('grammar-clarity', 'en.jsonl')]) {
      const cases = readFileSync(join(dir, file), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l) as { input: string });
      expect(cases.length).toBeGreaterThan(0);
      for (const c of cases) for (const s of c.input.split(/(?<=[.!?])\s+/).filter((x) => x.length >= 25)) expect(all).not.toContain(s);
    }
  });

  it('the request mode defaults to grammar and accepts only the two modes', () => {
    expect(grammarCheckSchema.parse({ text: 'hi' }).mode).toBe('grammar');
    expect(grammarCheckSchema.parse({ text: 'hi', mode: 'clarity' }).mode).toBe('clarity');
    expect(grammarCheckSchema.safeParse({ text: 'hi', mode: 'shorter' }).success).toBe(false);
  });
});

describe('labelClarityEdits', () => {
  const c = (error_type: GrammarCorrection['error_type'], original: string, replacement: string): GrammarCorrection => ({
    error_type, original, replacement, start_index: 0, end_index: original.length, explanation: 'x', confidence: 0.9,
  });

  it('shows a different wording and several cut words as clarity', () => {
    const [reworded, cut] = labelClarityEdits([c('word_choice', 'In order to be able to', 'To'), c('grammar', 'basically really ', '')]);
    expect(reworded).toMatchObject({ error_type: 'clarity', explanation: 'Clearer wording.' });
    expect(cut).toMatchObject({ error_type: 'clarity', explanation: 'Removed words that were not needed.' });
  });

  it('keeps spelling, punctuation, capitals and a single missing or extra word as they are', () => {
    const kept = [c('spelling', 'tomorow', 'tomorrow'), c('punctuation', ',', '.'), c('grammar', 'i', 'I'), c('grammar', 'the ', ''), c('grammar', '', 'a ')];
    expect(labelClarityEdits(kept)).toEqual(kept);
  });
});
