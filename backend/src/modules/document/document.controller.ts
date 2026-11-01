import type { Request, Response, NextFunction } from 'express';
import { documentRepository } from '../../repositories/document.repository';
import type { CreateDocumentDto, IncrementCorrectionsDto, UpdateDocumentDto } from './document.schema';

export const documentController = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      // The list leaves out richContent (it can be large); GET /:id returns it.
      const documents = (await documentRepository.getAll(uid)).map(({ richContent: _rich, ...doc }) => doc);
      res.status(200).json({ success: true, data: { documents } });
    } catch (err) {
      next(err);
    }
  },

  async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { id } = req.params;
      const document = await documentRepository.getById(uid, id as string);
      res.status(200).json({ success: true, data: { document } });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { title, content, richContent } = req.body as CreateDocumentDto;
      const document = await documentRepository.create(uid, {
        title,
        content,
        ...(richContent !== undefined ? { richContent } : {}),
        preview: content.slice(0, 100),
        lastEdited: Date.now(),
        corrections: 0,
        userId: uid,
      });
      res.status(201).json({ success: true, data: { document } });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { id } = req.params;
      const dto = req.body as UpdateDocumentDto;
      await documentRepository.update(uid, id as string, dto);
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  },

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { id } = req.params;
      await documentRepository.delete(uid, id as string);
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  },

  async incrementCorrections(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      const { id } = req.params;
      const { count } = req.body as IncrementCorrectionsDto;
      await documentRepository.incrementCorrections(uid, id as string, count);
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  },
};
