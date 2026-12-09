/**
 * Documents: richContent is accepted, saved, and left out of the list.
 */

const mockList = jest.fn();
const mockCreate = jest.fn();

jest.mock('../../src/repositories/document.repository', () => ({
  documentRepository: {
    list: (...a: unknown[]) => mockList(...a),
    create: (...a: unknown[]) => mockCreate(...a),
  },
}));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import type { Request, Response } from 'express';
import { createDocumentSchema, updateDocumentSchema } from '../../src/modules/document/document.schema';
import { documentController } from '../../src/modules/document/document.controller';

function res() {
  const r = { status: jest.fn(), json: jest.fn() };
  r.status.mockReturnValue(r);
  return r as unknown as Response & { status: jest.Mock; json: jest.Mock };
}

describe('document schemas', () => {
  it('accepts richContent on create and update', () => {
    expect(createDocumentSchema.parse({ title: 'A', content: 'x', richContent: '{"type":"doc"}' }).richContent).toBe('{"type":"doc"}');
    expect(updateDocumentSchema.safeParse({ richContent: '{}' }).success).toBe(true);
  });

  it('still needs at least one field on update', () => {
    expect(updateDocumentSchema.safeParse({}).success).toBe(false);
  });
});

describe('documentController', () => {
  beforeEach(() => {
    mockList.mockReset();
    mockCreate.mockReset();
  });

  it('list returns what the repository lists (the repository leaves out richContent)', async () => {
    mockList.mockResolvedValue([{ id: 'd1', title: 'A', content: 'x' }]);
    const r = res();
    await documentController.list({ user: { uid: 'u1' } } as unknown as Request, r, jest.fn());
    expect(mockList).toHaveBeenCalledWith('u1');
    expect(r.json).toHaveBeenCalledWith({ success: true, data: { documents: [{ id: 'd1', title: 'A', content: 'x' }] } });
  });

  it('create saves richContent when given', async () => {
    mockCreate.mockImplementation(async (_uid, d) => ({ id: 'd1', ...d }));
    const r = res();
    const body = { title: 'A', content: 'x', richContent: '{"type":"doc"}' };
    await documentController.create({ user: { uid: 'u1' }, body } as unknown as Request, r, jest.fn());
    expect(mockCreate).toHaveBeenCalledWith('u1', expect.objectContaining({ richContent: '{"type":"doc"}', preview: 'x' }));
  });
});
