/**
 * Word-based plan limits for AI endpoints.
 *
 * Before the AI call:
 *   0. On plans with an extras allowance (Free), tone/translation/content stop at that allowance.
 *   1. TEXT_TOO_LONG_FOR_PLAN (413) if the text is longer than the plan's characters-per-request.
 *   2. WORD_LIMIT_REACHED (429) if the plan's words for this period are already used up
 *      On unlimited plans, fair use instead (domain/fair-use.ts): past a rolling AI-word cap, a
 *      whole-text grammar check that accepts a rules answer goes on uncharged, marked rules-only
 *      (`fairUseRulesOnly`, answered by the controller), and every other AI request gets
 *      WORD_LIMIT_REACHED (429) with `scope: 'fair-use'` and `resetAt`.
 * Steps 0 and 2 check and charge the request's words in one Firestore transaction, so parallel
 * requests can't all pass on the same count (security audit 2026-11-04, BE-6). The words are
 * refunded if the response fails (status >= 400, or a stream that called markAiFailed) and kept if
 * it succeeds or the client goes away
 * first (the model call still ran and was paid for; BE-3).
 * The last request may go over the limit; the next one is refused (same as the old token quota).
 *
 * With `NEW_PLANS_ENABLED` on, step 0 and the plan's word limit in step 2 are replaced by the new
 * plans' allowance (domain/allowance.ts): per-language counters (Free English and Tibetan a day,
 * Starter units a month and a day, Premium English a day and Tibetan a month), checked and charged in
 * the same transaction. Premium's fair use stays. Admins and owners stay unlimited, and a word limit
 * an admin set on a user or group keeps applying as before. With it off nothing here changes.
 *
 * Must be placed after `authMiddleware` and `validate`. Fails open if usage can't be read; such a
 * request is charged after a successful response instead.
 */
import type { Request, Response, NextFunction } from 'express';
import { accessService } from '../services/access.service';
import {
  buildWordStatus,
  wordUsageRepository,
  type UsageCounts,
  type WordReservation,
} from '../repositories/word-usage.repository';
import { billableWords, countWords, TIBETAN_WORD_WEIGHT } from '../utils/word-count';
import { detectLanguage } from '../utils/language.detector';
import { canonicalLanguage } from '../utils/language-names';
import { sanitizeForAi } from '../utils/text-sanitizer';
import { isValidSelection, snapSelection } from '../utils/selection-range';
import { EXTRA_TASKS, type Plan, type PlanLimits } from '../domain/plans';
import { fairUseStatus, untilText, type FairUseStatus } from '../domain/fair-use';
import {
  allowanceCounters,
  EMPTY_LANG_COUNTS,
  exhaustedCounter,
  exhaustedMessage,
  type AllowanceConfig,
  type LangSplit,
} from '../domain/allowance';
import type { ResolvedAccess } from '../domain/access';
import { configRepository } from '../repositories/config.repository';
import { newPlansEnabled } from '../config/new-plans';
import { AppError } from './error.middleware';
import logger from '../utils/logger';
import { requestTimings } from '../analytics/request-timings';
import { createHash } from 'crypto';
import { chargeRecord, idempotencyKeyOf, IDEMPOTENCY_HEADER } from '../utils/idempotency';

export type WordTask = 'grammar' | 'tone' | 'humanize' | 'translation' | 'content' | 'reply' | 'assist';

declare global {
  namespace Express {
    interface Request {
      /** Words this request is charged, set by wordQuota. */
      chargedWords?: number;
      /**
       * @deprecated Always undefined: the token-quota middleware that set it was never mounted and
       * was removed (security audit 2026-11-04, BE-20). The controllers and analytics middleware
       * that still read it can drop those reads.
       */
      tokenReservation?: {
        reservationId: string;
        estimatedTokens: number;
        estimatedSystemTokens: number;
        dateKey: string;
      };
    }
  }
}

/**
 * The user's own text for the task, and the words it is charged: every free-text field that
 * reaches the prompt counts (language fields are allow-listed by the schemas instead).
 */
export function wordsForRequest(task: WordTask, body: Record<string, unknown>): { text: string; words: number; split: LangSplit } {
  return { ...legacyWordsForRequest(task, body), split: splitForRequest(task, body) };
}

const splitOf = (text: string): LangSplit => {
  const c = countWords(text);
  return { en: c.words, bo: c.tibetanSyllables };
};
const addSplit = (a: LangSplit, b: LangSplit): LangSplit => ({ en: a.en + b.en, bo: a.bo + b.bo });

