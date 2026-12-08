import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import multer from 'multer';
import { db } from '../../db/index.ts';
import {
  assetInspections,
  assets,
  buildings,
  departments,
  issues,
  maintenanceLogs,
  users,
} from '../../db/schema.ts';
import {
  assignIssueSchema,
  createAssetSchema,
  createIssueSchema,
  duplicateCheckSchema,
  repairIssueSchema,
  triagePreviewSchema,
  verifyIssueSchema,
} from '../../shared/validators.ts';
import {
  AuthenticatedRequest,
  buildAuthUser,
  optionalAuth,
  requireAuth,
  requireRole,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { uploadRateLimiter } from '../middleware/security.ts';
import { validateBody } from '../middleware/validate.ts';
import { calculatePredictiveRecurrence } from '../services/blindspotService.ts';
import { findDuplicateCandidates } from '../services/duplicateService.ts';
import {
  confirmDuplicateIssue,
  createIssueWithQuotaCheck,
  verifyIssueAndReward,
} from '../services/rewardService.ts';
import { runHybridTriage } from '../services/triageService.ts';
import { MAX_IMAGE_BYTES, uploadValidatedImage } from '../services/uploadService.ts';

export const fixtraceRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
});

// PUBLIC QR PASSPORT ENDPOINT — Zero login required to view asset passport & history
fixtraceRouter.get('/public/assets/:qrToken', async (req, res, next) => {
  try {
    const token = String(req.params.qrToken || '').trim();
    const assetRows = await db
      .select()
      .from(assets)
      .where(eq(assets.qrToken, token))
      .limit(1);
    const asset = assetRows[0];
    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'QR asset passport not found.');
    }

    const [bldgRows, deptRows, assetIssues, logs] = await Promise.all([
      db.select().from(buildings).where(eq(buildings.id, asset.buildingId)).limit(1),
      db.select().from(departments).where(eq(departments.id, asset.departmentId)).limit(1),
      db
        .select()
        .from(issues)
        .where(eq(issues.assetId, asset.id))
        .orderBy(desc(issues.createdAt))
        .limit(20),
      db
        .select({
          id: maintenanceLogs.id,
          actionType: maintenanceLogs.actionType,
          summary: maintenanceLogs.summary,
          partsUsed: maintenanceLogs.partsUsed,
          createdAt: maintenanceLogs.createdAt,
          performedByName: users.fullName,
        })
        .from(maintenanceLogs)
        .innerJoin(users, eq(maintenanceLogs.performedBy, users.id))
        .where(eq(maintenanceLogs.assetId, asset.id))
        .orderBy(desc(maintenanceLogs.createdAt))
        .limit(15),
    ]);

    const predictive = calculatePredictiveRecurrence({
      assetId: asset.id,
      assetCode: asset.assetCode,
      assetName: asset.name,
      buildingName: bldgRows[0]?.name ?? 'Campus',
      failureTimestamps: assetIssues
        .filter((i) => !i.isRejectedSpam && !i.duplicateOfId)
        .map((i) => i.createdAt),
    });

    res.json({
      asset: {
        ...asset,
        buildingName: bldgRows[0]?.name ?? 'Campus',
        buildingZone: bldgRows[0]?.zone ?? '',
        hasVerifiedRamp: bldgRows[0]?.hasVerifiedRamp ?? true,
        liftOperational: bldgRows[0]?.liftOperational ?? true,
        departmentName: deptRows[0]?.name ?? 'Facilities',
      },
      predictive,
      openIssues: assetIssues.filter((i) =>
        ['open', 'assigned', 'in_progress', 'pending_verification', 'reopened'].includes(
          i.status
        )
      ),
      maintenanceLogs: logs,
    });
  } catch (err) {
    next(err);
  }
});

fixtraceRouter.get('/assets', optionalAuth, async (_req, res, next) => {
  try {
    const [assetRows, bldgRows, deptRows, issueRows] = await Promise.all([
      db.select().from(assets).orderBy(assets.assetCode),
      db.select().from(buildings),
      db.select().from(departments),
      db.select().from(issues),
    ]);
    const bldgById = Object.fromEntries(bldgRows.map((b) => [b.id, b]));
    const deptById = Object.fromEntries(deptRows.map((d) => [d.id, d]));

    const enriched = assetRows.map((a) => {
      const openCount = issueRows.filter(
        (i) =>
          i.assetId === a.id &&
          !i.duplicateOfId &&
          !i.isRejectedSpam &&
          ['open', 'assigned', 'in_progress', 'pending_verification', 'reopened'].includes(
            i.status
          )
      ).length;
      const isOverdue = Boolean(
        a.nextInspectionDue && a.nextInspectionDue.getTime() < Date.now()
      );
      return {
        ...a,
        buildingName: bldgById[a.buildingId]?.name ?? 'Campus',
        departmentName: deptById[a.departmentId]?.name ?? 'Facilities',
        openIssuesCount: openCount,
        isInspectionOverdue: isOverdue,
      };
    });

    res.json({ assets: enriched });
  } catch (err) {
    next(err);
  }
});

