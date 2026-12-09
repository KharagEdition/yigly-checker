/**
 * Keeps Tibetan out of the newer AI actions until their Tibetan prompts are reviewed.
 *
 * Reply, Summary, Continue, Explain, My tones and My assistants have Tibetan prompts that no
 * native speaker has checked yet (owner decision 2026-12-07). Until AI_ACTIONS_TIBETAN_ENABLED is
 * 'true', a request whose text or chosen language is Tibetan gets 422 LANGUAGE_NOT_AVAILABLE,
 * before any words are charged or a model is called.
 *
 * The language is the one the service would use: the request's `language` (canonical code), or,
 * for "auto", the text's detected language. Text that is mostly Tibetan script always counts as
 * Tibetan, even when it is labelled another language (same rule as model routing).
 *
 * Must be placed after `validate` (it reads the validated body) and before `wordQuota`.
 */
import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { canonicalLanguage } from '../utils/language-names';
import { detectLanguage, isTibetan } from '../utils/language.detector';
import { sanitizeForAi } from '../utils/text-sanitizer';
import { AppError } from './error.middleware';

/** Whether Tibetan is switched on for the newer AI actions. */
export function tibetanActionsEnabled(): boolean {
  return env.AI_ACTIONS_TIBETAN_ENABLED === true;
}

/** The language a request will be answered in: the given one, else the text's detected language. */
export function requestLanguage(text: string, language: unknown): string {
  const label = typeof language === 'string' && language.trim() !== '' ? language : 'auto';
  if (isTibetan(text)) return 'bo';
  return label === 'auto' ? detectLanguage(text) : canonicalLanguage(label);
}

/** The 422 for an action that is not available in Tibetan yet. */
export function tibetanNotAvailable(feature: string): AppError {
  return new AppError(
    'LANGUAGE_NOT_AVAILABLE',
    `${feature} in Tibetan is coming soon. It is waiting for review by a Tibetan speaker.`,
    422,
    { language: 'bo' },
  );
}

/**
 * Refuses Tibetan for `feature` while AI_ACTIONS_TIBETAN_ENABLED is off.
 * `textOf` picks the text whose language decides (default: `body.text`).
 */
export function requireActionLanguage(
  feature: string,
  textOf: (body: Record<string, unknown>) => string = (b) => (typeof b.text === 'string' ? b.text : ''),
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (tibetanActionsEnabled()) return next();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = sanitizeForAi(textOf(body), 5000);
    if (requestLanguage(text, body.language) === 'bo') return next(tibetanNotAvailable(feature));
    next();
  };
}
