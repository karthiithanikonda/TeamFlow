import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Prisma } from '../generated/prisma/client.js';
import { AppError } from '../utils/errors.js';

export const routeNotFound: RequestHandler = () => {
  throw new AppError(404, 'ROUTE_NOT_FOUND', 'This API address does not exist.');
};

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (error instanceof z.ZodError) {
    const details = error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
    return new AppError(400, 'VALIDATION_FAILED', details[0]?.message ?? 'Check the information you entered.', details);
  }
  if (error instanceof multer.MulterError) {
    return error.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, 'FILE_TOO_LARGE', `Files can be up to ${env.MAX_UPLOAD_MB} MB.`)
      : new AppError(400, 'BAD_UPLOAD', 'The upload could not be read.');
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return new AppError(409, 'ALREADY_EXISTS', 'A record with these details already exists.');
    if (error.code === 'P2003') return new AppError(409, 'RELATED_RECORD', 'A related record is missing or belongs somewhere else.');
    if (error.code === 'P2025') return new AppError(404, 'NOT_FOUND', 'Record was not found.');
  }
  if (error instanceof SyntaxError && 'body' in error) return new AppError(400, 'BAD_JSON', 'The request body is not valid JSON.');
  return null;
}

/** Single place that turns errors into responses. Unknown errors are logged in full and answered with no detail. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express recognises error handlers by their four parameters
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const known = toAppError(error);
  if (!known) {
    logger.error({ err: error, method: req.method, path: req.path }, 'Unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } });
    return;
  }
  res.status(known.status).json({ error: { code: known.code, message: known.message, details: known.details } });
};
