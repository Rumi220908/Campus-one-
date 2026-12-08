import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { beverageCatalog, rewardConfig } from '../../db/schema.ts';
import {
  redeemBeverageSchema,
  reversePointsSchema,
  updateRewardConfigSchema,
  vendingConsumeSchema,
} from '../../shared/validators.ts';
import {
  AuthenticatedRequest,
  buildAuthUser,
  requireAuth,
  requireRole,
} from '../middleware/auth.ts';
import { authRateLimiter } from '../middleware/security.ts';
import { validateBody } from '../middleware/validate.ts';
import {
  consumeVoucherAtTerminal,
  getOptInLeaderboard,
  getRewardConfigRow,
  getUserRewardSummary,
  redeemBeverage,
  reverseUserPoints,
} from '../services/rewardService.ts';

export const rewardsRouter = Router();

rewardsRouter.get('/rewards/catalog', async (_req, res, next) => {
  try {
    const [catalog, config] = await Promise.all([
      db.select().from(beverageCatalog).where(eq(beverageCatalog.isActive, true)),
      getRewardConfigRow(),
    ]);
    res.json({ catalog, config });
  } catch (err) {
    next(err);
  }
});

rewardsRouter.get(
  '/rewards/summary',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const summary = await getUserRewardSummary(req.user!.id);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  }
);

rewardsRouter.post(
  '/rewards/redeem',
  requireAuth,
  validateBody(redeemBeverageSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await redeemBeverage({
        userId: req.user!.id,
        beverageId: req.body.beverageId,
      });
      const updatedUser = await buildAuthUser(req.user!.id);
      res.status(201).json({ ...result, user: updatedUser });
    } catch (err) {
      next(err);
    }
  }
);

rewardsRouter.get('/rewards/leaderboard', requireAuth, async (_req, res, next) => {
  try {
    const entries = await getOptInLeaderboard();
    res.json({ leaderboard: entries });
  } catch (err) {
    next(err);
  }
});

// Vending Machine Simulator integration endpoint (single-use atomic voucher consumption)
rewardsRouter.post(
  '/vending/validate-consume',
  authRateLimiter,
  validateBody(vendingConsumeSchema),
  async (req, res, next) => {
    try {
      const result = await consumeVoucherAtTerminal(req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

rewardsRouter.post(
  '/admin/rewards/reverse',
  requireAuth,
  requireRole(['administrator']),
  validateBody(reversePointsSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const entry = await reverseUserPoints({
        adminId: req.user!.id,
        ...req.body,
      });
      res.status(201).json({ entry });
    } catch (err) {
      next(err);
    }
  }
);

rewardsRouter.patch(
  '/admin/rewards/config',
  requireAuth,
  requireRole(['administrator']),
  validateBody(updateRewardConfigSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await db
        .update(rewardConfig)
        .set({
          ...req.body,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(rewardConfig.id, 1))
        .returning();
      res.json({ config: updated[0] });
    } catch (err) {
      next(err);
    }
  }
);
