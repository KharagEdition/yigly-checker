import type { Request, Response, NextFunction } from 'express';
import { grammarV2Service } from './grammar-v2.service';
import type { GrammarCheckV2Dto } from './grammar.schema';

export const grammarV2Controller = {
  async analyze(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const uid = req.user?.uid;

      const tokenTracking = req.tokenReservation && uid ? {
        uid,
        reservationId: req.tokenReservation.reservationId,
        dateKey: req.tokenReservation.dateKey,
        estimatedTokens: req.tokenReservation.estimatedTokens,
      } : undefined;

      const result = await grammarV2Service.analyze(req.body as GrammarCheckV2Dto, requestId, tokenTracking, uid);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