/**
 * The same charge as `words`, split into non-Tibetan words and Tibetan syllables for the new plans'
 * allowance. Follows legacyWordsForRequest case by case.
 */
export function splitForRequest(task: WordTask, body: Record<string, unknown>): LangSplit {
  if (task === 'content') {
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    const maxLength = typeof body.maxLength === 'number' ? body.maxLength : 0;
    const label = String(body.language ?? 'auto');
    const outputLanguage = label === 'auto' ? detectLanguage(sanitizeForAi(prompt, 2000)) : canonicalLanguage(label);
    const generated: LangSplit = outputLanguage === 'bo' ? { en: 0, bo: Math.ceil(maxLength / 5) } : { en: Math.ceil(maxLength / 6), bo: 0 };
    return addSplit(splitOf(prompt), generated);
  }
  const text = typeof body.text === 'string' ? body.text : '';
  if (task === 'grammar' && isValidSelection(text, body.selection)) {
    const used = snapSelection(text, body.selection);
    const selected = splitOf(text.slice(used.start, used.end));
    const whole = splitOf(text);
    const tenth = { en: Math.ceil(whole.en / SELECTION_CONTEXT_SHARE), bo: Math.ceil(whole.bo / SELECTION_CONTEXT_SHARE) };
    const weight = (s: LangSplit) => s.en + s.bo * TIBETAN_WORD_WEIGHT;
    const pick = weight(selected) >= weight(tenth) ? selected : tenth;
    return weight(pick) > 0 ? pick : whole.bo > 0 ? { en: 0, bo: 1 } : { en: 1, bo: 0 };
  }
  if (task === 'reply') {
    const intent = typeof body.intent === 'string' ? body.intent : '';
    return addSplit(splitOf(text), splitOf(intent));
  }
  const voiceSample =
    task === 'humanize' && body.voice === 'custom' && typeof body.voiceSample === 'string' ? body.voiceSample : '';
  return addSplit(splitOf(text), splitOf(voiceSample));
}

/** The words a request is charged under the old word limits (unchanged; the fair-use hours use it too). */
function legacyWordsForRequest(task: WordTask, body: Record<string, unknown>): { text: string; words: number } {
  if (task === 'content') {
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    // Generated text is charged up front at the requested length (maxLength is in characters):
    // about 6 characters per English word, 5 per Tibetan syllable (× its weight).
    const maxLength = typeof body.maxLength === 'number' ? body.maxLength : 0;
    // The output language is decided the way content.service decides it: "auto" (the default) means
    // the prompt's script, and a named language counts under any alias ("Tibetan", "bod", "BO").
    // Audit 2026-11-17 API-9: only the labels bo/bod/tibetan were matched, so a Tibetan prompt with
    // "auto" was charged Tibetan output at the English rate (about 3.6 times too little).
    const label = String(body.language ?? 'auto');
    const outputLanguage = label === 'auto' ? detectLanguage(sanitizeForAi(prompt, 2000)) : canonicalLanguage(label);
    const generated = outputLanguage === 'bo'
      ? Math.ceil(maxLength / 5) * TIBETAN_WORD_WEIGHT
      : Math.ceil(maxLength / 6);
    return { text: prompt, words: billableWords(prompt) + generated };
  }
  const text = typeof body.text === 'string' ? body.text : '';
  // A ranged grammar check (selection assist) is charged the words of the range it answers for, not
  // the context around it. Two floors: 1 word, and a tenth of the whole text's words, because the
  // model still reads the context: without it a one-word selection in a 5,000-character text would
  // make Premium's daily fair-use cap worth hundreds of times more model calls.
  // Only /check-v2 keeps `selection` in its validated body.
  if (task === 'grammar' && isValidSelection(text, body.selection)) {
    const used = snapSelection(text, body.selection);
    const selected = billableWords(text.slice(used.start, used.end));
    return { text, words: Math.max(1, selected, Math.ceil(billableWords(text) / SELECTION_CONTEXT_SHARE)) };
  }
  // A reply's note on what to say goes to the model with the message (reply.service.ts).
  if (task === 'reply') {
    const intent = typeof body.intent === 'string' ? body.intent : '';
    return { text, words: billableWords(text) + (intent ? billableWords(intent) : 0) };
  }
  // A custom voice sends its sample to the model with the text (humanize.service.ts).
  const voiceSample =
    task === 'humanize' && body.voice === 'custom' && typeof body.voiceSample === 'string' ? body.voiceSample : '';
  return { text, words: billableWords(text) + (voiceSample ? billableWords(voiceSample) : 0) };
}

