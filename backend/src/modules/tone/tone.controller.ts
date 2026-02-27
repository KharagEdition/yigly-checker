import type { Request, Response, NextFunction } from 'express';
import { toneService } from './tone.service';
import type { ToneAdjustDto } from './tone.schema';

export const toneController = {
  async adjust(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const result = await toneService.adjust(req.body as ToneAdjustDto, requestId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