fixtraceRouter.post(
  '/assets',
  requireAuth,
  requireRole(['department_manager', 'administrator']),
  validateBody(createAssetSchema),
  async (req, res, next) => {
    try {
      const data = req.body;
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const assetCode = `AST-${suffix}-${Math.floor(100 + Math.random() * 899)}`;
      const qrToken = `QR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const nextDue = new Date(
        Date.now() + data.inspectionIntervalDays * 86_400_000
      );

      const inserted = await db
        .insert(assets)
        .values({
          assetCode,
          qrToken,
          name: data.name,
          category: data.category,
          buildingId: data.buildingId,
          departmentId: data.departmentId,
          floor: data.floor,
          room: data.room,
          inspectionIntervalDays: data.inspectionIntervalDays,
          isAccessibilityCritical: data.isAccessibilityCritical,
          lastInspectedAt: new Date(),
          nextInspectionDue: nextDue,
        })
        .returning();

      res.status(201).json({ asset: inserted[0] });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/assets/:id/inspections',
  requireAuth,
  requireRole(['maintenance_staff', 'department_manager', 'administrator']),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const assetId = String(req.params.id);
      const result = String(req.body?.result || 'pass');
      const notes = String(req.body?.notes || '').slice(0, 500);
      if (!['pass', 'attention', 'fail'].includes(result)) {
        throw new AppError(400, 'INVALID_RESULT', 'Inspection result must be pass, attention, or fail.');
      }

      const assetRows = await db
        .select()
        .from(assets)
        .where(eq(assets.id, assetId))
        .limit(1);
      const asset = assetRows[0];
      if (!asset) {
        throw new AppError(404, 'ASSET_NOT_FOUND', 'Asset not found.');
      }

      const now = new Date();
      const nextDue = new Date(
        now.getTime() + asset.inspectionIntervalDays * 86_400_000
      );

      await db.insert(assetInspections).values({
        assetId: asset.id,
        inspectorId: req.user!.id,
        result,
        notes,
        inspectedAt: now,
      });

      const nextStatus =
        result === 'fail'
          ? 'under_maintenance'
          : result === 'attention'
          ? 'needs_inspection'
          : 'operational';

      const updated = await db
        .update(assets)
        .set({
          lastInspectedAt: now,
          nextInspectionDue: nextDue,
          status: nextStatus,
        })
        .where(eq(assets.id, asset.id))
        .returning();

      res.status(201).json({ asset: updated[0] });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/uploads/image',
  requireAuth,
  uploadRateLimiter,
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'FILE_REQUIRED', 'Please choose an image file.');
      }
      const uploaded = await uploadValidatedImage(req.file.buffer);
      res.status(201).json(uploaded);
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/issues/triage-preview',
  requireAuth,
  validateBody(triagePreviewSchema),
  async (req, res, next) => {
    try {
      const result = await runHybridTriage(req.body);
      res.json({ triage: result });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/issues/check-duplicates',
  requireAuth,
  validateBody(duplicateCheckSchema),
  async (req, res, next) => {
    try {
      const candidates = await findDuplicateCandidates(req.body);
      res.json({ duplicates: candidates });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.get('/issues', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const [issueRows, bldgRows, deptRows, userRows, assetRows] = await Promise.all([
      db.select().from(issues).orderBy(desc(issues.createdAt)).limit(80),
      db.select().from(buildings),
      db.select().from(departments),
      db.select({ id: users.id, fullName: users.fullName, role: users.role }).from(users),
      db.select({ id: assets.id, name: assets.name, assetCode: assets.assetCode, qrToken: assets.qrToken }).from(assets),
    ]);

    const bldgById = Object.fromEntries(bldgRows.map((b) => [b.id, b]));
    const deptById = Object.fromEntries(deptRows.map((d) => [d.id, d]));
    const userById = Object.fromEntries(userRows.map((u) => [u.id, u]));
    const assetById = Object.fromEntries(assetRows.map((a) => [a.id, a]));

    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const mineOnly = req.query.mine === 'true';

    const enriched = issueRows
      .filter((i) => !i.isHistoricalBaseline)
      .filter((i) => !statusFilter || i.status === statusFilter)
      .filter((i) => !mineOnly || (req.user && i.reportedBy === req.user.id))
      .map((i) => ({
        ...i,
        buildingName: bldgById[i.buildingId]?.name ?? 'Campus',
        departmentName: i.departmentId ? deptById[i.departmentId]?.name ?? 'Facilities' : 'Facilities',
        reporterName: userById[i.reportedBy]?.fullName ?? 'Campus Reporter',
        assigneeName: i.assignedTo ? userById[i.assignedTo]?.fullName ?? 'Technician' : null,
        resolverName: i.resolvedBy ? userById[i.resolvedBy]?.fullName ?? 'Technician' : null,
        assetName: i.assetId ? assetById[i.assetId]?.name ?? null : null,
        assetCode: i.assetId ? assetById[i.assetId]?.assetCode ?? null : null,
        assetQrToken: i.assetId ? assetById[i.assetId]?.qrToken ?? null : null,
      }));

    res.json({ issues: enriched });
  } catch (err) {
    next(err);
  }
});

fixtraceRouter.post(
  '/issues',
  requireAuth,
  validateBody(createIssueSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const created = await createIssueWithQuotaCheck({
        userId: req.user!.id,
        ...req.body,
      });
      const updatedUser = await buildAuthUser(req.user!.id);
      res.status(201).json({ ...created, user: updatedUser });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/issues/:id/confirm',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await confirmDuplicateIssue({
        issueId: String(req.params.id),
        userId: req.user!.id,
        note: typeof req.body?.note === 'string' ? req.body.note.slice(0, 300) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.patch(
  '/issues/:id/assign',
  requireAuth,
  requireRole(['maintenance_staff', 'department_manager', 'administrator']),
  validateBody(assignIssueSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const issueId = String(req.params.id);
      const rows = await db
        .select()
        .from(issues)
        .where(eq(issues.id, issueId))
        .limit(1);
      const existing = rows[0];
      if (!existing) {
        throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
      }

      const assigneeId =
        req.user!.role === 'maintenance_staff'
          ? req.user!.id
          : req.body.assignedTo || req.user!.id;

      const updated = await db
        .update(issues)
        .set({
          assignedTo: assigneeId,
          status: existing.status === 'open' || existing.status === 'reopened' ? 'in_progress' : existing.status,
          severity: req.body.severity ?? existing.severity,
          departmentId: req.body.departmentId ?? existing.departmentId,
          assignedAt: existing.assignedAt ?? new Date(),
        })
        .where(eq(issues.id, issueId))
        .returning();

      res.json({ issue: updated[0] });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/issues/:id/repair',
  requireAuth,
  requireRole(['maintenance_staff', 'department_manager', 'administrator']),
  validateBody(repairIssueSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const issueId = String(req.params.id);
      const rows = await db
        .select()
        .from(issues)
        .where(eq(issues.id, issueId))
        .limit(1);
      const issue = rows[0];
      if (!issue) {
        throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
      }
      if (issue.status === 'verified_closed' || issue.status === 'rejected') {
        throw new AppError(409, 'ISSUE_CLOSED', 'Closed issues cannot be repaired again.');
      }

      const updated = await db
        .update(issues)
        .set({
          status: 'pending_verification',
          assignedTo: issue.assignedTo ?? req.user!.id,
          resolvedBy: req.user!.id,
          resolvedAt: new Date(),
          resolutionNotes: req.body.resolutionNotes,
          verificationPhotoUrl: req.body.verificationPhotoUrl || null,
        })
        .where(eq(issues.id, issueId))
        .returning();

      if (issue.assetId) {
        await db.insert(maintenanceLogs).values({
          assetId: issue.assetId,
          issueId: issue.id,
          performedBy: req.user!.id,
          actionType: 'repair',
          summary: req.body.resolutionNotes,
          partsUsed: req.body.partsUsed || null,
          costCents: req.body.costCents || 0,
          photoUrl: req.body.verificationPhotoUrl || null,
        });
      }

      res.json({ issue: updated[0] });
    } catch (err) {
      next(err);
    }
  }
);

fixtraceRouter.post(
  '/issues/:id/verify',
  requireAuth,
  validateBody(verifyIssueSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await verifyIssueAndReward({
        issueId: String(req.params.id),
        verifierId: req.user!.id,
        verifierRole: req.user!.role,
        decision: req.body.decision,
        notes: req.body.notes,
      });
      const updatedUser = await buildAuthUser(req.user!.id);
      res.json({ ...result, user: updatedUser });
    } catch (err) {
      next(err);
    }
  }
);
