import crypto from 'node:crypto';
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  assets,
  auditLogs,
  beverageCatalog,
  departments,
  issueConfirmations,
  issues,
  maintenanceLogs,
  pointsLedger,
  rewardConfig,
  rewardVouchers,
  users,
} from '../../db/schema.ts';
import { IssueCategory, IssueSeverity, UserRole } from '../../shared/types.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { getCampusDayString } from '../middleware/auth.ts';

export function computeEffectiveDailyCap(params: {
  reliabilityScore: number;
  dailyReportLimitOverride: number | null;
  defaultDailyLimit: number;
  lowReliabilityThreshold: number;
  lowReliabilityDailyCap: number;
}): number {
  if (
    params.dailyReportLimitOverride !== null &&
    params.dailyReportLimitOverride !== undefined
  ) {
    return Math.max(0, params.dailyReportLimitOverride);
  }
  if (params.reliabilityScore <= 10) {
    return 0;
  }
  if (params.reliabilityScore < params.lowReliabilityThreshold) {
    return params.lowReliabilityDailyCap;
  }
  return params.defaultDailyLimit;
}

export function evaluateVerificationEligibility(params: {
  issueStatus: string;
  reportedBy: string;
  resolvedBy: string | null;
  duplicateOfId: string | null;
  isRejectedSpam: boolean;
  verifierId: string;
  verifierRole: UserRole;
}): { allowed: boolean; reason?: string } {
  if (params.issueStatus !== 'pending_verification') {
    return {
      allowed: false,
      reason: 'Only repairs marked pending verification can be verified.',
    };
  }
  if (!params.resolvedBy) {
    return {
      allowed: false,
      reason: 'An independent staff repair log is required before verification.',
    };
  }
  if (params.verifierId === params.resolvedBy) {
    return {
      allowed: false,
      reason: 'Technicians cannot verify their own repair.',
    };
  }
  if (params.duplicateOfId || params.isRejectedSpam) {
    return {
      allowed: false,
      reason: 'Duplicate or rejected reports are not eligible for reward verification.',
    };
  }

  const isIndependentManagerOrAdmin =
    (params.verifierRole === 'department_manager' ||
      params.verifierRole === 'administrator') &&
    params.verifierId !== params.reportedBy;

  const isReporterConfirmingStaffFix =
    params.verifierId === params.reportedBy &&
    params.resolvedBy !== params.reportedBy;

  if (!isIndependentManagerOrAdmin && !isReporterConfirmingStaffFix) {
    return {
      allowed: false,
      reason:
        'Verification requires either the original reporter (after staff fix) or an independent manager/administrator.',
    };
  }

  return { allowed: true };
}

export async function getRewardConfigRow() {
  const rows = await db.select().from(rewardConfig).limit(1);
  if (rows[0]) {
    return rows[0];
  }
  const inserted = await db.insert(rewardConfig).values({ id: 1 }).returning();
  return inserted[0];
}

