import type { Request, Response, NextFunction } from 'express';
import { toneService } from './tone.service';
import type { ToneAdjustDto } from './tone.schema';
import { answerAsStream, wantsStream } from '../../utils/sse-answer';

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

      // Opt-in streaming (AI_STREAMING_ENABLED and `Accept: text/event-stream`); JSON otherwise, as before.
      if (wantsStream(req)) {
        await answerAsStream(req, res, (out) => toneService.adjustStream(req.body as ToneAdjustDto, requestId, tokenTracking, out));
        return;
      }
      const result = await toneService.adjust(req.body as ToneAdjustDto, requestId, tokenTracking);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
