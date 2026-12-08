import { describe, expect, it } from 'vitest';
import {
  calculatePredictiveRecurrence,
  computeHotspotRiskScore,
} from '../../src/server/services/blindspotService.ts';
import {
  computeTokenSimilarity,
  tokenizeText,
} from '../../src/server/services/duplicateService.ts';
import {
  hashPassword,
  verifyPassword,
} from '../../src/server/services/password.ts';
import {
  calculateEstimatedWaitMinutes,
  formatTokenNumber,
} from '../../src/server/services/queueService.ts';
import {
  computeEffectiveDailyCap,
  evaluateVerificationEligibility,
} from '../../src/server/services/rewardService.ts';
import { isValidPostgresUrl } from '../../src/db/index.ts';
import { ruleBasedTriage } from '../../src/server/services/triageService.ts';
import { detectImageMagicBytes } from '../../src/server/services/uploadService.ts';

describe('duplicateService', () => {
  it('tokenizes text while stripping stop words and punctuation', () => {
    const tokens = tokenizeText('The water cooler near room 204 is leaking!');
    expect(tokens).toContain('water');
    expect(tokens).toContain('cooler');
    expect(tokens).toContain('leaking');
    expect(tokens).not.toContain('the');
    expect(tokens).not.toContain('near');
  });

  it('computes higher similarity for overlapping fault descriptions', () => {
    const high = computeTokenSimilarity(
      'Water cooler drain valve leaking in corridor',
      'Leaking drain valve on water cooler'
    );
    const low = computeTokenSimilarity(
      'Projector bulb flickering in auditorium',
      'Water cooler drain valve leaking'
    );
    expect(high).toBeGreaterThan(0.5);
    expect(low).toBeLessThan(0.15);
  });
});

describe('triageService deterministic fallback', () => {
  it('routes hostel plumbing leaks to HOSTEL with plumbing category', () => {
    const res = ruleBasedTriage({
      description: 'Pipe leaking in north hostel washroom sink',
    });
    expect(res.category).toBe('plumbing');
    expect(res.departmentCode).toBe('HOSTEL');
    expect(res.source).toBe('rules');
  });

  it('elevates accessibility-critical assets to high severity', () => {
    const res = ruleBasedTriage({
      description: 'Elevator door sensor slow',
      isAccessibilityCritical: true,
    });
    expect(res.category).toBe('accessibility');
    expect(res.severity).toBe('high');
  });
});

describe('blindspotService predictive recurrence & hotspot score', () => {
  it('returns insufficient history when fewer than 2 failures exist', () => {
    const now = new Date('2026-12-07T00:00:00Z');
    const res = calculatePredictiveRecurrence({
      assetId: 'a1',
      assetCode: 'AST-1',
      assetName: 'Pump',
      buildingName: 'North',
      failureTimestamps: [new Date('2026-12-01T00:00:00Z')],
      now,
    });
    expect(res.predictedFailureDays).toBeNull();
    expect(res.riskBand).toBe('low');
  });

  it('predicts recurrence window from 90-day MTBF intervals', () => {
    const now = new Date('2026-12-07T00:00:00Z');
    const res = calculatePredictiveRecurrence({
      assetId: 'a2',
      assetCode: 'WC-204',
      assetName: 'Water Cooler',
      buildingName: 'North Hostel',
      failureTimestamps: [
        new Date('2026-10-20T00:00:00Z'),
        new Date('2026-11-07T00:00:00Z'),
        new Date('2026-11-25T00:00:00Z'),
      ],
      now,
    });
    expect(res.failureCount90d).toBe(3);
    expect(res.avgIntervalDays).toBe(18);
    expect(res.predictedFailureDays).toBe(6);
    expect(res.riskBand).toBe('high');
  });

  it('clamps hotspot risk score at 100', () => {
    expect(
      computeHotspotRiskScore({
        openIssues: 10,
        highOrCriticalOpen: 5,
        overdueAssets: 4,
        recurringAssets: 3,
      })
    ).toBe(100);
  });
});

