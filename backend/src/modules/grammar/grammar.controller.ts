import type { Request, Response, NextFunction } from 'express';
import { grammarService } from './grammar.service';
import type { GrammarCheckDto } from './grammar.schema';
import { beginRulesVsAi } from './rules-vs-ai.capture';

export const grammarController = {
  async check(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const uid = req.user?.uid;

      // Get token reservation from middleware if available
      const tokenTracking = req.tokenReservation && uid ? {
        uid,
        reservationId: req.tokenReservation.reservationId,
        dateKey: req.tokenReservation.dateKey,
        estimatedTokens: req.tokenReservation.estimatedTokens,
      } : undefined;

      const dto = req.body as GrammarCheckDto;
      // Rules vs AI: the rules run on the same text beside the model; never awaited here.
      const observe = beginRulesVsAi(req, res, dto.text, { endpoint: 'grammar', mode: dto.mode });
      const result = await grammarService.check(dto, requestId, tokenTracking, uid, observe);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
