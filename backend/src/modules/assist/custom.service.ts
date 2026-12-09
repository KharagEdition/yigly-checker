import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { maxRewriteLength, variationsOutputSchema } from '../../utils/ai-output';
import { languageName } from '../../utils/language-names';
import { fenceSafe } from '../../utils/prompt-fence';
import { AppError } from '../../middleware/error.middleware';
import { requestLanguage, tibetanActionsEnabled, tibetanNotAvailable } from '../../middleware/action-language.middleware';
import { aiPreferencesRepository } from '../../repositories/ai-preferences.repository';
import { presetById, type PresetId } from '../../domain/ai-preferences';
import logger from '../../utils/logger';
import { assistService } from './assist.service';
import {
  buildInstructionBlock,
  buildNotesBlock,
  buildPresetSystemPrompt,
  CUSTOM_ASSISTANT_SYSTEM_PROMPT,
  CUSTOM_HUMAN_TEMPLATE,
  CUSTOM_TONE_SYSTEM_PROMPT,
} from './custom.prompt';
import type { AssistantRunDto, CustomToneRunDto } from './ai-preferences.schema';
import type { AiMeta } from '../../types';

/** The longest answer an assistant may give (about 300 words, Tibetan included). */
const MAX_ASSISTANT_ANSWER = 2500;

const parser = new JsonOutputParser();

interface InstructedCall {
  service: string;
  system: string;
  text: string;
  language: string;
  instructionLabel: string;
  instruction?: string;
  notes?: string;
  variations: number;
  maxLength: number;
  requestId: string;
  arrivedAt: number;
}

/** One model call with the user's saved instruction as data below our rules. Never cached (one user's own data). */
async function runInstructed(c: InstructedCall): Promise<{ results: string[]; meta: AiMeta }> {
  const outputSchema = variationsOutputSchema(c.maxLength, c.variations);
  const result = await aiRequestLimiter.execute(async () => {
    const startTime = Date.now();
    const messages = await ChatPromptTemplate.fromMessages([
      ['system', c.system],
      ['human', CUSTOM_HUMAN_TEMPLATE],
    ]).formatMessages({
      language: languageName(c.language),
      variations: String(c.variations),
      instruction_block: buildInstructionBlock(c.instructionLabel, c.instruction ? fenceSafe(c.instruction) : undefined),
      notes_block: buildNotesBlock(c.notes ? fenceSafe(c.notes) : undefined),
      text: fenceSafe(c.text),
    });
    const answered: { value?: AiCallResult } = {};
    const raw = await executeAiCall({
      startedAt: c.arrivedAt,
      service: c.service,
      messages,
      textLength: c.text.length + (c.instruction?.length ?? 0) + (c.notes?.length ?? 0),
      toneVariations: c.variations,
      task: 'tone',
      requestId: c.requestId,
      language: languageForRouting(c.text, c.language),
      validate: async (r) => {
        await parseAiJson(parser, cleanAiJsonResponse(r), c.service, c.requestId, outputSchema);
      },
      onResult: (r) => { answered.value = r; },
    });
    const parsed = await parseAiJson(parser, cleanAiJsonResponse(raw), c.service, c.requestId, outputSchema);
    // Never log the instruction or the text: user data.
    logger.info('Custom AI action completed', { request_id: c.requestId, service: c.service, language: c.language, elapsed_ms: Date.now() - startTime });
    return { parsed, processingTimeMs: Date.now() - startTime, model: answered.value?.model, provider: answered.value?.provider };
  });
  const routed = getAiModelInfo('tone', c.language);
  return {
    results: result.parsed.variations.map((v) => v.trim()),
    meta: { model: result.model ?? routed.model, provider: result.provider ?? routed.provider, processingTimeMs: result.processingTimeMs },
  };
}

function checkText(raw: string, requestId: string): string {
  const text = sanitizeForAi(raw, 5000);
  if (detectGibberish(text)) {
    logger.info('Unintelligible input detected for a custom action', { request_id: requestId, text_length: text.length });
    throw new AppError('UNINTELLIGIBLE_INPUT', 'Could not understand the input. Please check your text and try again.', 400);
  }
  return text;
}

export const customService = {
  /** POST /v1/tone/custom: Rewrite in one of the user's saved tones. */
  async runTone(uid: string, dto: CustomToneRunDto, requestId = 'unknown') {
    const arrivedAt = Date.now();
    const prefs = await aiPreferencesRepository.get(uid);
    const tone = prefs.tones.find((t) => t.id === dto.toneId);
    if (!tone) throw new AppError('NOT_FOUND', 'That tone is not in your list. It may have been deleted on another device.', 404);
    const text = checkText(dto.text, requestId);
    const language = requestLanguage(text, 'auto');
    if (language === 'bo' && !tibetanActionsEnabled()) throw tibetanNotAvailable('My tones');
    const { results, meta } = await runInstructed({
      service: 'tone-custom',
      system: CUSTOM_TONE_SYSTEM_PROMPT,
      text,
      language,
      instructionLabel: 'tone',
      instruction: tone.instruction,
      notes: prefs.grammarNotes || undefined,
      variations: dto.variations,
      maxLength: maxRewriteLength(text.length),
      requestId,
      arrivedAt,
    });
    return { original: text, tone: tone.name, toneId: tone.id, language, variations: results, meta };
  },

  /** POST /v1/assist/run: one of the user's assistants, or one of our presets. */
  async runAssistant(uid: string, dto: AssistantRunDto, requestId = 'unknown') {
    const arrivedAt = Date.now();
    const prefs = await aiPreferencesRepository.get(uid);
    let presetId: PresetId | undefined = dto.presetId;
    let instruction: string | undefined;
    if (dto.assistantId) {
      const assistant = prefs.assistants.find((a) => a.id === dto.assistantId);
      if (!assistant) throw new AppError('NOT_FOUND', 'That assistant is not in your list. It may have been deleted on another device.', 404);
      presetId = assistant.presetId;
      instruction = assistant.presetId ? undefined : assistant.instruction;
    }
    const preset = presetId ? presetById(presetId) : undefined;
    const text = checkText(dto.text, requestId);
    const language = requestLanguage(text, dto.language);
    const outputLanguage = preset?.outputLanguage ?? language;
    const label = preset?.name ?? 'My assistants';
    if ((language === 'bo' || outputLanguage === 'bo') && !tibetanActionsEnabled()) throw tibetanNotAvailable(label);
    const ids = dto.assistantId ? { assistantId: dto.assistantId } : { presetId };

    // Summary and Explain presets are the More tab's actions.
    if (preset && preset.instruction === null) {
      const action = preset.id as 'summary' | 'explain';
      const r = await assistService.run(action, { text, language: dto.language, variations: 1, fresh: false, explainIn: 'auto', direction: 'to_honorific' }, requestId);
      return { action: 'custom' as const, ...ids, language: r.language, results: r.results, meta: r.meta };
    }

    const { results, meta } = await runInstructed({
      service: preset ? `assistant-${preset.id}` : 'assistant-custom',
      system: preset ? buildPresetSystemPrompt(preset.instruction!) : CUSTOM_ASSISTANT_SYSTEM_PROMPT,
      text,
      language: outputLanguage,
      instructionLabel: 'assistant',
      instruction,
      notes: prefs.grammarNotes || undefined,
      variations: 1,
      maxLength: MAX_ASSISTANT_ANSWER,
      requestId,
      arrivedAt,
    });
    return { action: 'custom' as const, ...ids, language: outputLanguage, results, meta };
  },
};
