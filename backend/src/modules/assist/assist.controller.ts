import type { Request, Response, NextFunction } from 'express';
import { assistService } from './assist.service';
import { tibetanActionsEnabled } from '../../middleware/action-language.middleware';
import { honorificEnabled } from './assist.service';
import { customService } from './custom.service';
import { accessService } from '../../services/access.service';
import { PRESETS, publicPreset } from '../../domain/ai-preferences';
import type { AssistantRunDto } from './ai-preferences.schema';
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

  presets(_req: Request, res: Response): void {
    res.status(200).json({ success: true, data: PRESETS.map(publicPreset) });
  },

  async runAssistant(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await customService.runAssistant(req.user!.uid, req.body as AssistantRunDto, req.id || 'unknown');
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  /**
   * Which More-tab features work for this account now. `honorific` stays false until the honorific
   * converter is approved (AI_HONORIFIC_ENABLED); `customTones` and `assistants` are the Premium features (A4, A5).
   */
  async capabilities(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Fails closed: a failed plan lookup reads as free (accessService falls back to the default tier).
      const premium = (await accessService.getAccess(req.user!.uid)).tier === 'paid';
      res.status(200).json({
        success: true,
        data: { tibetan: tibetanActionsEnabled(), honorific: honorificEnabled(), customTones: premium, assistants: premium },
      });
    } catch (err) {
      next(err);
    }
  },
};
