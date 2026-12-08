export type UserRole =
  | 'student'
  | 'maintenance_staff'
  | 'department_manager'
  | 'administrator';

export const USER_ROLES: UserRole[] = [
  'student',
  'maintenance_staff',
  'department_manager',
  'administrator',
];

export type IssueStatus =
  | 'open'
  | 'assigned'
  | 'in_progress'
  | 'pending_verification'
  | 'verified_closed'
  | 'reopened'
  | 'rejected';

export type IssueSeverity = 'low' | 'medium' | 'high' | 'critical';

export type IssueCategory =
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'it_av'
  | 'accessibility'
  | 'structural'
  | 'safety';

export type AssetStatus =
  | 'operational'
  | 'needs_inspection'
  | 'under_maintenance'
  | 'out_of_service';

export type LedgerEntryType = 'earn' | 'redeem' | 'reversal';

export type VoucherStatus = 'active' | 'consumed' | 'expired' | 'cancelled';

export type CounterStatus = 'open' | 'paused' | 'closed';

export type TokenStatus =
  | 'waiting'
  | 'serving'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  departmentName?: string | null;
  campusIdNumber: string | null;
  phone: string | null;
  avatarInitials: string;
  reliabilityScore: number;
  dailyLimit: number;
  reportsUsedToday: number;
  remainingQuota: number;
  pointsBalance: number;
  pendingPoints: number;
  leaderboardOptIn: boolean;
  isDemo: boolean;
}

export interface TriageResult {
  category: IssueCategory;
  severity: IssueSeverity;
  departmentCode: string;
  departmentId: string | null;
  departmentName: string;
  source: 'gemini' | 'rules';
  confidence: number;
  rationale: string;
}

export interface DuplicateCandidate {
  id: string;
  ticketNumber: string;
  title: string;
  status: IssueStatus;
  severity: IssueSeverity;
  reportCount: number;
  similarityScore: number;
  matchReason: string;
  createdAt: string;
}

export interface PredictiveRecurrence {
  assetId: string;
  assetCode: string;
  assetName: string;
  buildingName: string;
  failureCount90d: number;
  avgIntervalDays: number | null;
  predictedFailureDays: number | null;
  riskBand: 'low' | 'medium' | 'high';
  explanation: string;
}

export interface ImpactMetrics {
  meanTimeToResolutionHours: number;
  baselineMttrHours: number;
  repeatFailureRatePct: number;
  baselineRepeatFailurePct: number;
  verifiedReportRatePct: number;
  baselineVerifiedRatePct: number;
  reportsPerActiveStudent: number;
  rewardsRedeemedCount: number;
  avgQueueWaitSavedMins: number;
}
