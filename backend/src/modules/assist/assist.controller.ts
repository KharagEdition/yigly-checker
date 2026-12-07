import type { Request, Response, NextFunction } from 'express';
import { assistService } from './assist.service';
import { tibetanActionsEnabled } from '../../middleware/action-language.middleware';
import { honorificEnabled } from './assist.service';
import type { AssistAction, AssistDto } from './assist.schema';

export const assistController = {
  async run(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await assistService.run(req.params.action as AssistAction, req.body as AssistDto, req.id || 'unknown');
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  /**
   * Which More-tab features work for this account now. `honorific` stays false until the honorific
   * converter is approved (AI_HONORIFIC_ENABLED); `customTones` and `assistants` are the Premium features (A4, A5).
   */
  async capabilities(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({
        success: true,
        data: { tibetan: tibetanActionsEnabled(), honorific: honorificEnabled(), customTones: false, assistants: false },
      });
    } catch (err) {
      next(err);
    }
  },
};
