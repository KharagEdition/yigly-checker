import type { Request, Response, NextFunction } from 'express';
import { toneService } from './tone.service';
import type { ToneAdjustDto } from './tone.schema';

export const toneController = {
  async adjust(req: Request, res: Response, next: NextFunction): Promise<void> {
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

      const result = await toneService.adjust(req.body as ToneAdjustDto, requestId, tokenTracking);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
