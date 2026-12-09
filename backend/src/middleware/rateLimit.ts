import { NextFunction, Request, Response } from 'express';
import { getCache } from '../db/redis';

export function rateLimit(opts: { windowSeconds: number; maxRequests: number; keyPrefix: string }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === 'test') return next();
    try {
      const cache = getCache();
      const identity = req.auth?.tenantId || req.ip || 'anon';
      const key = `rl:${opts.keyPrefix}:${identity}`;
      const count = await cache.incrWindow(key, opts.windowSeconds);
      res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, opts.maxRequests - count)));
      if (count > opts.maxRequests) {
        return res.status(429).json({
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Too many requests in the current window. Please retry shortly.',
            requestId: req.requestId,
          },
        });
      }
      next();
    } catch {
      next();
    }
  };
}