/** A ranged check is charged at least 1/this of the whole text's words (see wordsForRequest). */
export const SELECTION_CONTEXT_SHARE = 10;

const PERIOD_WORD = { day: 'today', month: 'this month' } as const;

/**
 * True when a grammar request may be answered by the rules alone instead of the model: a whole-text
 * check (not a ranged one), not clarity, from a client that reads `fallback: 'rules'`
 * (`allowRulesFallback: true`). Other clients would show a rules answer as an AI result.
 */
export function acceptsRulesAnswer(body: Record<string, unknown>): boolean {
  return body.allowRulesFallback === true && body.selection === undefined && (body.mode ?? 'grammar') === 'grammar';
}

/** Plain words for a fair-use pause and when AI is back (relative: the server does not know the user's clock). */
export function fairUseMessage(status: FairUseStatus, task: WordTask | 'rules-answer', now = new Date()): string {
  const which = status.cap === '24h' ? '24-hour' : `${status.windowHours}-hour`;
  const head = `You have reached the ${which} fair-use limit for AI. AI is back in about ${untilText(status.resetAt!, now)}.`;
  if (status.mode === 'block') return head;
  if (task === 'rules-answer') return `${head} Until then, grammar checks use rule-based fixes only.`;
  if (task === 'grammar') return `${head} Until then, apps with instant checks still show rule-based fixes.`;
  return `${head} Until then, Rewrite, Translate, Write and Humanize are paused. Grammar checks still work with rule-based fixes.`;
}

/** The fair-use 429. No word counts in it: the caps are not shown to users. */
export function fairUseError(plan: Plan, status: FairUseStatus, task: WordTask, now = new Date()): AppError {
  return new AppError('WORD_LIMIT_REACHED', fairUseMessage(status, task, now), 429, {
    plan,
    scope: 'fair-use',
    resetAt: status.resetAt,
    windowHours: status.windowHours,
    cap: status.cap,
  });
}

export type Refusal =
  | { error: AppError; scope: 'extras' | 'words' | 'fair-use' | 'allowance' }
  /** Over fair use, but this grammar check may be answered by the rules: not charged. */
  | { rulesOnly: FairUseStatus };

/**
 * Why a request is refused with these counts (before its own words), or null if it may run.
 * `rulesAnswerOk`: this is a grammar check the route can answer with the rules alone.
 */
export function refusal(
  plan: Plan,
  limits: PlanLimits,
  counts: UsageCounts,
  isExtra: boolean,
  task: WordTask = isExtra ? 'tone' : 'grammar',
  rulesAnswerOk = false,
  now = new Date(),
  allowance?: { config: AllowanceConfig; split: LangSplit },
): Refusal | null {
  const status = buildWordStatus(plan, limits, counts);
  // The new plans have no separate extras allowance: AI tools draw from the same counters.
  if (!allowance && isExtra && status.extras?.isExceeded) {
    return {
      scope: 'extras',
      error: new AppError(
        'WORD_LIMIT_REACHED',
        `Your plan includes ${status.extras.limit.toLocaleString('en-US')} words ` +
          `a ${status.period} for Rewrite, Translate and Write, and they are used up. Upgrade to keep using them, ` +
          'or try again when it resets. Grammar checks still work.',
        429,
        { plan, scope: 'extras', used: status.extras.used, limit: status.extras.limit, resetAt: status.resetAt },
      ),
    };
  }
  if (limits.words === null && limits.fairUse) {
    const fair = fairUseStatus(limits.fairUse, counts.hours, now);
    if (fair.limited) {
      if (fair.mode === 'rules-only' && task === 'grammar' && rulesAnswerOk) return { rulesOnly: fair };
      return { scope: 'fair-use', error: fairUseError(plan, fair, task, now) };
    }
  }
  if (allowance) {
    const used = exhaustedCounter(allowanceCounters(plan, allowance.config, counts.lang ?? EMPTY_LANG_COUNTS, now), allowance.split);
    if (!used) return null;
    // Starter's counters are in units, which users never see: no numbers in its details.
    const numbers = used.unit === 'units' ? {} : { used: used.used, limit: used.limit, unit: used.unit };
    return {
      scope: 'allowance',
      error: new AppError('WORD_LIMIT_REACHED', exhaustedMessage(used), 429, {
        plan,
        scope: 'allowance',
        counter: used.id,
        language: used.language,
        period: used.period,
        ...numbers,
        resetAt: used.resetAt,
      }),
    };
  }
  if (status.isExceeded) {
    const message =
      `You have used all ${status.limit!.toLocaleString('en-US')} words for ${PERIOD_WORD[status.period]}. ` +
      'Upgrade your plan or try again when it resets.';
    return {
      scope: 'words',
      error: new AppError('WORD_LIMIT_REACHED', message, 429, {
        plan,
        used: status.used,
        limit: status.limit,
        resetAt: status.resetAt,
      }),
    };
  }
  return null;
}