export async function createIssueWithQuotaCheck(params: {
  userId: string;
  assetId?: string | null;
  buildingId: string;
  room?: string;
  category: IssueCategory;
  severity: IssueSeverity;
  departmentId?: string | null;
  title: string;
  description: string;
  photoUrl?: string;
  aiTriageSource?: 'gemini' | 'rules';
  aiSuggestedCategory?: IssueCategory;
  aiSuggestedSeverity?: IssueSeverity;
  aiSuggestedDepartmentId?: string | null;
  aiConfidence?: number;
}) {
  return db.transaction(async (tx) => {
    // Row-level lock on user prevents concurrent race conditions bypassing daily limit
    const lockedUserRows = await tx
      .select()
      .from(users)
      .where(eq(users.id, params.userId))
      .for('update');
    const actor = lockedUserRows[0];
    if (!actor || !actor.isActive) {
      throw new AppError(401, 'USER_INACTIVE', 'Account is not active.');
    }

    const cfgRows = await tx.select().from(rewardConfig).limit(1);
    const cfg = cfgRows[0] ?? {
      dailyReportLimit: 2,
      lowReliabilityThreshold: 50,
      lowReliabilityDailyCap: 1,
      campusTimezone: 'Asia/Kolkata',
      pointsPerVerifiedReport: 10,
    };

    const campusDay = getCampusDayString(cfg.campusTimezone);
    const effectiveCap = computeEffectiveDailyCap({
      reliabilityScore: actor.reliabilityScore,
      dailyReportLimitOverride: actor.dailyReportLimitOverride,
      defaultDailyLimit: cfg.dailyReportLimit,
      lowReliabilityThreshold: cfg.lowReliabilityThreshold,
      lowReliabilityDailyCap: cfg.lowReliabilityDailyCap,
    });

    const todayRows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(issues)
      .where(
        and(
          eq(issues.reportedBy, params.userId),
          eq(issues.reportedDayCampus, campusDay),
          isNull(issues.duplicateOfId)
        )
      );

    const usedToday = todayRows[0]?.count ?? 0;
    if (usedToday >= effectiveCap) {
      throw new AppError(
        429,
        'DAILY_LIMIT_REACHED',
        effectiveCap === 0
          ? 'Your reporting quota is temporarily suspended due to repeated rejected reports.'
          : `Daily limit of ${effectiveCap} reports reached for ${campusDay}. Remaining quota: 0.`,
        {
          dailyLimit: effectiveCap,
          reportsUsedToday: usedToday,
          remainingQuota: 0,
          campusDay,
        }
      );
    }

    let resolvedDeptId = params.departmentId ?? null;
    if (!resolvedDeptId) {
      const deptRows = await tx
        .select()
        .from(departments)
        .where(eq(departments.code, 'FAC'))
        .limit(1);
      resolvedDeptId = deptRows[0]?.id ?? null;
    }

    const suffix = crypto.randomInt(1000, 9999);
    const ticketNumber = `FT-${new Date().getFullYear()}-${suffix}`;

    const inserted = await tx
      .insert(issues)
      .values({
        ticketNumber,
        assetId: params.assetId ?? null,
        buildingId: params.buildingId,
        departmentId: resolvedDeptId,
        room: params.room || null,
        category: params.category,
        title: params.title,
        description: params.description,
        severity: params.severity,
        status: 'open',
        reportedBy: params.userId,
        photoUrl: params.photoUrl || null,
        aiTriageSource: params.aiTriageSource ?? 'rules',
        aiSuggestedCategory: params.aiSuggestedCategory ?? params.category,
        aiSuggestedSeverity: params.aiSuggestedSeverity ?? params.severity,
        aiSuggestedDepartmentId: params.aiSuggestedDepartmentId ?? resolvedDeptId,
        aiConfidence: params.aiConfidence ?? 0.85,
        reportedDayCampus: campusDay,
      })
      .returning();

    if (params.assetId && (params.severity === 'high' || params.severity === 'critical')) {
      await tx
        .update(assets)
        .set({ status: 'under_maintenance' })
        .where(eq(assets.id, params.assetId));
    }

    return {
      issue: inserted[0],
      dailyLimit: effectiveCap,
      reportsUsedToday: usedToday + 1,
      remainingQuota: Math.max(0, effectiveCap - (usedToday + 1)),
    };
  });
}

