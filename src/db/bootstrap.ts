import { sql } from 'drizzle-orm';
import { db, verifyOrFallbackDatabaseConnection } from './index.ts';

let initializedPromise: Promise<void> | null = null;

const DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(24) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS buildings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(24) NOT NULL UNIQUE,
    name VARCHAR(140) NOT NULL,
    zone VARCHAR(60) NOT NULL,
    floors INTEGER NOT NULL DEFAULT 3,
    has_verified_ramp BOOLEAN NOT NULL DEFAULT TRUE,
    lift_operational BOOLEAN NOT NULL DEFAULT TRUE,
    accessibility_notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(180) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'student',
    department_id UUID REFERENCES departments(id),
    campus_id_number VARCHAR(40),
    phone VARCHAR(32),
    avatar_initials VARCHAR(4) NOT NULL DEFAULT 'U',
    reliability_score INTEGER NOT NULL DEFAULT 100 CHECK (reliability_score BETWEEN 0 AND 100),
    daily_report_limit_override INTEGER,
    leaderboard_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    remember_me BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP,
    ip_address VARCHAR(64),
    user_agent VARCHAR(240),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user_idx ON user_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_code VARCHAR(32) NOT NULL UNIQUE,
    qr_token VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(32) NOT NULL,
    building_id UUID NOT NULL REFERENCES buildings(id),
    department_id UUID NOT NULL REFERENCES departments(id),
    floor VARCHAR(40) NOT NULL DEFAULT 'Ground',
    room VARCHAR(80) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'operational',
    is_accessibility_critical BOOLEAN NOT NULL DEFAULT FALSE,
    install_date DATE,
    warranty_expiry DATE,
    inspection_interval_days INTEGER NOT NULL DEFAULT 30,
    last_inspected_at TIMESTAMP,
    next_inspection_due TIMESTAMP,
    predictive_failure_days INTEGER,
    predictive_risk_band VARCHAR(16) DEFAULT 'low',
    predictive_explanation TEXT,
    last_scored_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS assets_building_status_idx ON assets(building_id, status)`,
  `CREATE INDEX IF NOT EXISTS assets_inspection_due_idx ON assets(next_inspection_due)`,
  `CREATE TABLE IF NOT EXISTS issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_number VARCHAR(32) NOT NULL UNIQUE,
    asset_id UUID REFERENCES assets(id),
    building_id UUID NOT NULL REFERENCES buildings(id),
    department_id UUID REFERENCES departments(id),
    room VARCHAR(80),
    category VARCHAR(32) NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    severity VARCHAR(24) NOT NULL DEFAULT 'medium',
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    reported_by UUID NOT NULL REFERENCES users(id),
    assigned_to UUID REFERENCES users(id),
    resolved_by UUID REFERENCES users(id),
    verified_by UUID REFERENCES users(id),
    duplicate_of_id UUID,
    report_count INTEGER NOT NULL DEFAULT 1,
    photo_url TEXT,
    verification_photo_url TEXT,
    resolution_notes TEXT,
    ai_triage_source VARCHAR(16) DEFAULT 'rules',
    ai_suggested_category VARCHAR(32),
    ai_suggested_severity VARCHAR(24),
    ai_suggested_department_id UUID,
    ai_confidence REAL,
    is_rejected_spam BOOLEAN NOT NULL DEFAULT FALSE,
    rejection_reason TEXT,
    is_historical_baseline BOOLEAN NOT NULL DEFAULT FALSE,
    reported_day_campus VARCHAR(16) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    assigned_at TIMESTAMP,
    resolved_at TIMESTAMP,
    verified_at TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS issues_daily_quota_idx ON issues(reported_by, reported_day_campus)`,
  `CREATE INDEX IF NOT EXISTS issues_asset_status_idx ON issues(asset_id, status)`,
  `CREATE INDEX IF NOT EXISTS issues_building_created_idx ON issues(building_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS issue_confirmations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id UUID NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id),
    note TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS issue_confirmations_unique_user ON issue_confirmations(issue_id, user_id)`,
  `CREATE TABLE IF NOT EXISTS maintenance_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    issue_id UUID REFERENCES issues(id),
    performed_by UUID NOT NULL REFERENCES users(id),
    action_type VARCHAR(40) NOT NULL,
    summary TEXT NOT NULL,
    parts_used TEXT,
    cost_cents INTEGER NOT NULL DEFAULT 0,
    photo_url TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS asset_inspections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    inspector_id UUID NOT NULL REFERENCES users(id),
    result VARCHAR(24) NOT NULL,
    notes TEXT,
    inspected_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS reward_config (
    id INTEGER PRIMARY KEY DEFAULT 1,
    points_per_verified_report INTEGER NOT NULL DEFAULT 10,
    duplicate_confirm_points INTEGER NOT NULL DEFAULT 0,
    daily_report_limit INTEGER NOT NULL DEFAULT 2,
    low_reliability_threshold INTEGER NOT NULL DEFAULT 50,
    low_reliability_daily_cap INTEGER NOT NULL DEFAULT 1,
    spam_penalty_points INTEGER NOT NULL DEFAULT 20,
    voucher_ttl_minutes INTEGER NOT NULL DEFAULT 30,
    campus_timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS beverage_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    points_cost INTEGER NOT NULL CHECK (points_cost > 0),
    stock_qty INTEGER NOT NULL DEFAULT 25 CHECK (stock_qty >= 0),
    daily_limit_per_user INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS reward_vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    beverage_id UUID NOT NULL REFERENCES beverage_catalog(id),
    code VARCHAR(24) NOT NULL UNIQUE,
    qr_payload TEXT NOT NULL,
    points_spent INTEGER NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'active',
    expires_at TIMESTAMP NOT NULL,
    consumed_at TIMESTAMP,
    terminal_id VARCHAR(64),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS vouchers_user_idx ON reward_vouchers(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS points_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    entry_type VARCHAR(24) NOT NULL,
    delta INTEGER NOT NULL CHECK (delta <> 0),
    reason TEXT NOT NULL,
    issue_id UUID REFERENCES issues(id),
    voucher_id UUID REFERENCES reward_vouchers(id),
    actor_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS ledger_user_created_idx ON points_ledger(user_id, created_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ledger_earn_issue_unique_idx ON points_ledger(issue_id, entry_type) WHERE entry_type = 'earn' AND issue_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS service_counters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(24) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    department_id UUID NOT NULL REFERENCES departments(id),
    location VARCHAR(140) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'open',
    avg_service_minutes INTEGER NOT NULL DEFAULT 6,
    baseline_walk_wait_minutes INTEGER NOT NULL DEFAULT 24,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS queue_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    counter_id UUID NOT NULL REFERENCES service_counters(id),
    user_id UUID NOT NULL REFERENCES users(id),
    token_number VARCHAR(24) NOT NULL,
    purpose VARCHAR(180) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'waiting',
    estimated_wait_mins INTEGER NOT NULL DEFAULT 6,
    wait_saved_mins INTEGER NOT NULL DEFAULT 18,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    called_at TIMESTAMP,
    completed_at TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS queue_counter_status_idx ON queue_tokens(counter_id, status)`,
  `CREATE TABLE IF NOT EXISTS weekly_digests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    week_label VARCHAR(48) NOT NULL,
    digest_text TEXT NOT NULL,
    source VARCHAR(16) NOT NULL DEFAULT 'rules',
    metrics_json JSONB NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(id),
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(48) NOT NULL,
    entity_id VARCHAR(80) NOT NULL,
    metadata_json JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
];

export async function ensureSchemaInitialized(): Promise<void> {
  if (initializedPromise) {
    return initializedPromise;
  }
  initializedPromise = (async () => {
    await verifyOrFallbackDatabaseConnection();
    await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pgcrypto;`).catch(() => {});
    for (const statement of DDL_STATEMENTS) {
      await db.execute(sql.raw(statement));
    }
  })().catch((err) => {
    initializedPromise = null;
    throw err;
  });
  return initializedPromise;
}

export function resetBootstrapFlagForTest(): void {
  initializedPromise = null;
}
