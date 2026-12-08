import { count } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaInitialized } from './bootstrap.ts';
import {
  assetInspections,
  assets,
  beverageCatalog,
  buildings,
  departments,
  issues,
  maintenanceLogs,
  pointsLedger,
  queueTokens,
  rewardConfig,
  rewardVouchers,
  serviceCounters,
  users,
} from './schema.ts';
import { hashPassword } from '../server/services/password.ts';

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 3_600_000);
}

function campusDayString(date: Date, timeZone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
}

let seedPromise: Promise<void> | null = null;

export async function seedDemoData(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = (async () => {
    await ensureSchemaInitialized();

    const existingUsers = await db.select({ total: count() }).from(users);
    if ((existingUsers[0]?.total ?? 0) > 0) {
      return;
    }

    const demoPassHash = await hashPassword('CampusDemo2026!');

    const insertedDepts = await db
      .insert(departments)
      .values([
        { code: 'FAC', name: 'Facilities & Plumbing' },
        { code: 'ELEC', name: 'Electrical & HVAC' },
        { code: 'IT', name: 'Campus IT & AV' },
        { code: 'HOSTEL', name: 'Hostel Operations' },
        { code: 'ACAD', name: 'Academic Services' },
      ])
      .returning();

    const deptByCode = Object.fromEntries(insertedDepts.map((d) => [d.code, d]));

    const insertedBuildings = await db
      .insert(buildings)
      .values([
        {
          code: 'NH-A',
          name: 'North Hostel Block A',
          zone: 'North Campus',
          floors: 5,
          hasVerifiedRamp: true,
          liftOperational: true,
          accessibilityNotes: 'Step-free east ramp; elevator servicing floors 1-5.',
        },
        {
          code: 'EH-B',
          name: 'East Hostel Block B',
          zone: 'East Campus',
          floors: 4,
          hasVerifiedRamp: true,
          liftOperational: true,
          accessibilityNotes: 'Ground floor ramp verified.',
        },
        {
          code: 'LIB',
          name: 'Central Library',
          zone: 'Academic Core',
          floors: 4,
          hasVerifiedRamp: true,
          liftOperational: true,
          accessibilityNotes: 'Primary accessible elevator & tactile lobby paths.',
        },
        {
          code: 'SCI',
          name: 'Science & Robotics Lab',
          zone: 'Academic Core',
          floors: 3,
          hasVerifiedRamp: true,
          liftOperational: true,
          accessibilityNotes: 'Lab wing freight & passenger lift verified.',
        },
        {
          code: 'SU',
          name: 'Student Union & Dining',
          zone: 'Central Plaza',
          floors: 2,
          hasVerifiedRamp: true,
          liftOperational: true,
          accessibilityNotes: 'West entrance ramp + vending concourse.',
        },
      ])
      .returning();

    const bldgByCode = Object.fromEntries(insertedBuildings.map((b) => [b.code, b]));

    const insertedUsers = await db
      .insert(users)
      .values([
        {
          email: 'aarav.student@campusone.edu',
          passwordHash: demoPassHash,
          fullName: 'Aarav Mehta (Demo Student)',
          role: 'student',
          departmentId: deptByCode['ACAD'].id,
          campusIdNumber: 'STU-2026-0412',
          phone: '+91 98201 11402',
          avatarInitials: 'AM',
          reliabilityScore: 98,
          leaderboardOptIn: true,
          isDemo: true,
        },
        {
          email: 'sana.student@campusone.edu',
          passwordHash: demoPassHash,
          fullName: 'Sana Verma',
          role: 'student',
          departmentId: deptByCode['ACAD'].id,
          campusIdNumber: 'STU-2026-0891',
          avatarInitials: 'SV',
          reliabilityScore: 95,
          leaderboardOptIn: true,
          isDemo: true,
        },
        {
          email: 'kabir.student@campusone.edu',
          passwordHash: demoPassHash,
          fullName: 'Kabir Nair',
          role: 'student',
          departmentId: deptByCode['ACAD'].id,
          campusIdNumber: 'STU-2026-1120',
          avatarInitials: 'KN',
          reliabilityScore: 92,
          leaderboardOptIn: true,
          isDemo: true,
        },
        {
          email: 'maya.tech@campusone.edu',
          passwordHash: demoPassHash,
          fullName: 'Maya Patel (Demo Tech)',
          role: 'maintenance_staff',
          departmentId: deptByCode['FAC'].id,
          campusIdNumber: 'STF-FAC-019',
          phone: '+91 98201 44510',
          avatarInitials: 'MP',
          reliabilityScore: 100,
          isDemo: true,
        },
        {
          email: 'rohan.mgr@campusone.edu',
          passwordHash: demoPassHash,
          fullName: 'Rohan Kulkarni (Demo Manager)',
          role: 'department_manager',
          departmentId: deptByCode['FAC'].id,
          campusIdNumber: 'MGR-FAC-004',
          avatarInitials: 'RK',
          reliabilityScore: 100,
          isDemo: true,
        },
        {
          email: 'priya.admin@campusone.edu',
          passwordHash: demoPassHash,
          fullName: 'Priya Deshmukh (Demo Admin)',
          role: 'administrator',
          departmentId: deptByCode['ACAD'].id,
          campusIdNumber: 'ADM-001',
          avatarInitials: 'PD',
          reliabilityScore: 100,
          isDemo: true,
        },
      ])
      .returning();

    const aarav = insertedUsers[0];
    const sana = insertedUsers[1];
    const kabir = insertedUsers[2];
    const maya = insertedUsers[3];
    const priya = insertedUsers[5];

    await db.insert(rewardConfig).values({
      id: 1,
      pointsPerVerifiedReport: 10,
      duplicateConfirmPoints: 0,
      dailyReportLimit: 2,
      lowReliabilityThreshold: 50,
      lowReliabilityDailyCap: 1,
      spamPenaltyPoints: 20,
      voucherTtlMinutes: 30,
      campusTimezone: 'Asia/Kolkata',
      updatedBy: priya.id,
    });

    const insertedAssets = await db
      .insert(assets)
      .values([
        {
          assetCode: 'WC-NH-204',
          qrToken: 'QR-WC-204',
          name: 'Water Cooler WC-204',
          category: 'plumbing',
          buildingId: bldgByCode['NH-A'].id,
          departmentId: deptByCode['FAC'].id,
          floor: '2nd Floor',
          room: 'Corridor 2B',
          status: 'under_maintenance',
          isAccessibilityCritical: false,
          inspectionIntervalDays: 30,
          lastInspectedAt: daysAgo(42),
          nextInspectionDue: daysAgo(12),
          predictiveFailureDays: 6,
          predictiveRiskBand: 'high',
          predictiveExplanation:
            '3 failures averaged 18 days apart; last failure 12 days ago -> likely within ~6 days.',
          lastScoredAt: new Date(),
        },
        {
          assetCode: 'LIFT-LIB-01',
          qrToken: 'QR-LIFT-LIB1',
          name: 'Central Library Accessible Elevator #1',
          category: 'accessibility',
          buildingId: bldgByCode['LIB'].id,
          departmentId: deptByCode['ELEC'].id,
          floor: 'All Floors',
          room: 'Main Lobby',
          status: 'operational',
          isAccessibilityCritical: true,
          inspectionIntervalDays: 14,
          lastInspectedAt: daysAgo(5),
          nextInspectionDue: daysAgo(-9),
          predictiveFailureDays: 24,
          predictiveRiskBand: 'medium',
          predictiveExplanation:
            '2 door-sensor alerts averaged 29 days apart; monitored after recent calibration.',
          lastScoredAt: new Date(),
        },
        {
          assetCode: 'CHIL-SCI-02',
          qrToken: 'QR-HVAC-S102',
          name: 'Robotics Lab Chiller Unit #2',
          category: 'hvac',
          buildingId: bldgByCode['SCI'].id,
          departmentId: deptByCode['ELEC'].id,
          floor: '1st Floor',
          room: 'Lab 102',
          status: 'needs_inspection',
          isAccessibilityCritical: false,
          inspectionIntervalDays: 30,
          lastInspectedAt: daysAgo(37),
          nextInspectionDue: daysAgo(7),
          predictiveFailureDays: 11,
          predictiveRiskBand: 'medium',
          predictiveExplanation:
            '2 thermal trips in 50 days; overdue 30-day coil inspection.',
          lastScoredAt: new Date(),
        },
        {
          assetCode: 'PROJ-SU-01',
          qrToken: 'QR-PROJ-SU',
          name: 'Student Union Townhall Projector',
          category: 'it_av',
          buildingId: bldgByCode['SU'].id,
          departmentId: deptByCode['IT'].id,
          floor: '1st Floor',
          room: 'Main Hall',
          status: 'operational',
          isAccessibilityCritical: false,
          inspectionIntervalDays: 60,
          lastInspectedAt: daysAgo(14),
          nextInspectionDue: daysAgo(-46),
          predictiveFailureDays: null,
          predictiveRiskBand: 'low',
          predictiveExplanation: 'Insufficient repeat failures; operating nominally.',
          lastScoredAt: new Date(),
        },
        {
          assetCode: 'PUMP-EH-03',
          qrToken: 'QR-PUMP-EH03',
          name: 'East Hostel Booster Pump #3',
          category: 'plumbing',
          buildingId: bldgByCode['EH-B'].id,
          departmentId: deptByCode['HOSTEL'].id,
          floor: 'Basement',
          room: 'Utility Bay B',
          status: 'operational',
          isAccessibilityCritical: false,
          inspectionIntervalDays: 21,
          lastInspectedAt: daysAgo(31),
          nextInspectionDue: daysAgo(10),
          predictiveFailureDays: 8,
          predictiveRiskBand: 'high',
          predictiveExplanation:
            '3 pressure faults in 64 days; inspection overdue by 10 days.',
          lastScoredAt: new Date(),
        },
        {
          assetCode: 'RAMP-SU-W',
          qrToken: 'QR-RAMP-SU',
          name: 'West Entrance Tactile Ramp & Rail',
          category: 'accessibility',
          buildingId: bldgByCode['SU'].id,
          departmentId: deptByCode['FAC'].id,
          floor: 'Ground',
          room: 'West Entry',
          status: 'operational',
          isAccessibilityCritical: true,
          inspectionIntervalDays: 45,
          lastInspectedAt: daysAgo(10),
          nextInspectionDue: daysAgo(-35),
          predictiveFailureDays: null,
          predictiveRiskBand: 'low',
          predictiveExplanation: 'Verified step-free access with zero open alerts.',
          lastScoredAt: new Date(),
        },
      ])
      .returning();

    const assetByQr = Object.fromEntries(insertedAssets.map((a) => [a.qrToken, a]));

    const insertedIssues = await db
      .insert(issues)
      .values([
        // Open issue on WC-204 (triggers duplicate detector during live Hero Loop demo!)
        {
          ticketNumber: 'FT-2026-1041',
          assetId: assetByQr['QR-WC-204'].id,
          buildingId: bldgByCode['NH-A'].id,
          departmentId: deptByCode['FAC'].id,
          room: 'Corridor 2B',
          category: 'plumbing',
          title: 'Leaking drain valve and warm water output on WC-204',
          description:
            'Water pooling under the 2nd floor cooler near room 204 and compressor stays warm.',
          severity: 'high',
          status: 'open',
          reportedBy: sana.id,
          reportCount: 2,
          aiTriageSource: 'rules',
          aiSuggestedCategory: 'plumbing',
          aiSuggestedSeverity: 'high',
          aiSuggestedDepartmentId: deptByCode['FAC'].id,
          aiConfidence: 0.91,
          reportedDayCampus: campusDayString(hoursAgo(5)),
          createdAt: hoursAgo(5),
        },
        // Pending verification issue reported by Aarav & fixed by Maya (lets judge confirm -> hit 50 pts!)
        {
          ticketNumber: 'FT-2026-1040',
          assetId: assetByQr['QR-LIFT-LIB1'].id,
          buildingId: bldgByCode['LIB'].id,
          departmentId: deptByCode['ELEC'].id,
          room: 'Main Lobby',
          category: 'accessibility',
          title: 'Library elevator #1 floor-2 chime muted and door sensor sluggish',
          description:
            'Braille button panel light flickered and door took 6 seconds to close on 2nd floor.',
          severity: 'high',
          status: 'pending_verification',
          reportedBy: aarav.id,
          assignedTo: maya.id,
          resolvedBy: maya.id,
          resolutionNotes:
            'Cleaned optical door curtain sensor, replaced 2nd-floor chime relay, tested 10 cycles.',
          aiTriageSource: 'gemini',
          aiSuggestedCategory: 'accessibility',
          aiSuggestedSeverity: 'high',
          aiSuggestedDepartmentId: deptByCode['ELEC'].id,
          aiConfidence: 0.94,
          reportedDayCampus: campusDayString(daysAgo(1)),
          createdAt: daysAgo(1),
          assignedAt: hoursAgo(18),
          resolvedAt: hoursAgo(3),
        },
        // Historical & verified issues for Aarav (40 pts = 4 verified issues!) + MTBF recurrence data
        {
          ticketNumber: 'FT-2026-1035',
          assetId: assetByQr['QR-WC-204'].id,
          buildingId: bldgByCode['NH-A'].id,
          departmentId: deptByCode['FAC'].id,
          room: 'Corridor 2B',
          category: 'plumbing',
          title: 'Cooler WC-204 inlet pipe seepage',
          description: 'Slow drip from copper compression fitting.',
          severity: 'medium',
          status: 'verified_closed',
          reportedBy: aarav.id,
          assignedTo: maya.id,
          resolvedBy: maya.id,
          verifiedBy: priya.id,
          resolutionNotes: 'Replaced compression ferrule and pressure tested.',
          reportedDayCampus: campusDayString(daysAgo(12)),
          createdAt: daysAgo(12),
          assignedAt: daysAgo(12),
          resolvedAt: new Date(daysAgo(12).getTime() + 10 * 3_600_000),
          verifiedAt: daysAgo(11),
        },
        {
          ticketNumber: 'FT-2026-1029',
          assetId: assetByQr['QR-WC-204'].id,
          buildingId: bldgByCode['NH-A'].id,
          departmentId: deptByCode['FAC'].id,
          room: 'Corridor 2B',
          category: 'plumbing',
          title: 'Cooler WC-204 float valve overflow',
          description: 'Overflow tray filling continuously.',
          severity: 'high',
          status: 'verified_closed',
          reportedBy: aarav.id,
          assignedTo: maya.id,
          resolvedBy: maya.id,
          verifiedBy: priya.id,
          resolutionNotes: 'Installed new brass float assembly.',
          reportedDayCampus: campusDayString(daysAgo(30)),
          createdAt: daysAgo(30),
          assignedAt: daysAgo(30),
          resolvedAt: new Date(daysAgo(30).getTime() + 14 * 3_600_000),
          verifiedAt: daysAgo(29),
        },
        {
          ticketNumber: 'FT-2026-1021',
          assetId: assetByQr['QR-CHIL-SCI-02']?.id ?? assetByQr['QR-HVAC-S102'].id,
          buildingId: bldgByCode['SCI'].id,
          departmentId: deptByCode['ELEC'].id,
          room: 'Lab 102',
          category: 'hvac',
          title: 'Lab 102 chiller fan vibration alarm',
          description: 'High vibration warning on condenser fan #2.',
          severity: 'medium',
          status: 'verified_closed',
          reportedBy: aarav.id,
          assignedTo: maya.id,
          resolvedBy: maya.id,
          verifiedBy: priya.id,
          resolutionNotes: 'Balanced fan mount and cleared condenser fins.',
          reportedDayCampus: campusDayString(daysAgo(16)),
          createdAt: daysAgo(16),
          assignedAt: daysAgo(16),
          resolvedAt: new Date(daysAgo(16).getTime() + 12 * 3_600_000),
          verifiedAt: daysAgo(15),
        },
        {
          ticketNumber: 'FT-2026-1018',
          assetId: assetByQr['QR-PUMP-EH03'].id,
          buildingId: bldgByCode['EH-B'].id,
          departmentId: deptByCode['HOSTEL'].id,
          room: 'Utility Bay B',
          category: 'plumbing',
          title: 'East Hostel pump pressure drop on floor 3',
          description: 'Low water pressure during morning peak.',
          severity: 'high',
          status: 'verified_closed',
          reportedBy: aarav.id,
          assignedTo: maya.id,
          resolvedBy: maya.id,
          verifiedBy: priya.id,
          resolutionNotes: 'Bled air lock and calibrated pressure switch.',
          reportedDayCampus: campusDayString(daysAgo(21)),
          createdAt: daysAgo(21),
          assignedAt: daysAgo(21),
          resolvedAt: new Date(daysAgo(21).getTime() + 16 * 3_600_000),
          verifiedAt: daysAgo(20),
        },
        // Open hostel plumbing issues so Weekly Digest highlights hostels holding majority of plumbing issues
        {
          ticketNumber: 'FT-2026-1042',
          assetId: assetByQr['QR-PUMP-EH03'].id,
          buildingId: bldgByCode['EH-B'].id,
          departmentId: deptByCode['HOSTEL'].id,
          room: 'Washroom 3A',
          category: 'plumbing',
          title: 'East Hostel 3A sink tap cartridge leaking',
          description: 'Continuous stream even when valve is closed.',
          severity: 'medium',
          status: 'assigned',
          reportedBy: kabir.id,
          assignedTo: maya.id,
          reportedDayCampus: campusDayString(daysAgo(2)),
          createdAt: daysAgo(2),
          assignedAt: daysAgo(1),
        },
        {
          ticketNumber: 'FT-2026-1043',
          assetId: assetByQr['QR-WC-204'].id,
          buildingId: bldgByCode['NH-A'].id,
          departmentId: deptByCode['FAC'].id,
          room: 'Washroom 1C',
          category: 'plumbing',
          title: 'North Hostel 1C pipe joint seepage',
          description: 'Damp wall and slow puddle near main riser.',
          severity: 'high',
          status: 'open',
          reportedBy: sana.id,
          reportedDayCampus: campusDayString(daysAgo(1)),
          createdAt: daysAgo(1),
        },
        // Pre-CampusOne historical baseline tickets (>35 days ago, slow MTTR 64-72h, repeat failures)
        {
          ticketNumber: 'FT-BASE-0901',
          assetId: assetByQr['QR-WC-204'].id,
          buildingId: bldgByCode['NH-A'].id,
          departmentId: deptByCode['FAC'].id,
          room: 'Corridor 2B',
          category: 'plumbing',
          title: '[Baseline] Water cooler leak pre-QR deployment',
          description: 'Logged via paper register before QR deployment.',
          severity: 'medium',
          status: 'verified_closed',
          reportedBy: sana.id,
          resolvedBy: maya.id,
          verifiedBy: priya.id,
          isHistoricalBaseline: true,
          reportedDayCampus: campusDayString(daysAgo(48)),
          createdAt: daysAgo(48),
          resolvedAt: new Date(daysAgo(48).getTime() + 68 * 3_600_000),
          verifiedAt: daysAgo(45),
        },
        {
          ticketNumber: 'FT-BASE-0902',
          assetId: assetByQr['QR-PUMP-EH03'].id,
          buildingId: bldgByCode['EH-B'].id,
          departmentId: deptByCode['HOSTEL'].id,
          room: 'Utility Bay B',
          category: 'plumbing',
          title: '[Baseline] East Hostel booster pump cavitation',
          description: 'Reported via email chain; delayed routing.',
          severity: 'high',
          status: 'verified_closed',
          reportedBy: kabir.id,
          resolvedBy: maya.id,
          verifiedBy: priya.id,
          isHistoricalBaseline: true,
          reportedDayCampus: campusDayString(daysAgo(54)),
          createdAt: daysAgo(54),
          resolvedAt: new Date(daysAgo(54).getTime() + 72 * 3_600_000),
          verifiedAt: daysAgo(50),
        },
      ])
      .returning();

    // Seed maintenance logs & inspections
    await db.insert(maintenanceLogs).values([
      {
        assetId: assetByQr['QR-WC-204'].id,
        issueId: insertedIssues[2].id,
        performedBy: maya.id,
        actionType: 'repair',
        summary: 'Replaced 12mm copper compression ferrule and sanitized reservoir.',
        partsUsed: '12mm Brass Ferrule, Food-grade Silicone Seal',
        costCents: 1850,
        createdAt: daysAgo(12),
      },
      {
        assetId: assetByQr['QR-WC-204'].id,
        issueId: insertedIssues[3].id,
        performedBy: maya.id,
        actionType: 'repair',
        summary: 'Swapped worn float valve and flushed sediment trap.',
        partsUsed: 'Brass Float Valve Kit',
        costCents: 3200,
        createdAt: daysAgo(30),
      },
      {
        assetId: assetByQr['QR-LIFT-LIB1'].id,
        issueId: insertedIssues[1].id,
        performedBy: maya.id,
        actionType: 'repair',
        summary: 'Cleaned optical door curtain sensor and replaced floor-2 chime relay.',
        partsUsed: '24V Relay Module',
        costCents: 2400,
        createdAt: hoursAgo(3),
      },
    ]);

    await db.insert(assetInspections).values([
      {
        assetId: assetByQr['QR-LIFT-LIB1'].id,
        inspectorId: maya.id,
        result: 'pass',
        notes: 'Emergency phone, floor leveling, and Braille console verified.',
        inspectedAt: daysAgo(5),
      },
      {
        assetId: assetByQr['QR-WC-204'].id,
        inspectorId: maya.id,
        result: 'attention',
        notes: 'Descaling overdue; mild valve wear noted.',
        inspectedAt: daysAgo(42),
      },
    ]);

    // Seed append-only points ledger: Aarav = 40 pts (4 * 10), Sana = 60 pts (redeemed 1 coffee -> 10 pts left? Wait let's make Sana 70-50=20, Kabir 30)
    await db.insert(pointsLedger).values([
      {
        userId: aarav.id,
        entryType: 'earn',
        delta: 10,
        reason: 'Verified fix for FT-2026-1018 (East Hostel Booster Pump)',
        issueId: insertedIssues[5].id,
        actorId: priya.id,
        createdAt: daysAgo(20),
      },
      {
        userId: aarav.id,
        entryType: 'earn',
        delta: 10,
        reason: 'Verified fix for FT-2026-1021 (Lab 102 Chiller)',
        issueId: insertedIssues[4].id,
        actorId: priya.id,
        createdAt: daysAgo(15),
      },
      {
        userId: aarav.id,
        entryType: 'earn',
        delta: 10,
        reason: 'Verified fix for FT-2026-1029 (WC-204 Float Valve)',
        issueId: insertedIssues[3].id,
        actorId: priya.id,
        createdAt: daysAgo(29),
      },
      {
        userId: aarav.id,
        entryType: 'earn',
        delta: 10,
        reason: 'Verified fix for FT-2026-1035 (WC-204 Inlet Seepage)',
        issueId: insertedIssues[2].id,
        actorId: priya.id,
        createdAt: daysAgo(11),
      },
      {
        userId: sana.id,
        entryType: 'earn',
        delta: 60,
        reason: 'Verified campus infrastructure contributions (6 issues)',
        actorId: priya.id,
        createdAt: daysAgo(6),
      },
      {
        userId: kabir.id,
        entryType: 'earn',
        delta: 30,
        reason: 'Verified campus infrastructure contributions (3 issues)',
        actorId: priya.id,
        createdAt: daysAgo(4),
      },
    ]);

    const beverages = await db
      .insert(beverageCatalog)
      .values([
        {
          name: 'Iced Cold Brew Coffee',
          description: 'Single-origin cold brew from Student Union Vending Bay A (300ml).',
          pointsCost: 50,
          stockQty: 18,
          dailyLimitPerUser: 1,
          isActive: true,
        },
        {
          name: 'Fresh Mango Smoothie',
          description: 'Chilled Alphonso mango blend, zero added sugar (250ml).',
          pointsCost: 55,
          stockQty: 12,
          dailyLimitPerUser: 1,
          isActive: true,
        },
        {
          name: 'Matcha Oat Latte',
          description: 'Ceremonial matcha with oat milk, Library Kiosk #2 (250ml).',
          pointsCost: 60,
          stockQty: 9,
          dailyLimitPerUser: 1,
          isActive: true,
        },
        {
          name: 'Citrus Electrolyte Cooler',
          description: 'Sparkling lime & mineral hydration bottle (500ml).',
          pointsCost: 50,
          stockQty: 24,
          dailyLimitPerUser: 2,
          isActive: true,
        },
      ])
      .returning();

    // Seed 1 consumed voucher so rewardsRedeemedCount > 0 on dashboard
    const consumedVoucher = await db
      .insert(rewardVouchers)
      .values({
        userId: sana.id,
        beverageId: beverages[0].id,
        code: 'CC-DEMO88',
        qrPayload: JSON.stringify({ code: 'CC-DEMO88', beverage: beverages[0].name }),
        pointsSpent: 50,
        status: 'consumed',
        expiresAt: daysAgo(2),
        consumedAt: daysAgo(2),
        terminalId: 'VM-STUDENT-UNION-01',
        createdAt: daysAgo(2),
      })
      .returning();

    await db.insert(pointsLedger).values({
      userId: sana.id,
      entryType: 'redeem',
      delta: -50,
      reason: 'Redeemed Iced Cold Brew Coffee (Voucher CC-DEMO88)',
      voucherId: consumedVoucher[0].id,
      actorId: sana.id,
      createdAt: daysAgo(2),
    });

    // Seed lightweight QueueLess counters & tokens
    const counters = await db
      .insert(serviceCounters)
      .values([
        {
          code: 'REG',
          name: 'Registrar & Student ID Desk',
          departmentId: deptByCode['ACAD'].id,
          location: 'Admin Block · Window 1',
          status: 'open',
          avgServiceMinutes: 5,
          baselineWalkWaitMinutes: 26,
        },
        {
          code: 'AID',
          name: 'Financial Aid & Scholarship Office',
          departmentId: deptByCode['ACAD'].id,
          location: 'Admin Block · Window 3',
          status: 'open',
          avgServiceMinutes: 7,
          baselineWalkWaitMinutes: 28,
        },
        {
          code: 'HOS',
          name: 'Hostel Allocation & Keys Desk',
          departmentId: deptByCode['HOSTEL'].id,
          location: 'Student Union · Counter B',
          status: 'open',
          avgServiceMinutes: 4,
          baselineWalkWaitMinutes: 20,
        },
      ])
      .returning();

    await db.insert(queueTokens).values([
      {
        counterId: counters[0].id,
        userId: sana.id,
        tokenNumber: 'REG-014',
        purpose: 'Smart ID Card Re-issue',
        status: 'completed',
        estimatedWaitMins: 5,
        waitSavedMins: 21,
        createdAt: hoursAgo(4),
        calledAt: new Date(hoursAgo(4).getTime() + 5 * 60_000),
        completedAt: new Date(hoursAgo(4).getTime() + 10 * 60_000),
      },
      {
        counterId: counters[1].id,
        userId: kabir.id,
        tokenNumber: 'AID-009',
        purpose: 'Semester Stipend Verification',
        status: 'completed',
        estimatedWaitMins: 7,
        waitSavedMins: 21,
        createdAt: hoursAgo(2),
        calledAt: new Date(hoursAgo(2).getTime() + 7 * 60_000),
        completedAt: new Date(hoursAgo(2).getTime() + 13 * 60_000),
      },
      {
        counterId: counters[0].id,
        userId: kabir.id,
        tokenNumber: 'REG-015',
        purpose: 'Bonafide Certificate',
        status: 'waiting',
        estimatedWaitMins: 5,
        waitSavedMins: 21,
        createdAt: hoursAgo(0.2),
      },
    ]);
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

export function resetSeedFlagForTest(): void {
  seedPromise = null;
}
