import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const buildings = pgTable('buildings', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 140 }).notNull(),
  zone: varchar('zone', { length: 60 }).notNull(),
  floors: integer('floors').notNull().default(3),
  hasVerifiedRamp: boolean('has_verified_ramp').notNull().default(true),
  liftOperational: boolean('lift_operational').notNull().default(true),
  accessibilityNotes: text('accessibility_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: varchar('email', { length: 180 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    role: varchar('role', { length: 32 }).notNull().default('student'),
    departmentId: uuid('department_id').references(() => departments.id),
    campusIdNumber: varchar('campus_id_number', { length: 40 }),
    phone: varchar('phone', { length: 32 }),
    avatarInitials: varchar('avatar_initials', { length: 4 }).notNull().default('U'),
    reliabilityScore: integer('reliability_score').notNull().default(100),
    dailyReportLimitOverride: integer('daily_report_limit_override'),
    leaderboardOptIn: boolean('leaderboard_opt_in').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    check('users_reliability_range', sql`${table.reliabilityScore} BETWEEN 0 AND 100`),
  ]
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    rememberMe: boolean('remember_me').notNull().default(false),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: varchar('user_agent', { length: 240 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sessions_user_idx').on(table.userId)]
);

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetCode: varchar('asset_code', { length: 32 }).notNull().unique(),
    qrToken: varchar('qr_token', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 160 }).notNull(),
    category: varchar('category', { length: 32 }).notNull(),
    buildingId: uuid('building_id')
      .notNull()
      .references(() => buildings.id),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id),
    floor: varchar('floor', { length: 40 }).notNull().default('Ground'),
    room: varchar('room', { length: 80 }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('operational'),
    isAccessibilityCritical: boolean('is_accessibility_critical').notNull().default(false),
    installDate: date('install_date'),
    warrantyExpiry: date('warranty_expiry'),
    inspectionIntervalDays: integer('inspection_interval_days').notNull().default(30),
    lastInspectedAt: timestamp('last_inspected_at'),
    nextInspectionDue: timestamp('next_inspection_due'),
    predictiveFailureDays: integer('predictive_failure_days'),
    predictiveRiskBand: varchar('predictive_risk_band', { length: 16 }).default('low'),
    predictiveExplanation: text('predictive_explanation'),
    lastScoredAt: timestamp('last_scored_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('assets_building_status_idx').on(table.buildingId, table.status),
    index('assets_inspection_due_idx').on(table.nextInspectionDue),
  ]
);

