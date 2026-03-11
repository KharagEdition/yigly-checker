import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage } from '../../utils/language.detector';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { GRAMMAR_SYSTEM_PROMPT, GRAMMAR_HUMAN_TEMPLATE } from './grammar.prompt';
import type { GrammarCheckDto } from './grammar.schema';
import type { GrammarAiResponse, AiMeta, GrammarCorrection, CorrectionGroup, GrammarCorrectionAi } from '../../types';

/** Minimum confidence threshold for corrections. If average confidence is below this,
 * the system will ask the user to clarify their input instead of providing uncertain corrections. */
const MIN_CONFIDENCE_THRESHOLD = 0.55;

export interface GrammarCheckResult {
  original: string;
  corrected: string;
  isCorrect: boolean;
  language: string;
  honorificRegister: string;
  corrections: GrammarCorrection[];
  correctionGroups?: CorrectionGroup[];
  suggestions: string[];
  meta: AiMeta;
}

const parser = new JsonOutputParser<GrammarAiResponse>();

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', GRAMMAR_SYSTEM_PROMPT],
  ['human', GRAMMAR_HUMAN_TEMPLATE],
]);

function createCorrectionGroups(corrections: GrammarCorrection[]): CorrectionGroup[] {
  const groupsMap = new Map<string, {
    pattern: string;
    confidenceSum: number;
    correctionIds: string[];
  }>();

  corrections.forEach((correction, index) => {
    const groupId = correction.group_id || `manual_${index}`;

    if (!groupsMap.has(groupId)) {
      groupsMap.set(groupId, {
        pattern: correction.original,
        confidenceSum: 0,
        correctionIds: [],
      });
    }

    const group = groupsMap.get(groupId)!;
    group.confidenceSum += correction.confidence;
    group.correctionIds.push(`correction_${index}`);
  });

  return Array.from(groupsMap.entries()).map(([groupId, group]) => ({
    group_id: groupId,
    pattern: group.pattern,
    instance_count: group.correctionIds.length,
    avg_confidence: group.confidenceSum / group.correctionIds.length,
    correction_ids: group.correctionIds,
  }));
}

function normalizeCorrections(aiCorrections: GrammarCorrectionAi[]): GrammarCorrection[] {
  return aiCorrections.map((correction) => ({
    error_type: correction.error_type,
    original: correction.original,
    replacement: correction.replacement,
    start_index: correction.start_index,
    end_index: correction.end_index,
    explanation: correction.explanation,
    confidence: correction.confidence ?? 0.8,
    group_id: correction.group_id,
  }));
}

export const grammarService = {
  async check(
    dto: GrammarCheckDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): Promise<GrammarCheckResult> {
    // Sanitize input
    const sanitizedText = sanitizeForAi(dto.text, 5000);

    // Detect language if auto
    const detectedLang = dto.language === 'auto' ? detectLanguage(sanitizedText) : dto.language;

    // Build cache key params
    const cacheParams = {
      text: sanitizedText,
      language: detectedLang,
    };

    // Execute with caching and concurrency control
    const result = await withCache('grammar', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        // Build messages
        const messages = await promptTemplate.formatMessages({ text: sanitizedText });

        // Execute AI call with token tracking if provided
        const rawResponse = await executeAiCall({
          service: 'grammar',
          messages,
          textLength: sanitizedText.length,
          task: 'grammar',
          requestId,
          usageOptions: tokenTracking ? {
            uid: tokenTracking.uid,
            reservationId: tokenTracking.reservationId,
            dateKey: tokenTracking.dateKey,
            estimatedTokens: tokenTracking.estimatedTokens,
            onTokenUsage: async (usage) => {
              await tokenQuotaRepository.recordUsage(
                tokenTracking.uid,
                tokenTracking.dateKey,
                usage.inputTokens,
                usage.outputTokens,
                tokenTracking.estimatedTokens,
                usage.systemTokens,
              );
            },
          } : undefined,
        });

        const processingTimeMs = Date.now() - startTime;

        // Clean and parse response
        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'grammar', requestId);

        logger.info('Grammar check completed', {
          request_id: requestId,
          language: detectedLang,
          issue_count: parsed.corrections?.length ?? 0,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs };
      });
    });

    // Process corrections
    let corrections = normalizeCorrections(result.parsed.corrections ?? []);
    corrections = corrections.map((correction) => ({
      ...correction,
      group_id: correction.group_id || correction.original.toLowerCase().trim().replace(/\s+/g, ''),
    }));

    // Check if AI is confident enough (avoid returning uncertain corrections for gibberish)
    if (corrections.length > 0) {
      const avgConfidence = corrections.reduce((sum, c) => sum + c.confidence, 0) / corrections.length;
      const hasLowConfidenceCorrections = corrections.some(c => c.confidence < MIN_CONFIDENCE_THRESHOLD);

      // If there are corrections but low average confidence, likely gibberish/unintelligible
      if (avgConfidence < MIN_CONFIDENCE_THRESHOLD) {
        logger.info('Low confidence response - likely unintelligible input', {
          request_id: requestId,
          avg_confidence: avgConfidence,
          correction_count: corrections.length,
        });

        throw new AppError(
          'UNINTELLIGIBLE_INPUT',
          'Could not understand the input. Please check your text and try again with clearer language.',
          400
        );
      }

      // Log warning if some corrections have low confidence but still proceed
      if (hasLowConfidenceCorrections) {
        logger.warn('Some corrections have low confidence', {
          request_id: requestId,
          avg_confidence: avgConfidence,
        });
      }
    }

    const correctionGroups = createCorrectionGroups(corrections);

    // Get model info from task-based routing
    const { model, provider } = getAiModelInfo('grammar');

    return {
      original: result.parsed.original_text,
      corrected: result.parsed.fixed_text,
      isCorrect: result.parsed.is_correct,
      language: result.parsed.language ?? detectedLang,
      honorificRegister: (result.parsed as GrammarAiResponse & { honorific_register?: string }).honorific_register ?? 'unknown',
      corrections,
      correctionGroups,
      suggestions: result.parsed.suggestions ?? [],
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
