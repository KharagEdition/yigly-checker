import type { Request, Response, NextFunction } from 'express';
import { grammarService } from './grammar.service';
import type { GrammarCheckDto } from './grammar.schema';

export const grammarController = {
  async check(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await grammarService.check(req.body as GrammarCheckDto);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
