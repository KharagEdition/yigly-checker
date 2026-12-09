import type { Request, Response, NextFunction } from 'express';
import { grammarV2Service, keepDictionaryWords } from './grammar-v2.service';
import { quickService } from './quick.service';
import { dictionaryWords } from './grammar.dictionary';
import { beginRulesVsAi } from './rules-vs-ai.capture';
import type { GrammarCheckV2Dto, GrammarQuickDto } from './grammar.schema';
import { AppError } from '../../middleware/error.middleware';
import {
  acceptsRulesAnswer,
  fairUseError,
  fairUseMessage,
  fairUseRulesOnly,
  markAiFailed,
} from '../../middleware/word-quota.middleware';
import { AI_ERROR_CODE_LOCAL } from '../../middleware/server-events.middleware';
import { accessService } from '../../services/access.service';
import type { FairUseStatus } from '../../domain/fair-use';
import logger from '../../utils/logger';

/**
 * The AI could not answer (provider down, timeout, quota, auth): every AI_* error. A whole-text check
 * then gets the rules-only answer instead of an error, marked `fallback: 'rules'`, and its words are
 * refunded (markAiFailed), but only when all of these hold (canFallBack):
 * - the request opted in with `allowRulesFallback: true`. Clients that do not read `fallback`
 *   (Android, iOS, installed desktop and extension builds) would show a rules answer as an AI
 *   result ("all good"), so they keep their error;
 * - it is not a ranged check (selection assist): the rules cannot restrict to a range the same way,
 *   and a Premium feature should say it failed;
 * - it is not a clarity check (Premium): the rules do not make text clearer;
 * - the rules really read some of the text (QuickResult.checked). Otherwise an empty answer would say
 *   unchecked text is correct (English with QUICK_ENGLISH_ENABLED=false or Harper failing, other scripts).
 * In every other case the original AI error is passed on.
 */
/** Seconds an app should wait before asking /v1/grammar/quick again after RULES_BUSY. */
export const RULES_BUSY_RETRY_SECONDS = 5;

export function isAiFailure(err: unknown): boolean {
  return err instanceof AppError && err.code.startsWith('AI_');
}

export function canFallBack(err: unknown, body: GrammarCheckV2Dto): boolean {
  return isAiFailure(err) && acceptsRulesAnswer(body as unknown as Record<string, unknown>);
}

/**
 * Over fair use (wordQuota marked the request rules-only, nothing charged): the rules answer, marked
 * `fallback: 'rules'` like the AI-down answer, plus `fairUse` with the message and when AI is back.
 * If the rules read none of the text (English with QUICK_ENGLISH_ENABLED=false, other scripts), an
 * empty answer would say the text is correct, so the fair-use 429 is sent instead and the apps' own
 * instant checks (Harper on the device) cover English.
 */
async function answerFairUseWithRules(req: Request, res: Response, next: NextFunction, fair: FairUseStatus, requestId: string): Promise<void> {
  const body = req.body as GrammarCheckV2Dto;
  const plan = (await accessService.getAccess(req.user!.uid).catch(() => null))?.plan ?? 'premium';
  const { result: rules, checked, englishSkipped } = await quickService.check(body.text, requestId);
  if (!checked || englishSkipped) return next(fairUseError(plan, fair, 'grammar'));
  res.status(200).json({
    success: true,
    data: {
      ...rules,
      fallback: 'rules',
      fairUse: {
        limited: true,
        windowHours: fair.windowHours,
        resetAt: fair.resetAt,
        message: fairUseMessage(fair, 'rules-answer'),
      },
    },
  });
}

export const grammarV2Controller = {
  async analyze(req: Request, res: Response, next: NextFunction): Promise<void> {
    const requestId = (req as Request & { id?: string }).id || 'unknown';
    const body = req.body as GrammarCheckV2Dto;
    const fair = fairUseRulesOnly(res);
    if (fair) {
      try {
        await answerFairUseWithRules(req, res, next, fair, requestId);
      } catch (err) {
        next(err);
      }
      return;
    }
    try {
      const uid = req.user?.uid;

      const tokenTracking = req.tokenReservation && uid ? {
        uid,
        reservationId: req.tokenReservation.reservationId,
        dateKey: req.tokenReservation.dateKey,
        estimatedTokens: req.tokenReservation.estimatedTokens,
      } : undefined;

      // Rules vs AI: the rules run on the same text beside the model; never awaited here.
      const observe = beginRulesVsAi(req, res, body.text, { endpoint: 'grammar_v2', mode: body.mode, ranged: Boolean(body.selection) });
      const result = await grammarV2Service.analyze(body, requestId, tokenTracking, uid, observe);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      if (!canFallBack(err, body)) return next(err);
      try {
        const { result: rules, checked, englishSkipped } = await quickService.check(body.text, requestId);
        if (!checked || englishSkipped) return next(err);
        logger.warn('Grammar check answered by rules: AI failed', { request_id: requestId, code: (err as AppError).code });
        markAiFailed(res);
        res.locals[AI_ERROR_CODE_LOCAL] = (err as AppError).code;
        const kept = keepDictionaryWords(rules, dictionaryWords(body.text, body.dictionary));
        res.status(200).json({ success: true, data: { ...kept, fallback: 'rules' } });
      } catch {
        next(err);
      }
    }
  },

  /**
   * `POST /v1/grammar/quick`: the rules only, free (no words charged), for the clients' instant check.
   * When Harper could not read the English (busy, timed out, not loaded): 503 RULES_BUSY with
   * Retry-After, never an empty answer, which the apps would cache as "no mistakes" (iOS
   * EnglishQuickCheck, Android WithServerEnglish back off after an error and ask again).
   */
  async quick(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const body = req.body as GrammarQuickDto;
      const { result, englishSkipped } = await quickService.check(body.text, requestId);
      if (englishSkipped) {
        res.setHeader('Retry-After', String(RULES_BUSY_RETRY_SECONDS));
        return next(new AppError('RULES_BUSY', 'The English rules are busy. Please try again in a few seconds.', 503, { retryAfterSeconds: RULES_BUSY_RETRY_SECONDS }));
      }
      res.status(200).json({ success: true, data: keepDictionaryWords(result, dictionaryWords(body.text, body.dictionary)) });
    } catch (err) {
      next(err);
    }
  },
};
