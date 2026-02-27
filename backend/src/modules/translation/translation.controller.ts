import type { Request, Response, NextFunction } from 'express';
import { translationService } from './translation.service';
import type { TranslationDto } from './translation.schema';

export const translationController = {
  async translate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const result = await translationService.translate(req.body as TranslationDto, requestId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