/**
 * TEXT_TOO_LONG_FOR_PLAN (413) if `text` is longer than the plan's characters-per-request, else null.
 * Trimmed: grammar keeps the sent text untrimmed (audit API-1), and edge whitespace is not checked.
 */
export function tooLongForPlan(plan: Plan, limits: PlanLimits, text: string): AppError | null {
  const length = text.trim().length;
  if (limits.maxChars === null || length <= limits.maxChars) return null;
  return new AppError(
    'TEXT_TOO_LONG_FOR_PLAN',
    `Your plan checks up to ${limits.maxChars.toLocaleString('en-US')} characters at a time. ` +
      `This text has ${length.toLocaleString('en-US')}. Shorten it or upgrade your plan.`,
    413,
    { maxChars: limits.maxChars, length, plan },
  );
}

/**
 * Only the plan's characters-per-request limit, for a free route that charges no words
 * (POST /v1/grammar/quick). Must follow `authMiddleware` and `validate`. Fails open like wordQuota
 * if the plan can't be read (the schema's 5,000-character limit still holds).
 */
export function planCharLimit(req: Request, _res: Response, next: NextFunction): void {
  const uid = req.user?.uid;
  if (!uid) return next();
  const text = typeof req.body?.text === 'string' ? (req.body.text as string) : '';
  accessService
    .getAccess(uid)
    .then(
      (access) => tooLongForPlan(access.plan, access.words, text),
      (err: unknown) => {
        logger.error('Failed to read the plan for the character limit, allowing request', { request_id: req.id, uid, err: (err as Error).message });
        return null;
      },
    )
    // next() is called once, outside the lookup's error handler.
    .then((tooLong) => next(tooLong ?? undefined));
}

const AI_FAILED = 'wordQuotaAiFailed';

/**
 * For responses that cannot carry the failure in their status code (an SSE stream has already sent
 * 200 when the model fails): call before ending the response, and its words are refunded like any
 * other failed request (audit 2026-11-17, API-3).
 */
export function markAiFailed(res: Response): void {
  res.locals[AI_FAILED] = true;
}

const RULES_ONLY = 'wordQuotaFairUseRulesOnly';

/** Set by wordQuota when this grammar check is over fair use and must be answered by the rules alone. */
export function fairUseRulesOnly(res: Response): FairUseStatus | undefined {
  return res.locals?.[RULES_ONLY] as FairUseStatus | undefined;
}

export interface WordQuotaOptions {
  /**
   * The route can answer a grammar check with the rules alone (check-v2), so past fair use such a
   * check goes on, uncharged, instead of a 429.
   */
  rulesAnswer?: boolean;
}

/**
 * Whether the new plans' allowance applies to this user: the switch is on, the user is not an
 * unlimited admin or owner, and no admin-set word limit (user override or group) applies.
 */
/** Hash of the task and the request body, so an Idempotency-Key only matches the same request. */
export function bodyFingerprint(task: string, body: unknown): string {
  return createHash('sha256').update(task).update('\u0000').update(JSON.stringify(body ?? null)).digest('base64url').slice(0, 22);
}

export function usesAllowance(access: ResolvedAccess): boolean {
  return newPlansEnabled() && access.source !== 'role' && access.wordsOverridden !== true;
}

