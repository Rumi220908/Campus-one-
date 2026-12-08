import { desc, eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { auditLogs, pointsLedger, users } from '../../db/schema.ts';
import { adminUpdateUserSchema } from '../../shared/validators.ts';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { validateBody } from '../middleware/validate.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole(['administrator']));

adminRouter.get('/admin/users', async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        campusIdNumber: users.campusIdNumber,
        reliabilityScore: users.reliabilityScore,
        dailyReportLimitOverride: users.dailyReportLimitOverride,
        isActive: users.isActive,
        isDemo: users.isDemo,
        createdAt: users.createdAt,
        pointsBalance: sql<number>`coalesce(sum(${pointsLedger.delta}), 0)::int`,
      })
      .from(users)
      .leftJoin(pointsLedger, eq(users.id, pointsLedger.userId))
      .groupBy(users.id)
      .orderBy(users.fullName);

    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/admin/users/:id',
  validateBody(adminUpdateUserSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const targetId = String(req.params.id);
      if (targetId === req.user!.id && req.body.isActive === false) {
        throw new AppError(400, 'CANNOT_DISABLE_SELF', 'You cannot deactivate your own admin account.');
      }

      const updated = await db
        .update(users)
        .set({
          ...(req.body.role ? { role: req.body.role } : {}),
          ...(typeof req.body.isActive === 'boolean' ? { isActive: req.body.isActive } : {}),
          ...(req.body.dailyReportLimitOverride !== undefined
            ? { dailyReportLimitOverride: req.body.dailyReportLimitOverride }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, targetId))
        .returning();

      const updatedUser = updated[0];
      if (!updatedUser) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      await db.insert(auditLogs).values({
        actorId: req.user!.id,
        action: 'ADMIN_UPDATE_USER',
        entityType: 'user',
        entityId: targetId,
        metadataJson: req.body,
      });

      res.json({
        user: {
          id: updatedUser.id,
          email: updatedUser.email,
          fullName: updatedUser.fullName,
          role: updatedUser.role,
          isActive: updatedUser.isActive,
          dailyReportLimitOverride: updatedUser.dailyReportLimitOverride,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/admin/audit-logs', async (_req, res, next) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
