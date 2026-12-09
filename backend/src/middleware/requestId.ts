import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

export const metricsCounter = {
  totalRequests: 0,
  errorResponses: 0,
  executionsStarted: 0,
};

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const reqId = incoming && incoming.length <= 64 ? incoming : `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const started = Date.now();
  metricsCounter.totalRequests += 1;

  res.on('finish', () => {
    if (res.statusCode >= 500) metricsCounter.errorResponses += 1;
    if (process.env.NODE_ENV !== 'test') {
      const logEntry = {
        level: res.statusCode >= 500 ? 'error' : 'info',
        requestId: reqId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - started,
        tenantId: (req as any).auth?.tenantId || null,
      };
      console.log(JSON.stringify(logEntry));
    }
  });

  next();
}
