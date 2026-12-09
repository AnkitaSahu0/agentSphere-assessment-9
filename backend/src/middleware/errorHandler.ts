import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
        requestId: req.requestId,
      },
    });
  }

  const statusCode = Number(err?.statusCode || err?.status || 500);
  const safeMessage =
    statusCode >= 500
      ? 'An internal server error occurred. Please reference the requestId if contacting support.'
      : err?.message || 'Request failed';

  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    console.error(
      JSON.stringify({
        level: 'error',
        requestId: req.requestId,
        error: err?.message,
        stack: err?.stack,
      })
    );
  }

  return res.status(statusCode).json({
    error: {
      code: err?.code || (statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
      message: safeMessage,
      requestId: req.requestId,
    },
  });
}
