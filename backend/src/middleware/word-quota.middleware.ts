/**
 * Word-based plan limits for AI endpoints.
 *
 * Before the AI call:
 *   0. On plans with an extras allowance (Free), tone/translation/content stop at that allowance.
 *   1. TEXT_TOO_LONG_FOR_PLAN (413) if the text is longer than the plan's characters-per-request.
 *   2. WORD_LIMIT_REACHED (429) if the plan's words for this period are already used up
 *      (or, on unlimited plans, the hidden daily fair-use cap).
 * After the response the request's words are added to the user's usage, once: on 'finish' when it
 * succeeded, or on 'close' when the client went away first (the model call still ran and was paid
 * for; security audit 2026-11-04, BE-3).
 * The last request may go over the limit; the next one is refused (same as the old token quota).
 *
 * Must be placed after `authMiddleware` and `validate`. Fails open if usage can't be read.
 */
import type { Request, Response, NextFunction } from 'express';
import { accessService } from '../services/access.service';
import { buildWordStatus, wordUsageRepository } from '../repositories/word-usage.repository';
import { billableWords, TIBETAN_WORD_WEIGHT } from '../utils/word-count';
import { EXTRA_TASKS } from '../domain/plans';
import { AppError } from './error.middleware';
import logger from '../utils/logger';

export type WordTask = 'grammar' | 'tone' | 'humanize' | 'translation' | 'content';

declare global {
  namespace Express {
    interface Request {
      /** Words this request is charged, set by wordQuota. */
      chargedWords?: number;
    }
  }
}

/**
 * The user's own text for the task, and the words it is charged: every free-text field that
 * reaches the prompt counts (language fields are allow-listed by the schemas instead).
 */
export function wordsForRequest(task: WordTask, body: Record<string, unknown>): { text: string; words: number } {
  if (task === 'content') {
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    // Generated text is charged up front at the requested length (maxLength is in characters):
    // about 6 characters per English word, 5 per Tibetan syllable (× its weight).
    const maxLength = typeof body.maxLength === 'number' ? body.maxLength : 0;
    const generated = /^(bo|bod|tibetan)$/i.test(String(body.language ?? ''))
      ? Math.ceil(maxLength / 5) * TIBETAN_WORD_WEIGHT
      : Math.ceil(maxLength / 6);
    return { text: prompt, words: billableWords(prompt) + generated };
  }
  const text = typeof body.text === 'string' ? body.text : '';
  // A custom voice sends its sample to the model with the text (humanize.service.ts).
  const voiceSample =
    task === 'humanize' && body.voice === 'custom' && typeof body.voiceSample === 'string' ? body.voiceSample : '';
  return { text, words: billableWords(text) + (voiceSample ? billableWords(voiceSample) : 0) };
}

const PERIOD_WORD = { day: 'today', month: 'this month' } as const;

export function wordQuota(task: WordTask) {
  return async function wordQuotaMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
    const uid = req.user?.uid;
    if (!uid) return next();

    const { text, words } = wordsForRequest(task, req.body ?? {});
    const isExtra = (EXTRA_TASKS as readonly string[]).includes(task);

    try {
      const access = await accessService.getAccess(uid);
      const limits = access.words;

      if (limits.maxChars !== null && text.length > limits.maxChars) {
        return next(
          new AppError(
            'TEXT_TOO_LONG_FOR_PLAN',
            `Your plan checks up to ${limits.maxChars.toLocaleString('en-US')} characters at a time. ` +
              `This text has ${text.length.toLocaleString('en-US')}. Shorten it or upgrade your plan.`,
            413,
            { maxChars: limits.maxChars, length: text.length, plan: access.plan },
          ),
        );
      }

      const counts = await wordUsageRepository.getCounts(uid);
      const status = buildWordStatus(access.plan, limits, counts);
      const overFairUse =
        limits.words === null && limits.fairUseWordsPerDay !== undefined && counts.today >= limits.fairUseWordsPerDay;

      if (isExtra && status.extras?.isExceeded) {
        logger.warn('Extra-tools limit reached', { request_id: req.id, uid, plan: access.plan, task, used: status.extras.used });
        return next(
          new AppError(
            'WORD_LIMIT_REACHED',
            `Your plan includes ${status.extras.limit.toLocaleString('en-US')} words ` +
              `a ${status.period} for Rewrite, Translate and Write, and they are used up. Upgrade to keep using them, ` +
              'or try again when it resets. Grammar checks still work.',
            429,
            { plan: access.plan, scope: 'extras', used: status.extras.used, limit: status.extras.limit, resetAt: status.resetAt },
          ),
        );
      }

      if (status.isExceeded || overFairUse) {
        logger.warn('Word limit reached', { request_id: req.id, uid, plan: access.plan, used: status.used, limit: status.limit, overFairUse });
        const message = overFairUse
          ? 'You have reached today’s fair-use limit. Please try again tomorrow.'
          : `You have used all ${status.limit!.toLocaleString('en-US')} words for ${PERIOD_WORD[status.period]}. ` +
            'Upgrade your plan or try again when it resets.';
        return next(
          new AppError('WORD_LIMIT_REACHED', message, 429, {
            plan: access.plan,
            used: status.used,
            limit: status.limit,
            resetAt: status.resetAt,
          }),
        );
      }
    } catch (err) {
      logger.error('Failed to check word limit, allowing request', { request_id: req.id, uid, task, err: (err as Error).message });
    }

    req.chargedWords = words;
    let charged = false;
    const charge = (): void => {
      if (charged) return;
      charged = true;
      wordUsageRepository.add(uid, words, new Date(), isExtra).catch((err) =>
        logger.error('Failed to record word usage', { request_id: req.id, uid, words, err: (err as Error).message }),
      );
    };
    res.on('finish', () => {
      if (res.statusCode >= 400) {
        charged = true; // failed requests are not charged, and 'close' follows 'finish'
        return;
      }
      charge();
    });
    // 'close' without 'finish': the client disconnected before the answer was sent.
    res.on('close', () => {
      if (!res.writableFinished) charge();
    });
    next();
  };
}
