import type { Request, Response, NextFunction } from 'express';
import { grammarV2Service } from './grammar-v2.service';
import { quickService } from './quick.service';
import type { GrammarCheckDto, GrammarCheckV2Dto } from './grammar.schema';
import { AppError } from '../../middleware/error.middleware';
import { markAiFailed } from '../../middleware/word-quota.middleware';
import logger from '../../utils/logger';

/**
 * The AI could not answer (provider down, timeout, quota, auth): every AI_* error. A whole-text check
 * then gets the rules-only answer instead of an error, marked `fallback: 'rules'`, and its words are
 * refunded (markAiFailed). A ranged check (selection assist) keeps its error: the rules cannot
 * restrict to a range the same way, and a Premium feature should say it failed.
 */
export function isAiFailure(err: unknown): boolean {
  return err instanceof AppError && err.code.startsWith('AI_');
}

export const grammarV2Controller = {
  async analyze(req: Request, res: Response, next: NextFunction): Promise<void> {
    const requestId = (req as Request & { id?: string }).id || 'unknown';
    const body = req.body as GrammarCheckV2Dto;
    try {
      const uid = req.user?.uid;

      const tokenTracking = req.tokenReservation && uid ? {
        uid,
        reservationId: req.tokenReservation.reservationId,
        dateKey: req.tokenReservation.dateKey,
        estimatedTokens: req.tokenReservation.estimatedTokens,
      } : undefined;

      const result = await grammarV2Service.analyze(body, requestId, tokenTracking, uid);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      if (!isAiFailure(err) || body.selection) return next(err);
      try {
        const rules = await quickService.check(body.text, requestId);
        logger.warn('Grammar check answered by rules: AI failed', { request_id: requestId, code: (err as AppError).code });
        markAiFailed(res);
        res.status(200).json({ success: true, data: { ...rules, fallback: 'rules' } });
      } catch {
        next(err);
      }
    }
  },

  /** `POST /v1/grammar/quick`: the rules only, free (no words charged), for the clients' instant check. */
  async quick(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const result = await quickService.check((req.body as GrammarCheckDto).text, requestId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
