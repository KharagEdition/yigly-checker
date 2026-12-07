import type { Request, Response, NextFunction } from 'express';
import { replyService } from './reply.service';
import type { ReplyDto } from './reply.schema';

export const replyController = {
  async reply(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await replyService.reply(req.body as ReplyDto, req.id || 'unknown');
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
