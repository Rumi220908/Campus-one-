import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { issues } from '../../db/schema.ts';
import { DuplicateCandidate, IssueCategory, IssueSeverity, IssueStatus } from '../../shared/types.ts';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'near',
  'this',
  'that',
  'not',
  'working',
  'broken',
  'issue',
  'problem',
  'room',
  'floor',
]);

export function tokenizeText(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

export function computeTokenSimilarity(textA: string, textB: string): number {
  const tokensA = new Set(tokenizeText(textA));
  const tokensB = new Set(tokenizeText(textB));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) {
      intersection += 1;
    }
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export async function findDuplicateCandidates(params: {
  assetId?: string | null;
  buildingId: string;
  room?: string;
  category: IssueCategory;
  title: string;
  description?: string;
}): Promise<DuplicateCandidate[]> {
  const fourteenDaysAgo = new Date(Date.now() - 14 * 86_400_000);
  const openStatuses: IssueStatus[] = [
    'open',
    'assigned',
    'in_progress',
    'pending_verification',
  ];

  const rows = await db
    .select()
    .from(issues)
    .where(
      and(
        eq(issues.buildingId, params.buildingId),
        inArray(issues.status, openStatuses),
        gte(issues.createdAt, fourteenDaysAgo)
      )
    )
    .orderBy(desc(issues.createdAt))
    .limit(30);

  const queryText = `${params.title} ${params.description || ''}`;
  const candidates: DuplicateCandidate[] = [];

  for (const row of rows) {
    if (row.duplicateOfId) {
      continue;
    }

    const sameAsset = Boolean(params.assetId && row.assetId === params.assetId);
    const sameCategory = row.category === params.category;
    const sameRoom = Boolean(
      params.room &&
        row.room &&
        params.room.trim().toLowerCase() === row.room.trim().toLowerCase()
    );

    const textSimilarity = computeTokenSimilarity(
      queryText,
      `${row.title} ${row.description}`
    );

    let score = 0;
    let reason = '';

    if (sameAsset) {
      score = Math.min(0.98, 0.72 + textSimilarity * 0.26);
      reason = 'Same QR-tagged asset with active open ticket';
    } else if (sameCategory && sameRoom) {
      score = Math.min(0.95, 0.62 + textSimilarity * 0.33);
      reason = 'Same room and category within 14 days';
    } else if (sameCategory && textSimilarity >= 0.25) {
      score = 0.45 + textSimilarity * 0.45;
      reason = 'Similar open issue in same building';
    }

    if (score >= 0.55) {
      candidates.push({
        id: row.id,
        ticketNumber: row.ticketNumber,
        title: row.title,
        status: row.status as IssueStatus,
        severity: row.severity as IssueSeverity,
        reportCount: row.reportCount,
        similarityScore: Number(score.toFixed(2)),
        matchReason: reason,
        createdAt: row.createdAt.toISOString(),
      });
    }
  }

  return candidates.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 3);
}
