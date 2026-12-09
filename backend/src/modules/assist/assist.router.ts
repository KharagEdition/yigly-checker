import { Router, type Request, type Response, type NextFunction } from 'express';
import { assistController } from './assist.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { wordQuota } from '../../middleware/word-quota.middleware';
import { requestLanguage, tibetanActionsEnabled, tibetanNotAvailable } from '../../middleware/action-language.middleware';
import { AppError } from '../../middleware/error.middleware';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { ASSIST_ACTIONS, assistSchema, type AssistAction } from './assist.schema';
import { assistantRunSchema } from './ai-preferences.schema';
import { requirePaidTier } from '../../middleware/tier.middleware';
import { requireActionLanguage } from '../../middleware/action-language.middleware';
import { ASSIST_LABELS, honorificEnabled, honorificNotAvailable, outputLanguageOf } from './assist.service';
import { isTibetan } from '../../utils/language.detector';

const router = Router();

/** 404 for an action that does not exist, before anything else runs. */
function knownAction(req: Request, _res: Response, next: NextFunction): void {
  if (!(ASSIST_ACTIONS as readonly string[]).includes(String(req.params.action))) {
    return next(new AppError('NOT_FOUND', `Unknown action. Use one of: ${ASSIST_ACTIONS.join(', ')}.`, 404));
  }
  next();
}

/** 403 FEATURE_NOT_AVAILABLE for the honorific converter while it is switched off, before anything runs. */
function honorificSwitch(req: Request, _res: Response, next: NextFunction): void {
  if (req.params.action === 'honorific' && !honorificEnabled()) return next(honorificNotAvailable());
  next();
}

/**
 * Tibetan text, or an explanation asked for in Tibetan, is refused while the Tibetan prompts wait
 * for native review (AI_ACTIONS_TIBETAN_ENABLED), before any words are charged.
 */
function tibetanGate(req: Request, _res: Response, next: NextFunction): void {
  const action = req.params.action as AssistAction;
  // The honorific converter has its own switch, and needs Tibetan text.
  if (action === 'honorific') {
    if (!isTibetan(sanitizeForAi((req.body as { text: string }).text, 5000))) {
      return next(new AppError('VALIDATION_ERROR', 'text: the honorific converter needs Tibetan text', 422));
    }
    return next();
  }
  if (tibetanActionsEnabled()) return next();
  const body = req.body as { text: string; language: string; explainIn: string };
  const language = requestLanguage(sanitizeForAi(body.text, 5000), body.language);
  if (language === 'bo' || outputLanguageOf(action, language, body.explainIn) === 'bo') {
    return next(tibetanNotAvailable(ASSIST_LABELS[action]));
  }
  next();
}

/** What this account may use in the More tab, so the apps show only working tiles. */
router.get('/capabilities', authMiddleware, blocklistMiddleware, assistController.capabilities);

/** Our ready list for My assistants (names, icons, descriptions; never our instructions). */
router.get('/presets', authMiddleware, blocklistMiddleware, assistController.presets);

// My assistants (A5, Premium): one of the user's saved assistants, or one of our presets.
// Registered before '/:action' so "run" is never read as an action.
router.post(
  '/run',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(assistantRunSchema),
  requirePaidTier('My assistants'),
  requireActionLanguage('My assistants'),
  wordQuota('assist'),
  assistController.runAssistant,
);

// Every plan; counts against the extra-tools words (words.extras) like Rewrite.
router.post(
  '/:action',
  authMiddleware,
  blocklistMiddleware,
  knownAction,
  honorificSwitch,
  userRateLimiter,
  validate(assistSchema),
  tibetanGate,
  wordQuota('assist'),
  assistController.run,
);

export default router;
