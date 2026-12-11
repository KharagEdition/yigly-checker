import { ChatPromptTemplate } from '@langchain/core/prompts';
import { executeAiCall, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { maxRewriteLength } from '../../utils/ai-output';
import { canonicalLanguage } from '../../utils/language-names';
import { customerMessage } from '../../utils/ai.error';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage, languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import {
  HUMANIZE_SYSTEM_PROMPT,
  HUMANIZE_HUMAN_TEMPLATE,
  VOICE_INSTRUCTIONS,
  buildVoiceBlock,
} from './humanize.prompt';
import type { HumanizeDto } from './humanize.schema';
import type { AiMeta } from '../../types';
import { streamAiCall } from '../../utils/ai-stream';
import type { AnswerStream } from '../../utils/sse-answer';

export interface HumanizeResult {
  original: string;
  humanized: string;
  voice: string;
  language: string;
  meta: AiMeta;
}

/**
 * The model is asked for plain text. Be lenient anyway: accept the older
 * {"text": "..."} JSON form, and strip code fences, wrapping quotes and a
 * chatty "Here is the rewrite:" first line.
 */
export function extractRewrite(raw: string): string {
  let text = raw.trim();

  const fenced = text.match(/^```[a-z]*\s*\n([\s\S]*?)\n?```$/i);
  if (fenced) text = fenced[1].trim();

  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as { text?: unknown };
      if (typeof parsed.text === 'string') text = parsed.text.trim();
    } catch {
      // Not JSON after all; use it as plain text.
    }
  }

  text = text.replace(/^(?:here(?:'s| is)|sure|certainly)[^\n]*:\s*\n+/i, '').trim();

  const quoted = text.match(/^["“](.*)["”]$/s);
  if (quoted) text = quoted[1].trim();

  return text;
}

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', HUMANIZE_SYSTEM_PROMPT],
  ['human', HUMANIZE_HUMAN_TEMPLATE],
]);

/** Everything both answer paths (JSON and streamed) need. */
function prepare(dto: HumanizeDto, requestId: string) {
  const sanitizedText = sanitizeForAi(dto.text, 5000);

  if (detectGibberish(sanitizedText)) {
    logger.info('Unintelligible input detected for humanize', {
      request_id: requestId,
      text_length: sanitizedText.length,
    });
    throw new AppError(
      'UNINTELLIGIBLE_INPUT',
      'Could not understand the input. Please check your text and try again with clearer language.',
      400,
    );
  }

  // A given language is reduced to one code ("English" -> "en"), so aliases neither miss the
  // English model chain nor split the cache (audit LLM-8).
  const detectedLang = dto.language === 'auto' ? detectLanguage(sanitizedText) : canonicalLanguage(dto.language);

  // The sample only matters for the custom voice; presets ignore it.
  const voiceSample =
    dto.voice === 'custom' && dto.voiceSample ? sanitizeForAi(dto.voiceSample, 1500) : undefined;

  // A usable rewrite is non-empty and of plausible length (audit BE-11).
  const maxLength = maxRewriteLength(sanitizedText.length);
  const usable = (text: string) => text.length > 0 && text.length <= maxLength;

  const messages = () => promptTemplate.formatMessages({
    language: detectedLang,
    voice: dto.voice,
    voice_instructions: VOICE_INSTRUCTIONS[dto.voice],
    voice_block: buildVoiceBlock(voiceSample),
    text: sanitizedText,
  });

  return { sanitizedText, detectedLang, voiceSample, usable, messages, routing: languageForRouting(sanitizedText, detectedLang) };
}

function usageFor(tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number }) {
  return tokenTracking ? {
    uid: tokenTracking.uid,
    reservationId: tokenTracking.reservationId,
    dateKey: tokenTracking.dateKey,
    estimatedTokens: tokenTracking.estimatedTokens,
    onTokenUsage: async (usage: { inputTokens: number; outputTokens: number; systemTokens: number }) => {
      await tokenQuotaRepository.recordUsage(
        tokenTracking.uid,
        tokenTracking.dateKey,
        usage.inputTokens,
        usage.outputTokens,
        tokenTracking.estimatedTokens,
        usage.systemTokens,
      );
    },
  } : undefined;
}

