/**
 * Token estimation utilities.
 *
 * Provides heuristic-based token estimation for various AI tasks.
 * Used to reserve tokens before AI calls, with actual usage corrected afterward.
 *
 * Estimation approach:
 * - Base: ~4 characters per token (English/Latin), ~2 for CJK/Tibetan
 * - Safety multiplier from config (default 1.1 = 10% buffer)
 * - Task-specific multipliers for output estimation
 */

import { configRepository } from '../repositories/config.repository';

/** Supported task types for token estimation */
export type EstimateTask = 'grammar' | 'tone' | 'humanize' | 'translation' | 'content' | 'general';

/** Character-to-token ratios for different scripts */
const CHAR_TO_TOKEN_RATIOS = {
  latin: 4,        // English, European languages
  cjk: 2,          // Chinese, Japanese, Korean
  tibetan: 2,      // Tibetan script
  default: 3,      // Mixed/unknown
};

/** Output token multipliers by task type */
const OUTPUT_MULTIPLIERS: Record<EstimateTask, number> = {
  grammar: 1.5,    // More accurate estimation for corrections
  tone: 1.5,       // Rewrites may expand text
  humanize: 1.2,   // One rewrite, roughly the same length
  translation: 1.0, // Roughly equal length
  content: 0.8,    // Depends on maxLength, usually shorter
  general: 1.0,    // General purpose
};

/** System prompt token estimates per task (updated for slimmer prompts) */
const SYSTEM_PROMPT_TOKENS: Record<EstimateTask, number> = {
  grammar: 250,    // Slimmed prompt — removed echo fields
  tone: 175,       // Slimmed prompt — only returns variations array
  humanize: 650,   // Longer rule set (patterns to remove + voice)
  translation: 200, // Slimmed prompt — only returns translated_text + notes
  content: 350,    // Content prompt unchanged (streams)
  general: 200,    // Minimal system prompt for general tasks
};

/** Default output tokens for content generation when no maxLength specified */
const DEFAULT_CONTENT_OUTPUT_TOKENS = 1000;

/**
 * Detect the primary script type of a text for token estimation.
 */
function detectScriptType(text: string): 'latin' | 'cjk' | 'tibetan' | 'default' {
  // Check for Tibetan characters (U+0F00 to U+0FFF)
  if (/[\u0F00-\u0FFF]/.test(text)) {
    return 'tibetan';
  }

  // Check for CJK characters
  const cjkLength = (text.match(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u309F\u30A0-\u30FF]/g) || []).length;
  if (cjkLength > text.length * 0.3) {
    return 'cjk';
  }

  // Check for Latin script
  const latinLength = (text.match(/[a-zA-Z]/g) || []).length;
  if (latinLength > text.length * 0.5) {
    return 'latin';
  }

  return 'default';
}

/**
 * Estimate input tokens from text.
 *
 * @param text - Input text to estimate
 * @param language - Optional language code for better estimation
 * @returns Estimated input token count
 */
export function estimateInputTokens(text: string, language?: string): number {
  if (!text) return 0;

  // Use language hint if available
  let scriptType: 'latin' | 'cjk' | 'tibetan' | 'default' = 'default';

  if (language) {
    if (language.startsWith('zh') || language.startsWith('ja') || language.startsWith('ko')) {
      scriptType = 'cjk';
    } else if (language.startsWith('bo') || language === 'tibetan') {
      scriptType = 'tibetan';
    } else if (language.startsWith('en') || language.startsWith('es') || language.startsWith('fr') ||
               language.startsWith('de') || language.startsWith('it') || language.startsWith('pt')) {
      scriptType = 'latin';
    }
  } else {
    scriptType = detectScriptType(text);
  }

  const ratio = CHAR_TO_TOKEN_RATIOS[scriptType];
  const estimated = Math.ceil(text.length / ratio);

  return Math.max(1, estimated);
}

/**
 * Estimate output tokens for a given task.
 *
 * @param task - Task type (grammar, tone, translation, content)
 * @param inputTokens - Estimated input tokens
 * @param options - Additional options like maxLength
 * @returns Estimated output token count
 */
export function estimateOutputTokens(
  task: EstimateTask,
  inputTokens: number,
  options?: { maxLength?: number },
): number {
  const multiplier = OUTPUT_MULTIPLIERS[task];

  // For content generation with maxLength, use that as the estimate
  if (task === 'content' && options?.maxLength) {
    // Rough estimate: 4 chars per token for Latin, adjust for script
    return Math.ceil(options.maxLength / 4);
  }

  // For content without maxLength, use default
  if (task === 'content') {
    return DEFAULT_CONTENT_OUTPUT_TOKENS;
  }

  // For other tasks, use input * multiplier
  const estimated = Math.ceil(inputTokens * multiplier);

  // Ensure minimum output for response
  return Math.max(100, estimated);
}

/**
 * Estimate system prompt tokens for a task.
 * System prompts are infrastructure cost and should not be charged to users.
 *
 * @param task - Task type
 * @returns Estimated system prompt tokens
 */
export function estimateSystemPromptTokens(task: EstimateTask): number {
  return SYSTEM_PROMPT_TOKENS[task];
}

/**
 * Estimate user-only tokens (input + output, no system prompt).
 * This is what users should be charged for.
 *
 * @param text - Input text
 * @param task - Task type
 * @param options - Additional options
 * @returns Estimated user tokens (input + output only) with safety multiplier applied
 */
export async function estimateUserTokens(
  text: string,
  task: EstimateTask,
  options?: {
    language?: string;
    maxLength?: number;
  },
): Promise<number> {
  const inputTokens = estimateInputTokens(text, options?.language);
  const outputTokens = estimateOutputTokens(task, inputTokens, options);
  const estimated = inputTokens + outputTokens;

  // Apply safety multiplier from config
  const multiplier = await configRepository.getTokenMultiplier();

  return Math.ceil(estimated * multiplier);
}

/**
 * Estimate total request tokens (input + output) for a task.
 * DEPRECATED: Use estimateUserTokens for user-facing estimation.
 *
 * @param text - Input text
 * @param task - Task type
 * @param options - Additional options
 * @returns Total estimated tokens with safety multiplier applied
 */
export async function estimateRequestTokens(
  text: string,
  task: EstimateTask,
  options?: {
    language?: string;
    maxLength?: number;
  },
): Promise<number> {
  const inputTokens = estimateInputTokens(text, options?.language);
  const outputTokens = estimateOutputTokens(task, inputTokens, options);
  const estimated = inputTokens + outputTokens;

  // Apply safety multiplier from config
  const multiplier = await configRepository.getTokenMultiplier();

  return Math.ceil(estimated * multiplier);
}

/**
 * Extract text from various request body formats for token estimation.
 */
export function extractTextFromRequest(body: {
  text?: string;
  prompt?: string;
  messages?: Array<{ content: string }>;
  content?: string;
}): string {
  if (body.text) return body.text;
  if (body.prompt) return body.prompt;
  if (body.content) return body.content;
  if (body.messages && Array.isArray(body.messages)) {
    return body.messages.map(m => m.content).join('\n');
  }
  return '';
}

/**
 * Estimate tokens from a request body.
 * Convenience function for middleware use.
 */
export async function estimateTokensFromRequest(
  body: Record<string, unknown>,
  task: EstimateTask,
): Promise<number> {
  const text = extractTextFromRequest(body as Parameters<typeof extractTextFromRequest>[0]);

  if (!text) {
    // Default estimate if no text found
    return 100;
  }

  return estimateRequestTokens(text, task, {
    language: body.language as string | undefined,
    maxLength: body.maxLength as number | undefined,
  });
}
