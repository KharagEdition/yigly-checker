/**
 * Tone prompt: the parts the service and the clients depend on. The wording itself is measured by
 * the benchmark (docs/engineering/TONE-QUALITY.md), not here.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { TONE_SYSTEM_PROMPT, TONE_HUMAN_TEMPLATE } from '../../src/modules/tone/tone.prompt';
import { toneAdjustSchema } from '../../src/modules/tone/tone.schema';
import { toneOutputSchema } from '../../src/utils/ai-output';

const TONES = ['formal', 'simple', 'standard', 'longer', 'shorter', 'academic', 'funny'];

const template = ChatPromptTemplate.fromMessages([
  ['system', TONE_SYSTEM_PROMPT],
  ['human', TONE_HUMAN_TEMPLATE],
]);

async function format(variations = 3) {
  const [system, human] = await template.formatMessages({
    text: 'hey can u send the file',
    tone: 'formal',
    variations: String(variations),
    language: 'en',
  });
  return { system: String(system.content), human: String(human.content) };
}

describe('tone prompt', () => {
  it('needs exactly the four variables the service passes (brace escaping is intact)', async () => {
    expect([...template.inputVariables].sort()).toEqual(['language', 'text', 'tone', 'variations']);
    const { system, human } = await format();
    expect(system).not.toMatch(/\{\{|\}\}/);
    expect(human).toContain('Tone: formal');
    expect(human).toContain('hey can u send the file');
  });

  it('shows an output example that passes the service output check', async () => {
    const { system } = await format(3);
    expect(system).toContain('EXACTLY 3 strings');
    const example = system.slice(system.lastIndexOf('{"variations"'));
    const parsed = toneOutputSchema('hey can u send the file', 3).parse(JSON.parse(example));
    expect(parsed.variations).toHaveLength(3);
  });

  it('defines every tone the API accepts', () => {
    for (const tone of TONES) {
      expect(toneAdjustSchema.safeParse({ text: 'x', tone }).success).toBe(true);
      expect(TONE_SYSTEM_PROMPT).toMatch(new RegExp(`^${tone} — .+\\n {2}Example`, 'm'));
    }
  });

  it('puts the language lock before every other rule', () => {
    const lock = TONE_SYSTEM_PROMPT.indexOf('=== LANGUAGE LOCK');
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(TONE_SYSTEM_PROMPT.indexOf('=== RULES FOR EVERY TONE'));
    expect(TONE_SYSTEM_PROMPT.match(/^=== .+ ===$/gm)?.[0]).toContain('LANGUAGE LOCK');
    expect(TONE_SYSTEM_PROMPT).toContain('NEVER translate');
  });

  it('keeps the rules the old one-line definitions lacked', () => {
    for (const rule of ['KEEP EVERY FACT', 'KEEP THE WRITER', 'KEEP THE KIND OF TEXT', 'IN PROPORTION', 'SOUND LIKE A PERSON', '=== VARIATIONS ===', '=== TIBETAN WRITING RULES']) {
      expect(TONE_SYSTEM_PROMPT).toContain(rule);
    }
    expect(TONE_SYSTEM_PROMPT).toContain('tsheg (་)');
    expect(TONE_SYSTEM_PROMPT).toContain('ཞེ་ས།');
  });

  it('stays small enough to send on every request', () => {
    // 9,336 characters on 2026-11-20: about 2,500 input tokens per call with the human message,
    // measured (docs/engineering/TONE-QUALITY.md). Every tone call pays for it; measure before raising this.
    expect(TONE_SYSTEM_PROMPT.length).toBeLessThan(10000);
  });

  it('does not contain benchmark test sentences', () => {
    // A test input inside the prompt would let the model copy the answer (benchmark/README.md).
    const dir = join(__dirname, '..', '..', '..', 'benchmark', 'data', 'tone-quality');
    for (const file of ['en.jsonl', 'bo.jsonl']) {
      const cases = readFileSync(join(dir, file), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l) as { input: string });
      expect(cases.length).toBeGreaterThan(0);
      for (const c of cases) {
        for (const sentence of c.input.split(/(?<=[.!?།])\s+/).filter((s) => s.length >= 25)) {
          expect(TONE_SYSTEM_PROMPT).not.toContain(sentence);
        }
      }
    }
  });
});
