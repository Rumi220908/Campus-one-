import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureSchemaInitialized } from '../../src/db/bootstrap.ts';
import { seedDemoData } from '../../src/db/seed.ts';
import { createApp } from '../../src/server/app.ts';

const app = createApp();

describe('CampusOne Hero Loop, CampusCredits & RBAC Integration API', () => {
  let studentCookie = '';
  let staffCookie = '';
  let adminCookie = '';
  let wcAssetId = '';
  let wcBuildingId = '';
  let openWcIssueId = '';
  let pendingVerifyIssueId = '';

  beforeAll(async () => {
    await ensureSchemaInitialized();
    await seedDemoData();

    const sRes = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'student' });
    expect(sRes.status).toBe(200);
    studentCookie = sRes.headers['set-cookie']?.[0] || '';

    const stRes = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'maintenance_staff' });
    expect(stRes.status).toBe(200);
    staffCookie = stRes.headers['set-cookie']?.[0] || '';

    const aRes = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'administrator' });
    expect(aRes.status).toBe(200);
    adminCookie = aRes.headers['set-cookie']?.[0] || '';
  });

  it('GET /api/health confirms connected DB', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.db).toBe('connected');
  });

  it('GET /api/public/assets/:qrToken works with zero authentication', async () => {
    const res = await request(app).get('/api/public/assets/QR-WC-204');
    expect(res.status).toBe(200);
    expect(res.body.asset.assetCode).toBe('WC-NH-204');
    wcAssetId = res.body.asset.id;
    wcBuildingId = res.body.asset.buildingId;
    openWcIssueId = res.body.openIssues[0]?.id;
    expect(openWcIssueId).toBeTruthy();
  });

  it('blocks unauthenticated issue creation (401)', async () => {
    const res = await request(app).post('/api/issues').send({
      buildingId: wcBuildingId,
      category: 'plumbing',
      title: 'Unauthorized leak',
      description: 'Should be rejected without session cookie',
    });
    expect(res.status).toBe(401);
  });

  it('runs hybrid triage preview with deterministic fallback in test env', async () => {
    const res = await request(app)
      .post('/api/issues/triage-preview')
      .set('Cookie', studentCookie)
      .send({
        description: 'Water leaking from drain valve on cooler',
        assetId: wcAssetId,
      });
    expect(res.status).toBe(200);
    expect(res.body.triage.category).toBe('plumbing');
    expect(res.body.triage.source).toBe('rules');
  });

  it('detects duplicate open issue and grants 0 points on confirmation', async () => {
    const dupCheck = await request(app)
      .post('/api/issues/check-duplicates')
      .set('Cookie', studentCookie)
      .send({
        assetId: wcAssetId,
        buildingId: wcBuildingId,
        room: 'Corridor 2B',
        category: 'plumbing',
        title: 'Leaking drain valve on WC-204',
      });
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.body.duplicates.length).toBeGreaterThan(0);

    const confirmRes = await request(app)
      .post(`/api/issues/${openWcIssueId}/confirm`)
      .set('Cookie', studentCookie)
      .send({ note: 'Still leaking today' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.pointsAwarded).toBe(0);
  });

  it('enforces max 2 reports per campus calendar day (3rd report returns 429)', async () => {
    const r1 = await request(app)
      .post('/api/issues')
      .set('Cookie', studentCookie)
      .send({
        buildingId: wcBuildingId,
        room: '101',
        category: 'electrical',
        severity: 'medium',
        title: 'Corridor 101 tube light flickering',
        description: 'Flickering LED fixture near stairwell',
      });
    expect(r1.status).toBe(201);
    expect(r1.body.remainingQuota).toBe(1);

    const r2 = await request(app)
      .post('/api/issues')
      .set('Cookie', studentCookie)
      .send({
        buildingId: wcBuildingId,
        room: '205',
        category: 'structural',
        severity: 'low',
        title: 'Loose door latch in room 205',
        description: 'Door latch catches on frame',
      });
    expect(r2.status).toBe(201);
    expect(r2.body.remainingQuota).toBe(0);

    const r3 = await request(app)
      .post('/api/issues')
      .set('Cookie', studentCookie)
      .send({
        buildingId: wcBuildingId,
        room: '305',
        category: 'plumbing',
        severity: 'medium',
        title: 'Third report same day must fail',
        description: 'Testing anti-spam daily cap enforcement',
      });
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('DAILY_LIMIT_REACHED');
    expect(r3.body.error.details.remainingQuota).toBe(0);
  });

  it('blocks staff self-verification and awards +10 pts on independent verification', async () => {
    const listRes = await request(app)
      .get('/api/issues?status=pending_verification')
      .set('Cookie', studentCookie);
    expect(listRes.status).toBe(200);
    pendingVerifyIssueId = listRes.body.issues[0]?.id;
    expect(pendingVerifyIssueId).toBeTruthy();

    // Staff who repaired cannot verify own fix
    const staffVerify = await request(app)
      .post(`/api/issues/${pendingVerifyIssueId}/verify`)
      .set('Cookie', staffCookie)
      .send({ decision: 'approve' });
    expect(staffVerify.status).toBe(403);

    // Student reporter confirms staff repair -> awards +10 pts (40 -> 50)
    const studentVerify = await request(app)
      .post(`/api/issues/${pendingVerifyIssueId}/verify`)
      .set('Cookie', studentCookie)
      .send({ decision: 'approve' });
    expect(studentVerify.status).toBe(200);
    expect(studentVerify.body.pointsAwarded).toBe(10);
    expect(studentVerify.body.user.pointsBalance).toBe(50);
  });

  it('redeems a 50-pt beverage voucher and enforces single-use consumption at Vending Simulator', async () => {
    const catRes = await request(app).get('/api/rewards/catalog');
    const coffee = catRes.body.catalog.find(
      (b: { pointsCost: number }) => b.pointsCost === 50
    );
    expect(coffee).toBeTruthy();

    const redeemRes = await request(app)
      .post('/api/rewards/redeem')
      .set('Cookie', studentCookie)
      .send({ beverageId: coffee.id });
    expect(redeemRes.status).toBe(201);
    const voucherCode = redeemRes.body.voucher.code;
    expect(redeemRes.body.newBalance).toBe(0);

    // First vending scan succeeds
    const scan1 = await request(app)
      .post('/api/vending/validate-consume')
      .send({ code: voucherCode, terminalId: 'VM-TEST-01' });
    expect(scan1.status).toBe(200);
    expect(scan1.body.dispensed).toBe(true);

    // Second scan is rejected (single-use atomic lock)
    const scan2 = await request(app)
      .post('/api/vending/validate-consume')
      .send({ code: voucherCode, terminalId: 'VM-TEST-01' });
    expect(scan2.status).toBe(409);
    expect(scan2.body.error.code).toBe('VOUCHER_ALREADY_CONSUMED');
  });

  it('enforces RBAC on admin endpoints and supports QueueLess tokens', async () => {
    const forbidden = await request(app)
      .get('/api/admin/users')
      .set('Cookie', studentCookie);
    expect(forbidden.status).toBe(403);

    const allowed = await request(app)
      .get('/api/admin/users')
      .set('Cookie', adminCookie);
    expect(allowed.status).toBe(200);
    expect(allowed.body.users.length).toBeGreaterThanOrEqual(4);

    const counters = await request(app).get('/api/queue/counters');
    expect(counters.status).toBe(200);
    const tokenRes = await request(app)
      .post('/api/queue/tokens')
      .set('Cookie', studentCookie)
      .send({
        counterId: counters.body.counters[0].id,
        purpose: 'Transcript Pickup',
      });
    expect(tokenRes.status).toBe(201);

    // Staff cannot cancel student's token without manager/admin role
    const staffCancel = await request(app)
      .post(`/api/queue/tokens/${tokenRes.body.token.id}/cancel`)
      .set('Cookie', staffCookie)
      .send({});
    expect(staffCancel.status).toBe(403);
  });

  it('penalizes reporter reliability on spam rejection and enforces admin points reversal', async () => {
    const issuesRes = await request(app)
      .get('/api/issues?status=open')
      .set('Cookie', adminCookie);
    const targetIssue = issuesRes.body.issues.find(
      (i: { reportedBy: string; title: string }) =>
        i.title === 'Loose door latch in room 205'
    );
    expect(targetIssue).toBeTruthy();

    const spamRes = await request(app)
      .post(`/api/issues/${targetIssue.id}/verify`)
      .set('Cookie', adminCookie)
      .send({ decision: 'reject_spam', notes: 'Duplicate prank test' });
    expect(spamRes.status).toBe(200);
    expect(spamRes.body.reporterReliabilityScore).toBeLessThan(100);

    const reverseRes = await request(app)
      .post('/api/admin/rewards/reverse')
      .set('Cookie', adminCookie)
      .send({
        userId: targetIssue.reportedBy,
        amount: 5,
        reason: 'Audit verification test adjustment',
      });
    expect(reverseRes.status).toBe(201);
    expect(reverseRes.body.entry.entryType).toBe('reversal');
    expect(reverseRes.body.entry.delta).toBe(-5);
  });

  it('computes Blindspot KPIs, hotspots, and weekly digest accurately', async () => {
    const res = await request(app).get('/api/public/overview');
    expect(res.status).toBe(200);
    expect(res.body.impactMetrics.verifiedReportRatePct).toBeGreaterThanOrEqual(0);
    expect(res.body.impactMetrics.rewardsRedeemedCount).toBeGreaterThanOrEqual(1);
    expect(res.body.hotspots.length).toBeGreaterThan(0);
    expect(res.body.weeklyDigest?.digestText).toBeTruthy();
  });

  it('blocks unauthenticated image uploads (401) and validates magic bytes when signed in', async () => {
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);

    const anonUpload = await request(app)
      .post('/api/uploads/image')
      .attach('file', validPng, { filename: 'leak.png', contentType: 'image/png' });
    expect(anonUpload.status).toBe(401);

    const spoofed = Buffer.from('<svg onload=alert(1)>', 'utf8');
    const badUpload = await request(app)
      .post('/api/uploads/image')
      .set('Cookie', studentCookie)
      .attach('file', spoofed, { filename: 'spoof.png', contentType: 'image/png' });
    expect(badUpload.status).toBe(400);

    const okUpload = await request(app)
      .post('/api/uploads/image')
      .set('Cookie', studentCookie)
      .attach('file', validPng, { filename: 'leak.png', contentType: 'image/png' });
    expect(okUpload.status).toBe(201);
    expect(okUpload.body.mimeType).toBe('image/png');
  });
});
