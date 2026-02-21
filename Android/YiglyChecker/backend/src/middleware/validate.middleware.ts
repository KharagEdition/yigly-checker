import type { Request, Response, NextFunction } from 'express';
import type { ZodSchema } from 'zod';
import { ZodError } from 'zod';
import { AppError } from './error.middleware';

/**
 * Creates a validation middleware from a Zod schema.
 * Validates req.body and attaches the parsed/typed data back to req.body.
 */
export function validate<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const formatted = formatZodError(result.error);
      return next(new AppError('VALIDATION_ERROR', formatted, 422));
    }

    req.body = result.data;
    next();
  };
}

function formatZodError(error: ZodError): string {
  return error.errors
    .map((e) => `${e.path.join('.')}: ${e.message}`)
    .join(', ');
}