export async function confirmDuplicateIssue(params: {
  issueId: string;
  userId: string;
  note?: string;
}) {
  return db.transaction(async (tx) => {
    const issueRows = await tx
      .select()
      .from(issues)
      .where(eq(issues.id, params.issueId))
      .for('update');
    const issue = issueRows[0];
    if (!issue) {
      throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
    }
    if (issue.reportedBy === params.userId) {
      throw new AppError(
        409,
        'CANNOT_CONFIRM_OWN',
        'You already reported this issue.'
      );
    }

    const existing = await tx
      .select()
      .from(issueConfirmations)
      .where(
        and(
          eq(issueConfirmations.issueId, params.issueId),
          eq(issueConfirmations.userId, params.userId)
        )
      )
      .limit(1);
    if (existing[0]) {
      throw new AppError(
        409,
        'ALREADY_CONFIRMED',
        'You already confirmed this active issue.'
      );
    }

    await tx.insert(issueConfirmations).values({
      issueId: params.issueId,
      userId: params.userId,
      note: params.note || 'Confirmed issue persists',
    });

    const updated = await tx
      .update(issues)
      .set({ reportCount: issue.reportCount + 1 })
      .where(eq(issues.id, params.issueId))
      .returning();

    // Duplicates intentionally earn 0 points to prevent piggyback farming
    return {
      issue: updated[0],
      pointsAwarded: 0,
      message:
        'Duplicate confirmed and priority boosted (+0 pts; only the first valid report earns CampusCredits).',
    };
  });
}

export async function verifyIssueAndReward(params: {
  issueId: string;
  verifierId: string;
  verifierRole: UserRole;
  decision: 'approve' | 'reopen' | 'reject_spam';
  notes?: string;
}) {
  return db.transaction(async (tx) => {
    const issueRows = await tx
      .select()
      .from(issues)
      .where(eq(issues.id, params.issueId))
      .for('update');
    const issue = issueRows[0];
    if (!issue) {
      throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
    }

    const cfgRows = await tx.select().from(rewardConfig).limit(1);
    const cfg = cfgRows[0] ?? {
      pointsPerVerifiedReport: 10,
      spamPenaltyPoints: 20,
    };

    if (params.decision === 'reject_spam') {
      if (
        params.verifierRole !== 'department_manager' &&
        params.verifierRole !== 'administrator'
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only managers or administrators can reject reports as spam.'
        );
      }
      if (issue.isRejectedSpam) {
        throw new AppError(409, 'ALREADY_REJECTED', 'Issue already rejected.');
      }
      const updatedIssue = await tx
        .update(issues)
        .set({
          status: 'rejected',
          isRejectedSpam: true,
          rejectionReason: params.notes || 'Marked invalid / duplicate spam',
          verifiedBy: params.verifierId,
          verifiedAt: new Date(),
        })
        .where(eq(issues.id, issue.id))
        .returning();

      const reporterRows = await tx
        .select()
        .from(users)
        .where(eq(users.id, issue.reportedBy))
        .for('update');
      const reporter = reporterRows[0];
      const nextScore = Math.max(
        0,
        (reporter?.reliabilityScore ?? 100) - cfg.spamPenaltyPoints
      );
      if (reporter) {
        await tx
          .update(users)
          .set({ reliabilityScore: nextScore, updatedAt: new Date() })
          .where(eq(users.id, reporter.id));
      }

      await tx.insert(auditLogs).values({
        actorId: params.verifierId,
        action: 'REJECT_SPAM_ISSUE',
        entityType: 'issue',
        entityId: issue.id,
        metadataJson: {
          reporterId: issue.reportedBy,
          newReliabilityScore: nextScore,
          reason: params.notes || null,
        },
      });

      return {
        issue: updatedIssue[0],
        pointsAwarded: 0,
        reporterReliabilityScore: nextScore,
      };
    }

    if (params.decision === 'reopen') {
      const canReopen =
        params.verifierRole === 'department_manager' ||
        params.verifierRole === 'administrator' ||
        params.verifierId === issue.reportedBy;
      if (!canReopen) {
        throw new AppError(403, 'FORBIDDEN', 'Not permitted to reopen this issue.');
      }
      const reopened = await tx
        .update(issues)
        .set({
          status: 'reopened',
          resolutionNotes: params.notes
            ? `${issue.resolutionNotes || ''}\n[Reopened]: ${params.notes}`
            : issue.resolutionNotes,
        })
        .where(eq(issues.id, issue.id))
        .returning();
      return { issue: reopened[0], pointsAwarded: 0 };
    }

    // decision === 'approve'
    const eligibility = evaluateVerificationEligibility({
      issueStatus: issue.status,
      reportedBy: issue.reportedBy,
      resolvedBy: issue.resolvedBy,
      duplicateOfId: issue.duplicateOfId,
      isRejectedSpam: issue.isRejectedSpam,
      verifierId: params.verifierId,
      verifierRole: params.verifierRole,
    });

    if (!eligibility.allowed) {
      throw new AppError(
        403,
        'VERIFICATION_NOT_ALLOWED',
        eligibility.reason || 'Verification blocked.'
      );
    }

    const updated = await tx
      .update(issues)
      .set({
        status: 'verified_closed',
        verifiedBy: params.verifierId,
        verifiedAt: new Date(),
      })
      .where(eq(issues.id, issue.id))
      .returning();

    if (issue.assetId) {
      await tx
        .update(assets)
        .set({ status: 'operational' })
        .where(eq(assets.id, issue.assetId));

      await tx.insert(maintenanceLogs).values({
        assetId: issue.assetId,
        issueId: issue.id,
        performedBy: params.verifierId,
        actionType: 'verification',
        summary: `Repair verified closed (${issue.ticketNumber}).`,
      });
    }

    // Check idempotency before insert + protected by partial unique index
    const existingEarn = await tx
      .select()
      .from(pointsLedger)
      .where(
        and(
          eq(pointsLedger.issueId, issue.id),
          eq(pointsLedger.entryType, 'earn')
        )
      )
      .limit(1);

    let pointsAwarded = 0;
    if (!existingEarn[0]) {
      await tx.insert(pointsLedger).values({
        userId: issue.reportedBy,
        entryType: 'earn',
        delta: cfg.pointsPerVerifiedReport,
        reason: `Verified repair for ${issue.ticketNumber}: ${issue.title}`,
        issueId: issue.id,
        actorId: params.verifierId,
      });
      pointsAwarded = cfg.pointsPerVerifiedReport;
    }

    return { issue: updated[0], pointsAwarded };
  });
}

