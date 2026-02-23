import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage } from '../../utils/language.detector';
import { env } from '../../config/env';
import logger from '../../utils/logger';
import { GRAMMAR_SYSTEM_PROMPT, GRAMMAR_HUMAN_TEMPLATE } from './grammar.prompt';
import type { GrammarCheckDto } from './grammar.schema';
import type { GrammarAiResponse, AiMeta, GrammarCorrection, CorrectionGroup, GrammarCorrectionAi } from '../../types';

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
  async check(dto: GrammarCheckDto): Promise<GrammarCheckResult> {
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

        // Execute AI call
        const rawResponse = await executeAiCall({
          service: 'grammar',
          messages,
          textLength: sanitizedText.length,
        });

        const processingTimeMs = Date.now() - startTime;

        // Clean and parse response
        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'grammar');

        logger.info('Grammar check completed', {
          request_id: 'service',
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

    const correctionGroups = createCorrectionGroups(corrections);

    // Get model info
    const model = env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
                  env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
                  env.ANTHROPIC_MODEL;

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
        provider: env.AI_PROVIDER,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