export function wordQuota(task: WordTask, options: WordQuotaOptions = {}) {
  return async function wordQuotaMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
    const uid = req.user?.uid;
    if (!uid) return next();

    // A silent retry of an action already charged (same Idempotency-Key, same body, within 2 min)
    // is not charged again. The key is bound to the body, so a changed request is charged, and it is
    // used up here, so one charge covers at most one repeat (utils/idempotency.ts).
    const key = idempotencyKeyOf(req.headers?.[IDEMPOTENCY_HEADER]);
    const chargeId = key ? `${key}:${bodyFingerprint(task, req.body)}` : null;
    if (chargeId && chargeRecord.seen(uid, chargeId)) {
      chargeRecord.refunded(uid, chargeId);
      logger.info('Repeat of a charged request, not charged again', { request_id: req.id, uid, task });
      req.chargedWords = 0;
      return next();
    }

    const { text, words, split } = wordsForRequest(task, req.body ?? {});
    let allowance: { config: AllowanceConfig; split: LangSplit } | undefined;
    // With the switch on, a request that fails open before its plan is known is still counted per language.
    let chargeSplit = false;
    const isExtra = (EXTRA_TASKS as readonly string[]).includes(task);
    const rulesAnswerOk = options.rulesAnswer === true && task === 'grammar' && acceptsRulesAnswer(req.body ?? {});
    let reservation: WordReservation | undefined;
    let chargeAfter = true;
    const quotaStart = Date.now();

    try {
      const access = await accessService.getAccess(uid);
      const limits = access.words;

      const tooLong = tooLongForPlan(access.plan, limits, text);
      if (tooLong) return next(tooLong);

      if (usesAllowance(access)) {
        // Decided before the setting is read: if that read fails, the request still fails open but
        // its words are charged to the language counters afterwards (below).
        chargeSplit = true;
        allowance = { config: await configRepository.getAllowance(), split };
      }

      // Check and charge in one transaction (BE-6): parallel requests see each other's words.
      const refuse = (counts: UsageCounts) => refusal(access.plan, limits, counts, isExtra, task, rulesAnswerOk, new Date(), allowance);
      const result = allowance
        ? await wordUsageRepository.reserve(uid, words, isExtra, refuse, new Date(), split)
        : await wordUsageRepository.reserve(uid, words, isExtra, refuse);
      if ('refused' in result) {
        const refused = result.refused;
        if ('rulesOnly' in refused) {
          // Over fair use: the controller answers with the rules. Nothing charged, nothing to refund.
          logger.info('Fair-use limit reached, rules-only answer', { request_id: req.id, uid, plan: access.plan, task });
          res.locals[RULES_ONLY] = refused.rulesOnly;
          req.chargedWords = 0;
          return next();
        }
        const { error, scope } = refused;
        const label = { extras: 'Extra-tools limit reached', words: 'Word limit reached', 'fair-use': 'Fair-use limit reached', allowance: 'Plan allowance reached' }[scope];
        logger.warn(label, {
          request_id: req.id,
          uid,
          plan: access.plan,
          task,
          details: error.details,
        });
        return next(error);
      }
      reservation = result.reservation;
      if (chargeId && reservation.words > 0) chargeRecord.charged(uid, chargeId);
    } catch (err) {
      logger.error('Failed to check word limit, allowing request', { request_id: req.id, uid, task, err: (err as Error).message });
      if (!reservation && newPlansEnabled()) chargeSplit = true;
      // The transaction timed out but may still commit and charge: don't charge a second time after.
      if ((err as { code?: unknown }).code === 'DATABASE_TIMEOUT') chargeAfter = false;
    }
    // How long the check took (plan lookup + transaction): one stage of the request's latency.
    requestTimings.quota(req.id, Date.now() - quotaStart);

    req.chargedWords = words;
    let settled = false;
    const settle = (failed: boolean): void => {
      if (settled) return;
      settled = true;
      if (reservation) {
        // Already charged by reserve(); a failed request gets its words back.
        if (failed) {
          if (chargeId) chargeRecord.refunded(uid, chargeId);
          wordUsageRepository.release(reservation).catch((err) =>
            logger.error('Failed to refund word usage', { request_id: req.id, uid, words, err: (err as Error).message }),
          );
        }
        return;
      }
      // The check failed open (no reservation): charge successful work afterwards, as before.
      if (!failed && chargeAfter) {
        (chargeSplit
          ? wordUsageRepository.add(uid, words, new Date(), isExtra, split)
          : wordUsageRepository.add(uid, words, new Date(), isExtra)
        ).catch((err) =>
          logger.error('Failed to record word usage', { request_id: req.id, uid, words, err: (err as Error).message }),
        );
      }
    };
    // 'close' follows 'finish', so a request is settled once: refunded if it failed, kept otherwise.
    // A stream that answered 200 and then failed marks itself with markAiFailed (API-3).
    res.on('finish', () => settle(res.statusCode >= 400 || res.locals?.[AI_FAILED] === true));
    // 'close' without 'finish': the client disconnected before the answer was sent. The model call
    // still ran and was paid for, so the words stay charged (BE-3).
    res.on('close', () => {
      if (!res.writableFinished) settle(false);
    });
    next();
  };
}
