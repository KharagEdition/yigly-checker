import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { contentService } from './content.service';
import type { ContentGenerateDto } from './content.schema';
import { getAiModelInfo } from '../../utils/ai-executor';
import { customerMessage } from '../../utils/ai.error';
import { AppError } from '../../middleware/error.middleware';
import { markAiFailed } from '../../middleware/word-quota.middleware';
import logger from '../../utils/logger';

function sseEvent(res: Response, event: string, data: object): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export const contentController = {
  async generate(req: Request, res: Response, _next: NextFunction): Promise<void> {
    // Set SSE headers before any await — prevents Express from sending default headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx proxy buffering
    res.flushHeaders();

    const sessionId = uuidv4();
    sseEvent(res, 'start', { sessionId });

    const dto = req.body as ContentGenerateDto;
    const uid = req.user?.uid;

    // Get token reservation from middleware if available
    const tokenTracking = req.tokenReservation && uid ? {
      uid,
      reservationId: req.tokenReservation.reservationId,
      dateKey: req.tokenReservation.dateKey,
      estimatedTokens: req.tokenReservation.estimatedTokens,
    } : undefined;

    let fullText = '';
    const startTime = Date.now();

    try {
      for await (const chunk of contentService.generateStream(dto, tokenTracking)) {
        fullText += chunk;
        sseEvent(res, 'chunk', { text: chunk });
      }

      res.locals.safetyOutput = fullText; // the encrypted text store keeps the generated text
      const { model, provider } = getAiModelInfo('content');
      sseEvent(res, 'done', {
        fullText,
        meta: {
          model,
          provider,
          processingTimeMs: Date.now() - startTime,
          characterCount: fullText.length,
        },
      });

      logger.info('Content generation stream completed', {
        sessionId,
        processingTimeMs: Date.now() - startTime,
        outputLength: fullText.length,
      });
    } catch (err) {
      logger.error('Content generation stream error', {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      });
      // AppError messages are written for users; anything else may carry internal detail.
      const code = err instanceof AppError ? err.code : 'AI_PROVIDER_ERROR';
      const message = err instanceof AppError ? err.message : customerMessage('AI_PROVIDER_ERROR');
      // The stream already answered 200, so wordQuota can't see the failure in the status code:
      // mark it, and the words charged for this request are refunded (audit 2026-11-17, API-3).
      markAiFailed(res);
      sseEvent(res, 'error', { code, message });
    } finally {
      res.end();
    }
  },
};