describe('queueService', () => {
  it('estimates wait time and formats counter tokens cleanly', () => {
    expect(
      calculateEstimatedWaitMinutes({ waitingAheadCount: 3, avgServiceMinutes: 5 })
    ).toBe(20);
    expect(formatTokenNumber('reg', 15)).toBe('REG-015');
  });
});

describe('CampusCredits reward & anti-abuse rules', () => {
  it('reduces daily cap when reliability drops below threshold or suspends at <=10', () => {
    expect(
      computeEffectiveDailyCap({
        reliabilityScore: 95,
        dailyReportLimitOverride: null,
        defaultDailyLimit: 2,
        lowReliabilityThreshold: 50,
        lowReliabilityDailyCap: 1,
      })
    ).toBe(2);

    expect(
      computeEffectiveDailyCap({
        reliabilityScore: 40,
        dailyReportLimitOverride: null,
        defaultDailyLimit: 2,
        lowReliabilityThreshold: 50,
        lowReliabilityDailyCap: 1,
      })
    ).toBe(1);

    expect(
      computeEffectiveDailyCap({
        reliabilityScore: 10,
        dailyReportLimitOverride: null,
        defaultDailyLimit: 2,
        lowReliabilityThreshold: 50,
        lowReliabilityDailyCap: 1,
      })
    ).toBe(0);
  });

  it('blocks staff self-verification and duplicate reward verification', () => {
    const selfVerify = evaluateVerificationEligibility({
      issueStatus: 'pending_verification',
      reportedBy: 'stu-1',
      resolvedBy: 'tech-1',
      duplicateOfId: null,
      isRejectedSpam: false,
      verifierId: 'tech-1',
      verifierRole: 'maintenance_staff',
    });
    expect(selfVerify.allowed).toBe(false);

    const dupVerify = evaluateVerificationEligibility({
      issueStatus: 'pending_verification',
      reportedBy: 'stu-1',
      resolvedBy: 'tech-1',
      duplicateOfId: 'parent-1',
      isRejectedSpam: false,
      verifierId: 'mgr-1',
      verifierRole: 'department_manager',
    });
    expect(dupVerify.allowed).toBe(false);
  });

  it('allows student reporter to confirm an independently logged staff fix', () => {
    const ok = evaluateVerificationEligibility({
      issueStatus: 'pending_verification',
      reportedBy: 'stu-1',
      resolvedBy: 'tech-1',
      duplicateOfId: null,
      isRejectedSpam: false,
      verifierId: 'stu-1',
      verifierRole: 'student',
    });
    expect(ok.allowed).toBe(true);
  });
});

describe('uploadService magic-byte validation & password hashing', () => {
  it('accepts JPEG, PNG, and WebP headers and rejects HTML/SVG spoofing', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = Buffer.from('RIFF1234WEBP', 'ascii');
    const svg = Buffer.from('<svg onload=alert(1)>', 'utf8');

    expect(detectImageMagicBytes(jpeg)).toBe('image/jpeg');
    expect(detectImageMagicBytes(png)).toBe('image/png');
    expect(detectImageMagicBytes(webp)).toBe('image/webp');
    expect(detectImageMagicBytes(svg)).toBeNull();
  });

  it('hashes and verifies scrypt passwords safely', async () => {
    const hash = await hashPassword('CampusSecret123!');
    expect(await verifyPassword('CampusSecret123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);
  });
});

describe('database URL validation', () => {
  it('rejects placeholder or unparseable DATABASE_URL strings and accepts valid postgres URLs', () => {
    expect(isValidPostgresUrl(undefined)).toBe(false);
    expect(isValidPostgresUrl('')).toBe(false);
    expect(isValidPostgresUrl('MY_DATABASE_URL')).toBe(false);
    expect(isValidPostgresUrl('base')).toBe(false);
    expect(isValidPostgresUrl('postgresql://user:pass@base:5432/postgres')).toBe(false);
    expect(isValidPostgresUrl('postgres://postgres:secret@db.example.supabase.co:5432/postgres')).toBe(
      true
    );
  });
});