export async function getUserRewardSummary(userId: string) {
  const cfg = await getRewardConfigRow();
  const ledgerRows = await db
    .select()
    .from(pointsLedger)
    .where(eq(pointsLedger.userId, userId))
    .orderBy(desc(pointsLedger.createdAt))
    .limit(30);

  const balanceRows = await db
    .select({
      balance: sql<number>`coalesce(sum(${pointsLedger.delta}), 0)::int`,
    })
    .from(pointsLedger)
    .where(eq(pointsLedger.userId, userId));
  const balance = balanceRows[0]?.balance ?? 0;

  const pendingRows = await db
    .select({
      count: sql<number>`count(*)::int`,
    })
    .from(issues)
    .where(
      and(
        eq(issues.reportedBy, userId),
        isNull(issues.duplicateOfId),
        eq(issues.isRejectedSpam, false),
        sql`${issues.status} in ('open', 'assigned', 'in_progress', 'pending_verification')`
      )
    );
  const pendingCount = pendingRows[0]?.count ?? 0;

  const vouchers = await db
    .select({
      id: rewardVouchers.id,
      code: rewardVouchers.code,
      qrPayload: rewardVouchers.qrPayload,
      pointsSpent: rewardVouchers.pointsSpent,
      status: rewardVouchers.status,
      expiresAt: rewardVouchers.expiresAt,
      consumedAt: rewardVouchers.consumedAt,
      terminalId: rewardVouchers.terminalId,
      createdAt: rewardVouchers.createdAt,
      beverageName: beverageCatalog.name,
    })
    .from(rewardVouchers)
    .innerJoin(beverageCatalog, eq(rewardVouchers.beverageId, beverageCatalog.id))
    .where(eq(rewardVouchers.userId, userId))
    .orderBy(desc(rewardVouchers.createdAt))
    .limit(15);

  return {
    balance,
    pendingPoints: pendingCount * cfg.pointsPerVerifiedReport,
    pendingIssuesCount: pendingCount,
    config: cfg,
    ledger: ledgerRows,
    vouchers,
  };
}

