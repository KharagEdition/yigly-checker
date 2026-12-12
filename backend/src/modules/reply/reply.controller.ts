import type { Request, Response, NextFunction } from 'express';
import { replyService } from './reply.service';
import type { ReplyDto } from './reply.schema';
import { answerAsStream, wantsStream } from '../../utils/sse-answer';

export const replyController = {
  async reply(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Opt-in streaming (AI_STREAMING_ENABLED and `Accept: text/event-stream`); JSON otherwise, as before.
      if (wantsStream(req)) {
        await answerAsStream(req, res, (out) => replyService.replyStream(req.body as ReplyDto, req.id || 'unknown', out));
        return;
      }
      const result = await replyService.reply(req.body as ReplyDto, req.id || 'unknown');
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
