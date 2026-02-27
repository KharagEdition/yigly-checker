import type { Request, Response, NextFunction } from 'express';
import { grammarService } from './grammar.service';
import type { GrammarCheckDto } from './grammar.schema';

export const grammarController = {
  async check(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestId = (req as Request & { id?: string }).id || 'unknown';
      const result = await grammarService.check(req.body as GrammarCheckDto, requestId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
