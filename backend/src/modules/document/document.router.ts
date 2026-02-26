/**
 * Document routes — authenticated CRUD for the current user's documents.
 *
 *   GET    /v1/documents          — list all documents (newest first)
 *   GET    /v1/documents/:id      — get a single document
 *   POST   /v1/documents          — create a new document
 *   PATCH  /v1/documents/:id      — update title and/or content
 *   DELETE /v1/documents/:id      — permanently delete a document
 *   POST   /v1/documents/:id/corrections — increment the correction counter
 */
import { Router } from 'express';
import { documentController } from './document.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { createDocumentSchema, incrementCorrectionsSchema, updateDocumentSchema } from './document.schema';

const router = Router();

// All document routes require authentication
router.use(authMiddleware, blocklistMiddleware, userRateLimiter);

router.get('/', documentController.list);
router.get('/:id', documentController.get);
router.post('/', validate(createDocumentSchema), documentController.create);
router.patch('/:id', validate(updateDocumentSchema), documentController.update);
router.delete('/:id', documentController.delete);
router.post('/:id/corrections', validate(incrementCorrectionsSchema), documentController.incrementCorrections);

export default router;
