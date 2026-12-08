import { and, eq, isNull } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { buildings, departments, userSessions, users } from '../../db/schema.ts';
import {
  demoLoginSchema,
  loginSchema,
  registerSchema,
  updatePasswordSchema,
  updateProfileSchema,
} from '../../shared/validators.ts';
import {
  AuthenticatedRequest,
  buildAuthUser,
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { authRateLimiter } from '../middleware/security.ts';
import { validateBody } from '../middleware/validate.ts';
import {
  generateOpaqueToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../services/password.ts';

export const authRouter = Router();

const DEMO_EMAILS: Record<string, string> = {
  student: 'aarav.student@campusone.edu',
  maintenance_staff: 'maya.tech@campusone.edu',
  department_manager: 'rohan.mgr@campusone.edu',
  administrator: 'priya.admin@campusone.edu',
};

async function createSessionForUser(params: {
  userId: string;
  rememberMe: boolean;
  ipAddress?: string;
  userAgent?: string;
}) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashSessionToken(rawToken);
  const ttlMs = params.rememberMe ? 30 * 86_400_000 : 4 * 3_600_000;
  const expiresAt = new Date(Date.now() + ttlMs);

  await db.insert(userSessions).values({
    userId: params.userId,
    tokenHash,
    rememberMe: params.rememberMe,
    expiresAt,
    ipAddress: params.ipAddress?.slice(0, 60) ?? null,
    userAgent: params.userAgent?.slice(0, 220) ?? null,
  });

  return rawToken;
}

authRouter.get('/meta/bootstrap', async (_req, res, next) => {
  try {
    const [deptRows, bldgRows] = await Promise.all([
      db.select().from(departments),
      db.select().from(buildings),
    ]);
    res.json({
      departments: deptRows,
      buildings: bldgRows,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/auth/demo-login',
  authRateLimiter,
  validateBody(demoLoginSchema),
  async (req, res, next) => {
    try {
      const { role } = req.body as { role: string };
      const demoEmail = DEMO_EMAILS[role];
      const rows = await db
        .select()
        .from(users)
        .where(and(eq(users.email, demoEmail), eq(users.isDemo, true)))
        .limit(1);
      const demoUser = rows[0];
      if (!demoUser) {
        throw new AppError(404, 'DEMO_USER_MISSING', 'Demo account not seeded.');
      }

      const rawToken = await createSessionForUser({
        userId: demoUser.id,
        rememberMe: true,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setSessionCookie(res, rawToken, true);

      const authUser = await buildAuthUser(demoUser.id);
      res.json({ user: authUser });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/auth/login',
  authRateLimiter,
  validateBody(loginSchema),
  async (req, res, next) => {
    try {
      const { email, password, expectedRole, rememberMe } = req.body;
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()))
        .limit(1);
      const user = rows[0];

      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          'Incorrect campus email or password.'
        );
      }
      if (!user.isActive) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account is deactivated.');
      }
      if (expectedRole && user.role !== expectedRole) {
        throw new AppError(
          403,
          'ROLE_PORTAL_MISMATCH',
          `This account is registered as "${user.role.replace('_', ' ')}", not "${expectedRole.replace('_', ' ')}".`
        );
      }

      const rawToken = await createSessionForUser({
        userId: user.id,
        rememberMe: Boolean(rememberMe),
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setSessionCookie(res, rawToken, Boolean(rememberMe));

      const authUser = await buildAuthUser(user.id);
      res.json({ user: authUser });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/auth/register',
  authRateLimiter,
  validateBody(registerSchema),
  async (req, res, next) => {
    try {
      const {
        fullName,
        email,
        password,
        role,
        departmentId,
        campusIdNumber,
        phone,
        inviteCode,
        rememberMe,
      } = req.body;

      const normalizedEmail = email.toLowerCase();
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (existing[0]) {
        throw new AppError(
          409,
          'EMAIL_EXISTS',
          'An account with this campus email already exists.'
        );
      }

      // Server-enforced invite verification for elevated roles
      if (role !== 'student') {
        const expectedCode =
          role === 'administrator'
            ? process.env.ADMIN_INVITE_CODE?.trim()
            : process.env.STAFF_INVITE_CODE?.trim();

        if (!expectedCode || inviteCode !== expectedCode) {
          throw new AppError(
            403,
            'INVITE_CODE_REQUIRED',
            `Valid invite code required to register as ${role.replace('_', ' ')}. Register as Student or use a valid code.`
          );
        }
      }

      const initials = fullName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w: string) => w[0]?.toUpperCase() || '')
        .join('') || 'U';

      const passwordHash = await hashPassword(password);
      const inserted = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash,
          fullName,
          role,
          departmentId: departmentId || null,
          campusIdNumber: campusIdNumber || null,
          phone: phone || null,
          avatarInitials: initials,
          reliabilityScore: 100,
          isDemo: false,
        })
        .returning();

      const newUser = inserted[0];
      const rawToken = await createSessionForUser({
        userId: newUser.id,
        rememberMe: Boolean(rememberMe),
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setSessionCookie(res, rawToken, Boolean(rememberMe));

      const authUser = await buildAuthUser(newUser.id);
      res.status(201).json({ user: authUser });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/auth/logout',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const cookieToken = req.cookies?.['campusone_sid'] as string | undefined;
      if (cookieToken) {
        const tokenHash = hashSessionToken(cookieToken);
        await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(eq(userSessions.tokenHash, tokenHash));
      }
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.patch(
  '/auth/profile',
  requireAuth,
  validateBody(updateProfileSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { fullName, phone, departmentId, leaderboardOptIn } = req.body;
      const initials =
        fullName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w: string) => w[0]?.toUpperCase() || '')
          .join('') || req.user!.avatarInitials;

      await db
        .update(users)
        .set({
          fullName,
          phone: phone ?? null,
          departmentId: departmentId ?? null,
          ...(typeof leaderboardOptIn === 'boolean' ? { leaderboardOptIn } : {}),
          avatarInitials: initials,
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.user!.id));

      const updated = await buildAuthUser(req.user!.id);
      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.patch(
  '/auth/password',
  requireAuth,
  validateBody(updatePasswordSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
      const user = rows[0];
      if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new AppError(401, 'INVALID_PASSWORD', 'Current password is incorrect.');
      }
      const nextHash = await hashPassword(newPassword);
      await db
        .update(users)
        .set({ passwordHash: nextHash, updatedAt: new Date() })
        .where(eq(users.id, user.id));

      // Revoke other active sessions for hygiene
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt))
        );

      const rawToken = await createSessionForUser({
        userId: user.id,
        rememberMe: true,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setSessionCookie(res, rawToken, true);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);
