/**
 * Free try — public, sign-in-free versions of grammar, translation and tone for
 * the website's tool pages. Bounded three ways so AI cost stays predictable:
 *   - short text only (TRY_MAX_CHARS),
 *   - a few calls per visitor per day (TRY_DAILY_LIMIT_PER_IP),
 *   - a site-wide daily ceiling (TRY_DAILY_GLOBAL_LIMIT).
 * Responses are trimmed to what the tool pages show.
 */
import { Router, type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { validate } from '../../middleware/validate.middleware';
import { AppError } from '../../middleware/error.middleware';
import { SharedCounterStore, sharedCounter } from '../../utils/shared-counter';
import { grammarService } from '../grammar/grammar.service';
import { beginRulesVsAi } from '../grammar/rules-vs-ai.capture';
import { translationService } from '../translation/translation.service';
import { toneService } from '../tone/tone.service';
import {
  tryGrammarSchema,
  tryTranslateSchema,
  tryToneSchema,
  type TryGrammarDto,
  type TryTranslateDto,
  type TryToneDto,
} from './try.schema';

const DAY_MS = 24 * 60 * 60 * 1000;
const perIpLimit = parseInt(env.TRY_DAILY_LIMIT_PER_IP, 10);
const globalLimit = parseInt(env.TRY_DAILY_GLOBAL_LIMIT, 10);

const LIMIT_MESSAGE = 'You have used today’s free checks. Sign in to keep going — the Free plan has a daily allowance.';

/**
 * Both caps count in Redis when it is connected, so a restart or deploy doesn't hand out a fresh
 * set of free checks; in memory otherwise (utils/shared-counter.ts; security audit 2026-11-04, BE-25).
 */

/** Per visitor (IP), per 24 hours. */
const perIpLimiter = rateLimit({
  windowMs: DAY_MS,
  max: perIpLimit,
  store: new SharedCounterStore('try-ip'),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { code: 'FREE_TRY_LIMIT', message: LIMIT_MESSAGE, statusCode: 429 } },
});

/** Tests only: forget the in-memory counts (Redis is never connected in unit tests). */
export function resetFreeTryCounter(): void {
  sharedCounter.clearMemory();
}

/** Site-wide ceiling per UTC day, so a traffic spike can't run up the AI bill. */
async function globalCap(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const { count } = await sharedCounter.increment(`try-global:${today}`, DAY_MS);
  if (count > globalLimit) {
    return next(
      new AppError('FREE_TRY_BUSY', 'Free checks are busy today. Sign in to keep going — it’s free.', 429),
    );
  }
  next();
}

function requestId(req: Request): string {
  return (req as Request & { id?: string }).id || 'unknown';
}

const router = Router();

// Validation runs first so malformed requests don't use up a visitor's free checks.
router.post('/grammar', validate(tryGrammarSchema), perIpLimiter, globalCap, async (req, res, next) => {
  try {
    const dto = req.body as TryGrammarDto;
    const observe = beginRulesVsAi(req, res, dto.text, { endpoint: 'try_grammar' });
    const r = await grammarService.check({ text: dto.text, language: dto.language }, requestId(req), undefined, undefined, observe);
    res.locals.aiMeta = r.meta; // model/provider for the analytics event and feedback
    res.json({
      success: true,
      data: {
        original: r.original,
        corrected: r.corrected,
        language: r.language,
        corrections: r.corrections.map((c) => ({
          type: c.error_type,
          original: c.original,
          replacement: c.replacement,
          start: c.start_index,
          end: c.end_index,
          explanation: c.explanation,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/translate', validate(tryTranslateSchema), perIpLimiter, globalCap, async (req, res, next) => {
  try {
    const dto = req.body as TryTranslateDto;
    const r = await translationService.translate(dto, requestId(req));
    res.locals.aiMeta = r.meta; // model/provider for the analytics event and feedback
    res.json({
      success: true,
      data: { original: r.original, translated: r.translated, sourceLang: r.sourceLang, targetLang: r.targetLang },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/tone', validate(tryToneSchema), perIpLimiter, globalCap, async (req, res, next) => {
  try {
    const dto = req.body as TryToneDto;
    const r = await toneService.adjust({ text: dto.text, tone: dto.tone, language: 'auto', variations: 2 }, requestId(req));
    res.locals.aiMeta = r.meta; // model/provider for the analytics event and feedback
    res.json({ success: true, data: { original: r.original, tone: r.tone, language: r.language, variations: r.variations } });
  } catch (err) {
    next(err);
  }
});

export default router;
