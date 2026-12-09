import type { Request, Response, NextFunction } from 'express';
import { humanizeService } from './humanize.service';
import type { HumanizeDto } from './humanize.schema';

export const humanizeController = {
  async humanize(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const uid = req.user?.uid;

      const tokenTracking = req.tokenReservation && uid ? {
        uid,
        reservationId: req.tokenReservation.reservationId,
        dateKey: req.tokenReservation.dateKey,
        estimatedTokens: req.tokenReservation.estimatedTokens,
      } : undefined;

      const result = await humanizeService.humanize(req.body as HumanizeDto, requestId, tokenTracking);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
