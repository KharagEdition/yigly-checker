import type { Request, Response, NextFunction } from 'express';
import { translationService } from './translation.service';
import type { TranslationDto } from './translation.schema';

export const translationController = {
  async translate(req: Request, res: Response, next: NextFunction): Promise<void> {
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

      const result = await translationService.translate(req.body as TranslationDto, requestId, tokenTracking, uid);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
