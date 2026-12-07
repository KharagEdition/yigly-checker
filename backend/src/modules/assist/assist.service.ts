import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { maxRewriteLength, variationsOutputSchema } from '../../utils/ai-output';
import { canonicalLanguage, languageName } from '../../utils/language-names';
import { fenceSafe } from '../../utils/prompt-fence';
import { AppError } from '../../middleware/error.middleware';
import { requestLanguage, tibetanActionsEnabled, tibetanNotAvailable } from '../../middleware/action-language.middleware';
import logger from '../../utils/logger';
import { ASSIST_HUMAN_TEMPLATE, buildAssistSystemPrompt } from './assist.prompt';
import { buildHonorificSystemPrompt, HONORIFIC_HUMAN_TEMPLATE, type HonorificDirection } from './honorific.prompt';
import { env } from '../../config/env';
import { MULTI_RESULT_ACTIONS, type AssistAction, type AssistDto } from './assist.schema';
import type { AiMeta } from '../../types';

export interface AssistResult {
  action: AssistAction;
  /** The text's language. */
  language: string;
  /** One answer, or up to `variations` for Continue. */
  results: string[];
  meta: AiMeta;
}

/** Plain names for messages ("Summary in Tibetan is coming soon."). */
export const ASSIST_LABELS: Record<AssistAction, string> = {
  summary: 'Summary',
  continue: 'Continue writing',
  explain: 'Explain',
  honorific: 'The honorific converter',
};

/** The longest acceptable answer for an input of `inputLength` characters. */
export function maxAnswerLength(action: AssistAction, inputLength: number): number {
  switch (action) {
    case 'summary':
      return maxRewriteLength(inputLength);
    case 'continue':
      return 600;
    case 'explain':
      return 2000;
    case 'honorific':
      return maxRewriteLength(inputLength);
  }
}

/** The language the answer is written in: Explain may answer in another language (`explainIn`). */
export function outputLanguageOf(action: AssistAction, textLanguage: string, explainIn: string): string {
  if (action === 'explain' && explainIn !== 'auto') return canonicalLanguage(explainIn);
  return textLanguage;
}

const parser = new JsonOutputParser();
const promptTemplates = new Map<string, ChatPromptTemplate>();
function promptTemplateFor(action: AssistAction, outputLanguage: string, direction: HonorificDirection): ChatPromptTemplate {
  const key = action === 'honorific' ? `honorific|${direction}` : `${action}|${outputLanguage}`;
  let template = promptTemplates.get(key);
  if (!template) {
    template = ChatPromptTemplate.fromMessages(
      action === 'honorific'
        ? [['system', buildHonorificSystemPrompt(direction)], ['human', HONORIFIC_HUMAN_TEMPLATE]]
        : [['system', buildAssistSystemPrompt(action, outputLanguage)], ['human', ASSIST_HUMAN_TEMPLATE]],
    );
    promptTemplates.set(key, template);
  }
  return template;
}

/** Whether the honorific converter is switched on (AI_HONORIFIC_ENABLED; off until reviewed). */
export function honorificEnabled(): boolean {
  return env.AI_HONORIFIC_ENABLED === true;
}

export function honorificNotAvailable(): AppError {
  return new AppError('FEATURE_NOT_AVAILABLE', 'The honorific converter is coming soon. It is waiting for review by a Tibetan speaker.', 403);
}

export const assistService = {
  async run(action: AssistAction, dto: AssistDto, requestId = 'unknown'): Promise<AssistResult> {
    const arrivedAt = Date.now();
    const text = sanitizeForAi(dto.text, 5000);

    if (detectGibberish(text)) {
      logger.info('Unintelligible input detected for assist', { request_id: requestId, action, text_length: text.length });
      throw new AppError('UNINTELLIGIBLE_INPUT', 'Could not understand the input. Please check your text and try again.', 400);
    }

    const language = requestLanguage(text, dto.language);
    const outputLanguage = outputLanguageOf(action, language, dto.explainIn);
    // The route refuses these first; this keeps the service safe on its own.
    if (action === 'honorific') {
      if (!honorificEnabled()) throw honorificNotAvailable();
      if (language !== 'bo') throw new AppError('VALIDATION_ERROR', 'text: the honorific converter needs Tibetan text', 422);
    } else if ((language === 'bo' || outputLanguage === 'bo') && !tibetanActionsEnabled()) {
      throw tibetanNotAvailable(ASSIST_LABELS[action]);
    }

    const variations = MULTI_RESULT_ACTIONS.includes(action) ? dto.variations : 1;
    const outputSchema = variationsOutputSchema(maxAnswerLength(action, text.length), variations);

    const result = await withCache(`assist-${action}`, { text, language, outputLanguage, variations, direction: action === 'honorific' ? dto.direction : '' }, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();
        const messages = await promptTemplateFor(action, outputLanguage, dto.direction).formatMessages({
          direction: dto.direction === 'to_plain' ? 'honorific to plain' : 'plain to honorific',
          language: languageName(language),
          output_language: languageName(outputLanguage),
          variations: String(variations),
          text: fenceSafe(text),
        });
        const answered: { value?: AiCallResult } = {};
        const raw = await executeAiCall({
          startedAt: arrivedAt,
          service: `assist-${action}`,
          messages,
          textLength: text.length,
          toneVariations: variations,
          // Short writing tasks on the user's text: they share the tone task's models and chains.
          task: 'tone',
          requestId,
          language: languageForRouting(text, language),
          validate: async (r) => {
            await parseAiJson(parser, cleanAiJsonResponse(r), `assist-${action}`, requestId, outputSchema);
          },
          onResult: (r) => { answered.value = r; },
        });
        const parsed = await parseAiJson(parser, cleanAiJsonResponse(raw), `assist-${action}`, requestId, outputSchema);
        const processingTimeMs = Date.now() - startTime;
        logger.info('Assist action completed', { request_id: requestId, action, language, output_language: outputLanguage, elapsed_ms: processingTimeMs });
        return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    }, { bypass: dto.fresh });

    const routed = getAiModelInfo('tone', language);
    return {
      action,
      language,
      results: result.parsed.variations.map((v) => v.trim()),
      meta: {
        model: result.model ?? routed.model,
        provider: result.provider ?? routed.provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
