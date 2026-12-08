import cors from 'cors';
import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { AppError } from './errorHandler.ts';

const isTestEnv =
  process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

export function createHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: false,
    frameguard: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
}

export function createCorsMiddleware() {
  const configuredAppUrl = process.env.APP_URL?.trim();
  return cors((req, callback) => {
    const rawOrigin = req.headers.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (!origin) {
      callback(null, { origin: true, credentials: true });
      return;
    }

    const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
    const requestHost = Array.isArray(rawHost) ? rawHost[0] : rawHost;
    let sameHost = false;
    try {
      sameHost = Boolean(requestHost && new URL(origin).host === requestHost);
    } catch {
      sameHost = false;
    }

    const allowed =
      sameHost ||
      Boolean(configuredAppUrl && origin === configuredAppUrl) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
      /^https:\/\/[a-z0-9.-]+\.(run\.app|onrender\.com|up\.railway\.app|fly\.dev)$/i.test(
        origin
      );

    if (allowed) {
      callback(null, {
        origin: true,
        credentials: true,
        methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'X-Requested-With', 'Authorization'],
      });
      return;
    }

    callback(new AppError(403, 'CORS_DENIED', 'Origin not allowed'));
  });
}

export function csrfOriginGuard(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (!mutating || isTestEnv) {
    next();
    return;
  }

  // Require explicit XMLHttpRequest header on browser-triggered API mutations
  const requestedWith = req.get('x-requested-with');
  if (requestedWith !== 'XMLHttpRequest') {
    next(
      new AppError(
        403,
        'CSRF_HEADER_REQUIRED',
        'Missing required X-Requested-With security header'
      )
    );
    return;
  }

  const origin = req.get('origin');
  if (origin) {
    const host = req.get('x-forwarded-host') || req.get('host');
    const configuredUrl = process.env.APP_URL?.trim();
    try {
      const originHost = new URL(origin).host;
      const matchesHost = host && originHost === host;
      const matchesAppUrl =
        configuredUrl && new URL(configuredUrl).host === originHost;
      if (!matchesHost && !matchesAppUrl) {
        next(
          new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Request origin mismatch')
        );
        return;
      }
    } catch {
      next(new AppError(403, 'CSRF_INVALID_ORIGIN', 'Invalid origin header'));
      return;
    }
  }

  next();
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 500 : 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please wait a few minutes.',
    },
  },
});

export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 500 : 30,
  standardHeaders: true,
  legacyHeaders: false,
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isTestEnv ? 1000 : 240,
  standardHeaders: true,
  legacyHeaders: false,
});
