import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { contentService } from './content.service';
import type { ContentGenerateDto } from './content.schema';
import { getAiModelInfo } from '../../utils/ai-executor';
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
      const message = err instanceof Error ? err.message : 'Generation failed';
      logger.error('Content generation stream error', { sessionId, error: message });
      sseEvent(res, 'error', { message });
    } finally {
      res.end();
    }
  },
};
