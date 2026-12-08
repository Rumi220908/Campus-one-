import cookieParser from 'cookie-parser';
import { sql } from 'drizzle-orm';
import express from 'express';
import { db, getDbMode } from '../db/index.ts';
import { errorHandler } from './middleware/errorHandler.ts';
import {
  apiRateLimiter,
  createCorsMiddleware,
  createHelmetMiddleware,
  csrfOriginGuard,
} from './middleware/security.ts';
import { adminRouter } from './routes/admin.routes.ts';
import { authRouter } from './routes/auth.routes.ts';
import { blindspotRouter } from './routes/blindspot.routes.ts';
import { fixtraceRouter } from './routes/fixtrace.routes.ts';
import { queueRouter } from './routes/queue.routes.ts';
import { rewardsRouter } from './routes/rewards.routes.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware());
  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));
  app.use('/api', apiRateLimiter);
  app.use('/api', csrfOriginGuard);

  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({
        ok: true,
        db: 'connected',
        mode: getDbMode(),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        ok: false,
        db: 'unavailable',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.use('/api', authRouter);
  app.use('/api', fixtraceRouter);
  app.use('/api', rewardsRouter);
  app.use('/api', blindspotRouter);
  app.use('/api', queueRouter);
  app.use('/api', adminRouter);

  app.use(errorHandler);
  return app;
}
