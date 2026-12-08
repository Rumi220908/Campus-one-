import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { queueTokens, serviceCounters } from '../../db/schema.ts';
import { AppError } from '../middleware/errorHandler.ts';

export function calculateEstimatedWaitMinutes(params: {
  waitingAheadCount: number;
  avgServiceMinutes: number;
}): number {
  const ahead = Math.max(0, params.waitingAheadCount);
  const avg = Math.max(1, params.avgServiceMinutes);
  return (ahead + 1) * avg;
}

export function formatTokenNumber(counterCode: string, sequenceNumber: number): string {
  return `${counterCode.toUpperCase()}-${String(sequenceNumber).padStart(3, '0')}`;
}

export async function listCountersWithWait() {
  const counters = await db.select().from(serviceCounters);
  const results = [];
  for (const counter of counters) {
    const waitingRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(queueTokens)
      .where(
        and(
          eq(queueTokens.counterId, counter.id),
          eq(queueTokens.status, 'waiting')
        )
      );
    const servingRows = await db
      .select()
      .from(queueTokens)
      .where(
        and(
          eq(queueTokens.counterId, counter.id),
          eq(queueTokens.status, 'serving')
        )
      )
      .limit(1);

    const waitingCount = waitingRows[0]?.count ?? 0;
    results.push({
      ...counter,
      waitingCount,
      currentlyServing: servingRows[0]?.tokenNumber ?? null,
      estimatedWaitMins: calculateEstimatedWaitMinutes({
        waitingAheadCount: waitingCount,
        avgServiceMinutes: counter.avgServiceMinutes,
      }),
    });
  }
  return results;
}

export async function issueQueueToken(params: {
  counterId: string;
  userId: string;
  purpose: string;
}) {
  return db.transaction(async (tx) => {
    const counterRows = await tx
      .select()
      .from(serviceCounters)
      .where(eq(serviceCounters.id, params.counterId))
      .limit(1);
    const counter = counterRows[0];
    if (!counter) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Service counter not found.');
    }
    if (counter.status !== 'open') {
      throw new AppError(
        409,
        'COUNTER_CLOSED',
        `Counter "${counter.name}" is currently ${counter.status}.`
      );
    }

    const activeExisting = await tx
      .select()
      .from(queueTokens)
      .where(
        and(
          eq(queueTokens.counterId, counter.id),
          eq(queueTokens.userId, params.userId),
          sql`${queueTokens.status} in ('waiting', 'serving')`
        )
      )
      .limit(1);
    if (activeExisting[0]) {
      throw new AppError(
        409,
        'ALREADY_IN_QUEUE',
        `You already hold active token ${activeExisting[0].tokenNumber} for this counter.`
      );
    }

    const totalCountRows = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(queueTokens)
      .where(eq(queueTokens.counterId, counter.id));
    const nextSeq = (totalCountRows[0]?.total ?? 0) + 10;

    const waitingRows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(queueTokens)
      .where(
        and(
          eq(queueTokens.counterId, counter.id),
          eq(queueTokens.status, 'waiting')
        )
      );
    const waitingAhead = waitingRows[0]?.count ?? 0;
    const estimatedWaitMins = calculateEstimatedWaitMinutes({
      waitingAheadCount: waitingAhead,
      avgServiceMinutes: counter.avgServiceMinutes,
    });
    const waitSavedMins = Math.max(
      5,
      counter.baselineWalkWaitMinutes - Math.min(counter.avgServiceMinutes, 8)
    );

    const inserted = await tx
      .insert(queueTokens)
      .values({
        counterId: counter.id,
        userId: params.userId,
        tokenNumber: formatTokenNumber(counter.code, nextSeq),
        purpose: params.purpose,
        status: 'waiting',
        estimatedWaitMins,
        waitSavedMins,
      })
      .returning();

    return inserted[0];
  });
}

export async function advanceCounterQueue(counterId: string) {
  return db.transaction(async (tx) => {
    const counterRows = await tx
      .select()
      .from(serviceCounters)
      .where(eq(serviceCounters.id, counterId))
      .limit(1);
    const counter = counterRows[0];
    if (!counter) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Service counter not found.');
    }

    const servingRows = await tx
      .select()
      .from(queueTokens)
      .where(
        and(
          eq(queueTokens.counterId, counterId),
          eq(queueTokens.status, 'serving')
        )
      )
      .limit(1);

    if (servingRows[0]) {
      await tx
        .update(queueTokens)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(queueTokens.id, servingRows[0].id));
    }

    const nextRows = await tx
      .select()
      .from(queueTokens)
      .where(
        and(
          eq(queueTokens.counterId, counterId),
          eq(queueTokens.status, 'waiting')
        )
      )
      .orderBy(queueTokens.createdAt)
      .limit(1);

    let calledToken = null;
    if (nextRows[0]) {
      const updated = await tx
        .update(queueTokens)
        .set({ status: 'serving', calledAt: new Date() })
        .where(eq(queueTokens.id, nextRows[0].id))
        .returning();
      calledToken = updated[0];
    }

    return { completedToken: servingRows[0] ?? null, calledToken };
  });
}

export async function cancelQueueToken(tokenId: string, actorUserId: string, isPrivileged: boolean) {
  const rows = await db
    .select()
    .from(queueTokens)
    .where(eq(queueTokens.id, tokenId))
    .limit(1);
  const token = rows[0];
  if (!token) {
    throw new AppError(404, 'TOKEN_NOT_FOUND', 'Queue token not found.');
  }
  if (!isPrivileged && token.userId !== actorUserId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own queue token.');
  }
  if (token.status !== 'waiting') {
    throw new AppError(409, 'CANNOT_CANCEL', 'Only waiting tokens can be cancelled.');
  }
  const updated = await db
    .update(queueTokens)
    .set({ status: 'cancelled' })
    .where(eq(queueTokens.id, tokenId))
    .returning();
  return updated[0];
}

export async function listUserQueueTokens(userId: string) {
  return db
    .select({
      id: queueTokens.id,
      counterId: queueTokens.counterId,
      counterName: serviceCounters.name,
      counterLocation: serviceCounters.location,
      tokenNumber: queueTokens.tokenNumber,
      purpose: queueTokens.purpose,
      status: queueTokens.status,
      estimatedWaitMins: queueTokens.estimatedWaitMins,
      waitSavedMins: queueTokens.waitSavedMins,
      createdAt: queueTokens.createdAt,
      calledAt: queueTokens.calledAt,
      completedAt: queueTokens.completedAt,
    })
    .from(queueTokens)
    .innerJoin(serviceCounters, eq(queueTokens.counterId, serviceCounters.id))
    .where(eq(queueTokens.userId, userId))
    .orderBy(desc(queueTokens.createdAt))
    .limit(10);
}