export const humanizeService = {
  async humanize(
    dto: HumanizeDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): Promise<HumanizeResult> {
    // The AI time budget counts from here, so waiting for a free AI slot is not added on top (API-4).
    const arrivedAt = Date.now();
    const { sanitizedText, detectedLang, voiceSample, usable, messages: buildMessages, routing } = prepare(dto, requestId);

    const cacheParams = {
      text: sanitizedText,
      voice: dto.voice,
      voiceSample: voiceSample ?? '',
      language: detectedLang,
    };

    // A custom voice is one user's own writing sample: never put it in the shared cache (DATA-6).
    const result = await withCache('humanize', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        const messages = await buildMessages();

        // Which model answered (the English chain may fall back to a later model).
        const answered: { value?: AiCallResult } = {};

        const rawResponse = await executeAiCall({
          startedAt: arrivedAt,
          service: 'humanize',
          messages,
          textLength: sanitizedText.length + (voiceSample?.length ?? 0),
          task: 'humanize',
          requestId,
          language: routing,
          // An empty or runaway rewrite counts as a failed attempt, so the next model gets a turn.
          validate: (raw) => {
            if (!usable(extractRewrite(raw))) throw new AppError('AI_INVALID_RESPONSE', customerMessage('AI_INVALID_RESPONSE'), 502);
          },
          onResult: (r) => { answered.value = r; },
          usageOptions: usageFor(tokenTracking),
        });

        const processingTimeMs = Date.now() - startTime;

        const text = extractRewrite(rawResponse);

        // An empty or runaway rewrite is a model failure; don't cache it as a result.
        if (!usable(text)) {
          throw new AppError('AI_INVALID_RESPONSE', customerMessage('AI_INVALID_RESPONSE'), 502);
        }

        logger.info('Humanize completed', {
          request_id: requestId,
          voice: dto.voice,
          language: detectedLang,
          input_length: sanitizedText.length,
          output_length: text.length,
          elapsed_ms: processingTimeMs,
        });

        return { text, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    }, { bypass: dto.voice === 'custom' });

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('humanize', detectedLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    return {
      original: sanitizedText,
      humanized: result.text,
      voice: dto.voice,
      language: detectedLang,
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },

  /**
   * The same rewrite, streamed (utils/sse-answer.ts): the text goes to `out` as it is written (version 0), and the
   * result is the same object `humanize` returns, its text cleaned as there. Not cached: a stream is always new.
   */
  async humanizeStream(
    dto: HumanizeDto,
    requestId: string,
    tokenTracking: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number } | undefined,
    out: AnswerStream,
  ): Promise<HumanizeResult> {
    const arrivedAt = Date.now();
    const { sanitizedText, detectedLang, voiceSample, usable, messages, routing } = prepare(dto, requestId);
    return aiRequestLimiter.execute(async () => {
      const startTime = Date.now();
      const { raw, result } = await streamAiCall({
        startedAt: arrivedAt,
        service: 'humanize',
        messages: await messages(),
        textLength: sanitizedText.length + (voiceSample?.length ?? 0),
        task: 'humanize',
        requestId,
        language: routing,
        validate: (r) => {
          if (!usable(extractRewrite(r))) throw new AppError('AI_INVALID_RESPONSE', customerMessage('AI_INVALID_RESPONSE'), 502);
        },
        usageOptions: usageFor(tokenTracking),
        onText: (t) => out.delta(0, t),
        onReset: () => out.reset(),
        onComplete: () => out.complete(),
        signal: out.signal,
      });
      return {
        original: sanitizedText,
        humanized: extractRewrite(raw),
        voice: dto.voice,
        language: detectedLang,
        meta: { model: result.model, provider: result.provider, processingTimeMs: Date.now() - startTime },
      };
    });
  },
};