export async function redeemBeverage(params: {
  userId: string;
  beverageId: string;
}) {
  return db.transaction(async (tx) => {
    await tx
      .select()
      .from(users)
      .where(eq(users.id, params.userId))
      .for('update');

    const cfgRows = await tx.select().from(rewardConfig).limit(1);
    const ttlMinutes = cfgRows[0]?.voucherTtlMinutes ?? 30;

    const bevRows = await tx
      .select()
      .from(beverageCatalog)
      .where(eq(beverageCatalog.id, params.beverageId))
      .for('update');
    const bev = bevRows[0];
    if (!bev || !bev.isActive) {
      throw new AppError(404, 'BEVERAGE_NOT_FOUND', 'Beverage item is unavailable.');
    }
    if (bev.stockQty <= 0) {
      throw new AppError(409, 'OUT_OF_STOCK', `${bev.name} is currently out of stock.`);
    }

    const dayAgo = new Date(Date.now() - 24 * 3_600_000);
    const recentRedemptions = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(rewardVouchers)
      .where(
        and(
          eq(rewardVouchers.userId, params.userId),
          eq(rewardVouchers.beverageId, bev.id),
          gte(rewardVouchers.createdAt, dayAgo)
        )
      );
    if ((recentRedemptions[0]?.count ?? 0) >= bev.dailyLimitPerUser) {
      throw new AppError(
        429,
        'BEVERAGE_DAILY_LIMIT',
        `Daily redemption limit (${bev.dailyLimitPerUser}) reached for ${bev.name}.`
      );
    }

    const balRows = await tx
      .select({
        balance: sql<number>`coalesce(sum(${pointsLedger.delta}), 0)::int`,
      })
      .from(pointsLedger)
      .where(eq(pointsLedger.userId, params.userId));
    const balance = balRows[0]?.balance ?? 0;

    if (balance < bev.pointsCost) {
      throw new AppError(
        409,
        'INSUFFICIENT_POINTS',
        `You need ${bev.pointsCost - balance} more CampusCredits to redeem ${bev.name}.`,
        { balance, required: bev.pointsCost }
      );
    }

    const updatedBev = await tx
      .update(beverageCatalog)
      .set({ stockQty: bev.stockQty - 1 })
      .where(and(eq(beverageCatalog.id, bev.id), sql`${beverageCatalog.stockQty} > 0`))
      .returning();

    if (!updatedBev[0]) {
      throw new AppError(409, 'OUT_OF_STOCK', `${bev.name} just ran out of stock.`);
    }

    const code = `CC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
    const qrPayload = JSON.stringify({
      type: 'campusone_voucher',
      code,
      beverage: bev.name,
      expiresAt: expiresAt.toISOString(),
    });

    const voucherRows = await tx
      .insert(rewardVouchers)
      .values({
        userId: params.userId,
        beverageId: bev.id,
        code,
        qrPayload,
        pointsSpent: bev.pointsCost,
        status: 'active',
        expiresAt,
      })
      .returning();
    const voucher = voucherRows[0];

    await tx.insert(pointsLedger).values({
      userId: params.userId,
      entryType: 'redeem',
      delta: -bev.pointsCost,
      reason: `Redeemed ${bev.name} (Voucher ${code})`,
      voucherId: voucher.id,
      actorId: params.userId,
    });

    return {
      voucher: { ...voucher, beverageName: bev.name },
      newBalance: balance - bev.pointsCost,
    };
  });
}

export async function consumeVoucherAtTerminal(params: {
  code: string;
  terminalId: string;
}) {
  const normalizedCode = params.code.trim().toUpperCase();
  const now = new Date();

  const consumed = await db
    .update(rewardVouchers)
    .set({
      status: 'consumed',
      consumedAt: now,
      terminalId: params.terminalId,
    })
    .where(
      and(
        eq(rewardVouchers.code, normalizedCode),
        eq(rewardVouchers.status, 'active'),
        sql`${rewardVouchers.expiresAt} > ${now}`
      )
    )
    .returning();

  if (consumed[0]) {
    const bevRows = await db
      .select()
      .from(beverageCatalog)
      .where(eq(beverageCatalog.id, consumed[0].beverageId))
      .limit(1);
    return {
      dispensed: true,
      voucher: consumed[0],
      beverageName: bevRows[0]?.name ?? 'Campus Beverage',
      message: `Dispensing ${bevRows[0]?.name ?? 'Beverage'} at ${params.terminalId}. Voucher marked consumed.`,
    };
  }

  const existingRows = await db
    .select()
    .from(rewardVouchers)
    .where(eq(rewardVouchers.code, normalizedCode))
    .limit(1);
  const existing = existingRows[0];

  if (!existing) {
    throw new AppError(404, 'VOUCHER_NOT_FOUND', `Voucher code "${normalizedCode}" does not exist.`);
  }
  if (existing.status === 'consumed') {
    throw new AppError(
      409,
      'VOUCHER_ALREADY_CONSUMED',
      `Voucher ${normalizedCode} was already redeemed at ${existing.terminalId || 'terminal'}.`
    );
  }
  if (existing.expiresAt.getTime() <= now.getTime() || existing.status === 'expired') {
    await db
      .update(rewardVouchers)
      .set({ status: 'expired' })
      .where(eq(rewardVouchers.id, existing.id));
    throw new AppError(
      410,
      'VOUCHER_EXPIRED',
      `Voucher ${normalizedCode} expired.`
    );
  }
  throw new AppError(409, 'VOUCHER_INVALID', `Voucher ${normalizedCode} is ${existing.status}.`);
}

export async function reverseUserPoints(params: {
  adminId: string;
  userId: string;
  amount: number;
  reason: string;
  issueId?: string | null;
}) {
  return db.transaction(async (tx) => {
    const targetRows = await tx
      .select()
      .from(users)
      .where(eq(users.id, params.userId))
      .for('update');
    if (!targetRows[0]) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Target user not found.');
    }

    const entry = await tx
      .insert(pointsLedger)
      .values({
        userId: params.userId,
        entryType: 'reversal',
        delta: -Math.abs(params.amount),
        reason: `Admin reversal: ${params.reason}`,
        issueId: params.issueId ?? null,
        actorId: params.adminId,
      })
      .returning();

    await tx.insert(auditLogs).values({
      actorId: params.adminId,
      action: 'REVERSE_CAMPUS_CREDITS',
      entityType: 'user',
      entityId: params.userId,
      metadataJson: {
        amount: -Math.abs(params.amount),
        reason: params.reason,
        issueId: params.issueId ?? null,
      },
    });

    return entry[0];
  });
}

export async function getOptInLeaderboard() {
  const rows = await db
    .select({
      userId: users.id,
      initials: users.avatarInitials,
      firstName: users.fullName,
      reliabilityScore: users.reliabilityScore,
      totalPoints: sql<number>`coalesce(sum(case when ${pointsLedger.entryType} = 'earn' then ${pointsLedger.delta} else 0 end), 0)::int`,
    })
    .from(users)
    .leftJoin(pointsLedger, eq(users.id, pointsLedger.userId))
    .where(and(eq(users.role, 'student'), eq(users.leaderboardOptIn, true)))
    .groupBy(users.id, users.avatarInitials, users.fullName, users.reliabilityScore)
    .orderBy(
      desc(
        sql`coalesce(sum(case when ${pointsLedger.entryType} = 'earn' then ${pointsLedger.delta} else 0 end), 0)`
      )
    )
    .limit(10);

  return rows.map((r, idx) => ({
    rank: idx + 1,
    displayName: `${r.firstName.split(' ')[0]} ${r.initials}`,
    initials: r.initials,
    totalEarnedPoints: r.totalPoints,
    reliabilityScore: r.reliabilityScore,
  }));
}