export const issues = pgTable(
  'issues',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketNumber: varchar('ticket_number', { length: 32 }).notNull().unique(),
    assetId: uuid('asset_id').references(() => assets.id),
    buildingId: uuid('building_id')
      .notNull()
      .references(() => buildings.id),
    departmentId: uuid('department_id').references(() => departments.id),
    room: varchar('room', { length: 80 }),
    category: varchar('category', { length: 32 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull(),
    severity: varchar('severity', { length: 24 }).notNull().default('medium'),
    status: varchar('status', { length: 32 }).notNull().default('open'),
    reportedBy: uuid('reported_by')
      .notNull()
      .references(() => users.id),
    assignedTo: uuid('assigned_to').references(() => users.id),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    verifiedBy: uuid('verified_by').references(() => users.id),
    duplicateOfId: uuid('duplicate_of_id'),
    reportCount: integer('report_count').notNull().default(1),
    photoUrl: text('photo_url'),
    verificationPhotoUrl: text('verification_photo_url'),
    resolutionNotes: text('resolution_notes'),
    aiTriageSource: varchar('ai_triage_source', { length: 16 }).default('rules'),
    aiSuggestedCategory: varchar('ai_suggested_category', { length: 32 }),
    aiSuggestedSeverity: varchar('ai_suggested_severity', { length: 24 }),
    aiSuggestedDepartmentId: uuid('ai_suggested_department_id'),
    aiConfidence: real('ai_confidence'),
    isRejectedSpam: boolean('is_rejected_spam').notNull().default(false),
    rejectionReason: text('rejection_reason'),
    isHistoricalBaseline: boolean('is_historical_baseline').notNull().default(false),
    reportedDayCampus: varchar('reported_day_campus', { length: 16 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    assignedAt: timestamp('assigned_at'),
    resolvedAt: timestamp('resolved_at'),
    verifiedAt: timestamp('verified_at'),
  },
  (table) => [
    index('issues_daily_quota_idx').on(table.reportedBy, table.reportedDayCampus),
    index('issues_asset_status_idx').on(table.assetId, table.status),
    index('issues_building_created_idx').on(table.buildingId, table.createdAt),
  ]
);

export const issueConfirmations = pgTable(
  'issue_confirmations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('issue_confirmations_unique_user').on(table.issueId, table.userId),
  ]
);

export const maintenanceLogs = pgTable('maintenance_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  assetId: uuid('asset_id')
    .notNull()
    .references(() => assets.id, { onDelete: 'cascade' }),
  issueId: uuid('issue_id').references(() => issues.id),
  performedBy: uuid('performed_by')
    .notNull()
    .references(() => users.id),
  actionType: varchar('action_type', { length: 40 }).notNull(),
  summary: text('summary').notNull(),
  partsUsed: text('parts_used'),
  costCents: integer('cost_cents').notNull().default(0),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assetInspections = pgTable('asset_inspections', {
  id: uuid('id').defaultRandom().primaryKey(),
  assetId: uuid('asset_id')
    .notNull()
    .references(() => assets.id, { onDelete: 'cascade' }),
  inspectorId: uuid('inspector_id')
    .notNull()
    .references(() => users.id),
  result: varchar('result', { length: 24 }).notNull(),
  notes: text('notes'),
  inspectedAt: timestamp('inspected_at').defaultNow().notNull(),
});

export const rewardConfig = pgTable('reward_config', {
  id: integer('id').primaryKey().default(1),
  pointsPerVerifiedReport: integer('points_per_verified_report').notNull().default(10),
  duplicateConfirmPoints: integer('duplicate_confirm_points').notNull().default(0),
  dailyReportLimit: integer('daily_report_limit').notNull().default(2),
  lowReliabilityThreshold: integer('low_reliability_threshold').notNull().default(50),
  lowReliabilityDailyCap: integer('low_reliability_daily_cap').notNull().default(1),
  spamPenaltyPoints: integer('spam_penalty_points').notNull().default(20),
  voucherTtlMinutes: integer('voucher_ttl_minutes').notNull().default(30),
  campusTimezone: varchar('campus_timezone', { length: 64 }).notNull().default('Asia/Kolkata'),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const beverageCatalog = pgTable(
  'beverage_catalog',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description').notNull(),
    pointsCost: integer('points_cost').notNull(),
    stockQty: integer('stock_qty').notNull().default(25),
    dailyLimitPerUser: integer('daily_limit_per_user').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check('beverage_cost_positive', sql`${table.pointsCost} > 0`),
    check('beverage_stock_non_negative', sql`${table.stockQty} >= 0`),
  ]
);

export const rewardVouchers = pgTable(
  'reward_vouchers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    beverageId: uuid('beverage_id')
      .notNull()
      .references(() => beverageCatalog.id),
    code: varchar('code', { length: 24 }).notNull().unique(),
    qrPayload: text('qr_payload').notNull(),
    pointsSpent: integer('points_spent').notNull(),
    status: varchar('status', { length: 24 }).notNull().default('active'),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    terminalId: varchar('terminal_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vouchers_user_idx').on(table.userId, table.createdAt)]
);

export const pointsLedger = pgTable(
  'points_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    entryType: varchar('entry_type', { length: 24 }).notNull(),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(),
    issueId: uuid('issue_id').references(() => issues.id),
    voucherId: uuid('voucher_id').references(() => rewardVouchers.id),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check('ledger_delta_nonzero', sql`${table.delta} <> 0`),
    index('ledger_user_created_idx').on(table.userId, table.createdAt),
    uniqueIndex('ledger_earn_issue_unique_idx')
      .on(table.issueId, table.entryType)
      .where(sql`${table.entryType} = 'earn' AND ${table.issueId} IS NOT NULL`),
  ]
);

export const serviceCounters = pgTable('service_counters', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  departmentId: uuid('department_id')
    .notNull()
    .references(() => departments.id),
  location: varchar('location', { length: 140 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('open'),
  avgServiceMinutes: integer('avg_service_minutes').notNull().default(6),
  baselineWalkWaitMinutes: integer('baseline_walk_wait_minutes').notNull().default(24),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const queueTokens = pgTable(
  'queue_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    counterId: uuid('counter_id')
      .notNull()
      .references(() => serviceCounters.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenNumber: varchar('token_number', { length: 24 }).notNull(),
    purpose: varchar('purpose', { length: 180 }).notNull(),
    status: varchar('status', { length: 24 }).notNull().default('waiting'),
    estimatedWaitMins: integer('estimated_wait_mins').notNull().default(6),
    waitSavedMins: integer('wait_saved_mins').notNull().default(18),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    calledAt: timestamp('called_at'),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('queue_counter_status_idx').on(table.counterId, table.status)]
);

export const weeklyDigests = pgTable('weekly_digests', {
  id: uuid('id').defaultRandom().primaryKey(),
  weekLabel: varchar('week_label', { length: 48 }).notNull(),
  digestText: text('digest_text').notNull(),
  source: varchar('source', { length: 16 }).notNull().default('rules'),
  metricsJson: jsonb('metrics_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorId: uuid('actor_id').references(() => users.id),
  action: varchar('action', { length: 80 }).notNull(),
  entityType: varchar('entity_type', { length: 48 }).notNull(),
  entityId: varchar('entity_id', { length: 80 }).notNull(),
  metadataJson: jsonb('metadata_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  department: one(departments, {
    fields: [users.departmentId],
    references: [departments.id],
  }),
  ledgerEntries: many(pointsLedger),
}));
