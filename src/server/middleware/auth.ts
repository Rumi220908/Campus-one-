import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { NextFunction, Request, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  departments,
  issues,
  pointsLedger,
  rewardConfig,
  userSessions,
  users,
} from '../../db/schema.ts';
import { AuthUser, UserRole } from '../../shared/types.ts';
import { hashSessionToken } from '../services/password.ts';
import { AppError } from './errorHandler.ts';

export const SESSION_COOKIE_NAME = 'campusone_sid';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionId?: string;
}

export function getCampusDayString(timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(
      new Date()
    );
  }
}

export async function buildAuthUser(userId: string): Promise<AuthUser | null> {
  const userRows = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      departmentId: users.departmentId,
      campusIdNumber: users.campusIdNumber,
      phone: users.phone,
      avatarInitials: users.avatarInitials,
      reliabilityScore: users.reliabilityScore,
      dailyReportLimitOverride: users.dailyReportLimitOverride,
      leaderboardOptIn: users.leaderboardOptIn,
      isActive: users.isActive,
      isDemo: users.isDemo,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const row = userRows[0];
  if (!row || !row.isActive) {
    return null;
  }

  let departmentName: string | null = null;
  if (row.departmentId) {
    const deptRows = await db
      .select({ name: departments.name })
      .from(departments)
      .where(eq(departments.id, row.departmentId))
      .limit(1);
    departmentName = deptRows[0]?.name ?? null;
  }

  const configRows = await db.select().from(rewardConfig).limit(1);
  const cfg = configRows[0];
  const tz = cfg?.campusTimezone ?? 'Asia/Kolkata';
  const todayCampus = getCampusDayString(tz);

  const baseLimit =
    row.reliabilityScore <= 10
      ? 0
      : row.reliabilityScore < (cfg?.lowReliabilityThreshold ?? 50)
      ? cfg?.lowReliabilityDailyCap ?? 1
      : cfg?.dailyReportLimit ?? 2;
  const dailyLimit =
    row.dailyReportLimitOverride !== null &&
    row.dailyReportLimitOverride !== undefined
      ? row.dailyReportLimitOverride
      : baseLimit;

  const todayRows = await db
    .select({
      used: sql<number>`count(*)::int`,
    })
    .from(issues)
    .where(
      and(
        eq(issues.reportedBy, row.id),
        eq(issues.reportedDayCampus, todayCampus),
        isNull(issues.duplicateOfId)
      )
    );
  const reportsUsedToday = todayRows[0]?.used ?? 0;

  const ledgerRows = await db
    .select({
      balance: sql<number>`coalesce(sum(${pointsLedger.delta}), 0)::int`,
    })
    .from(pointsLedger)
    .where(eq(pointsLedger.userId, row.id));
  const pointsBalance = ledgerRows[0]?.balance ?? 0;

  const pendingRows = await db
    .select({
      pendingCount: sql<number>`count(*)::int`,
    })
    .from(issues)
    .where(
      and(
        eq(issues.reportedBy, row.id),
        isNull(issues.duplicateOfId),
        eq(issues.isRejectedSpam, false),
        sql`${issues.status} in ('open', 'assigned', 'in_progress', 'pending_verification')`
      )
    );
  const pendingPoints =
    (pendingRows[0]?.pendingCount ?? 0) * (cfg?.pointsPerVerifiedReport ?? 10);

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role as UserRole,
    departmentId: row.departmentId,
    departmentName,
    campusIdNumber: row.campusIdNumber,
    phone: row.phone,
    avatarInitials: row.avatarInitials,
    reliabilityScore: row.reliabilityScore,
    dailyLimit,
    reportsUsedToday,
    remainingQuota: Math.max(0, dailyLimit - reportsUsedToday),
    pointsBalance,
    pendingPoints,
    leaderboardOptIn: row.leaderboardOptIn,
    isDemo: row.isDemo,
  };
}

async function resolveSession(req: Request): Promise<{
  user: AuthUser;
  sessionId: string;
} | null> {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const authHeader = req.get('authorization');
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
  const rawToken = cookieToken || bearerToken;
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const sessions = await db
    .select()
    .from(userSessions)
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, new Date())
      )
    )
    .limit(1);

  const session = sessions[0];
  if (!session) {
    return null;
  }

  const user = await buildAuthUser(session.userId);
  if (!user) {
    return null;
  }
  return { user, sessionId: session.id };
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resolved = await resolveSession(req);
    if (resolved) {
      req.user = resolved.user;
      req.sessionId = resolved.sessionId;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resolved = await resolveSession(req);
    if (!resolved) {
      next(
        new AppError(401, 'UNAUTHORIZED', 'Please sign in to perform this action.')
      );
      return;
    }
    req.user = resolved.user;
    req.sessionId = resolved.sessionId;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Access denied for role "${req.user.role}".`
        )
      );
      return;
    }
    next();
  };
}

export function setSessionCookie(
  res: Response,
  rawToken: string,
  rememberMe: boolean
): void {
  const isProdOrHttps =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.APP_URL?.startsWith('https://'));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    isProdOrHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isProdOrHttps) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  if (rememberMe) {
    parts.push(`Max-Age=${30 * 24 * 60 * 60}`);
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const isProdOrHttps =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.APP_URL?.startsWith('https://'));
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isProdOrHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isProdOrHttps) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}
