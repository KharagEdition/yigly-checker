import type { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';
import type { LoginDto, RefreshDto } from './auth.schema';
import { requestContext } from '../../safety/request-context';

export const authController = {
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.login(req.body as LoginDto, { context: requestContext(req), requestId: req.id ?? null });
      res.locals.safetyUid = result.user.uid; // the safety.requests row of this call gets the uid
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.refresh(req.body as RefreshDto);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Refresh tokens stop working on every device; access tokens expire within JWT_ACCESS_EXPIRY.
      await authService.logout(req.user!.uid);
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  },
};
