import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { serviceCounters } from '../../db/schema.ts';
import { joinQueueSchema } from '../../shared/validators.ts';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { validateBody } from '../middleware/validate.ts';
import {
  advanceCounterQueue,
  cancelQueueToken,
  issueQueueToken,
  listCountersWithWait,
  listUserQueueTokens,
} from '../services/queueService.ts';

export const queueRouter = Router();

queueRouter.get('/queue/counters', async (_req, res, next) => {
  try {
    const counters = await listCountersWithWait();
    res.json({ counters });
  } catch (err) {
    next(err);
  }
});

queueRouter.get(
  '/queue/tokens/mine',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const tokens = await listUserQueueTokens(req.user!.id);
      res.json({ tokens });
    } catch (err) {
      next(err);
    }
  }
);

queueRouter.post(
  '/queue/tokens',
  requireAuth,
  validateBody(joinQueueSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const token = await issueQueueToken({
        counterId: req.body.counterId,
        userId: req.user!.id,
        purpose: req.body.purpose,
      });
      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  }
);

queueRouter.post(
  '/queue/tokens/:id/cancel',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const isPrivileged =
        req.user!.role === 'department_manager' ||
        req.user!.role === 'administrator';
      const token = await cancelQueueToken(
        String(req.params.id),
        req.user!.id,
        isPrivileged
      );
      res.json({ token });
    } catch (err) {
      next(err);
    }
  }
);

queueRouter.post(
  '/queue/counters/:id/next',
  requireAuth,
  requireRole(['department_manager', 'administrator']),
  async (req, res, next) => {
    try {
      const result = await advanceCounterQueue(String(req.params.id));
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

queueRouter.patch(
  '/queue/counters/:id/status',
  requireAuth,
  requireRole(['department_manager', 'administrator']),
  async (req, res, next) => {
    try {
      const status = String(req.body?.status || '');
      if (!['open', 'paused', 'closed'].includes(status)) {
        throw new AppError(400, 'INVALID_STATUS', 'Status must be open, paused, or closed.');
      }
      const updated = await db
        .update(serviceCounters)
        .set({ status })
        .where(eq(serviceCounters.id, String(req.params.id)))
        .returning();
      if (!updated[0]) {
        throw new AppError(404, 'COUNTER_NOT_FOUND', 'Service counter not found.');
      }
      res.json({ counter: updated[0] });
    } catch (err) {
      next(err);
    }
  }
);
