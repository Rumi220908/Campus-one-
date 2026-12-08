import { z } from 'zod';

export const userRoleSchema = z.enum([
  'student',
  'maintenance_staff',
  'department_manager',
  'administrator',
]);

export const issueCategorySchema = z.enum([
  'plumbing',
  'electrical',
  'hvac',
  'it_av',
  'accessibility',
  'structural',
  'safety',
]);

export const issueSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);

export const loginSchema = z.object({
  email: z.string().trim().email('Valid campus email is required').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  expectedRole: userRoleSchema.optional(),
  rememberMe: z.boolean().optional().default(true),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().email('Valid email is required').max(180),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  role: userRoleSchema.default('student'),
  departmentId: z.string().uuid().nullable().optional(),
  campusIdNumber: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(30).optional(),
  inviteCode: z.string().trim().max(64).optional(),
  rememberMe: z.boolean().optional().default(true),
});

export const demoLoginSchema = z.object({
  role: z.enum(['student', 'maintenance_staff', 'department_manager', 'administrator']),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  leaderboardOptIn: z.boolean().optional(),
});

export const updatePasswordSchema = z.object({
  currentPassword: z.string().min(6).max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const triagePreviewSchema = z.object({
  description: z.string().trim().min(3, 'Brief description is required').max(1000),
  assetId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid().nullable().optional(),
  photoBase64: z.string().max(4_500_000).optional(),
  photoMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
});

export const duplicateCheckSchema = z.object({
  assetId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid(),
  room: z.string().trim().max(60).optional(),
  category: issueCategorySchema,
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
});

export const createIssueSchema = z.object({
  assetId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid(),
  room: z.string().trim().max(60).optional(),
  category: issueCategorySchema,
  severity: issueSeveritySchema.default('medium'),
  departmentId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(4, 'Title must be at least 4 characters').max(180),
  description: z.string().trim().min(6, 'Please add a short description').max(2000),
  photoUrl: z
    .string()
    .trim()
    .max(2_500_000)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('https://') ||
        val.startsWith('data:image/jpeg;base64,') ||
        val.startsWith('data:image/png;base64,') ||
        val.startsWith('data:image/webp;base64,'),
      'Invalid image URL format'
    )
    .optional(),
  aiTriageSource: z.enum(['gemini', 'rules']).optional(),
  aiSuggestedCategory: issueCategorySchema.optional(),
  aiSuggestedSeverity: issueSeveritySchema.optional(),
  aiSuggestedDepartmentId: z.string().uuid().nullable().optional(),
  aiConfidence: z.number().min(0).max(1).optional(),
});

export const createAssetSchema = z.object({
  name: z.string().trim().min(2).max(140),
  category: issueCategorySchema,
  buildingId: z.string().uuid(),
  departmentId: z.string().uuid(),
  floor: z.string().trim().max(30).default('Ground'),
  room: z.string().trim().max(60).default('Main Corridor'),
  inspectionIntervalDays: z.number().int().min(7).max(365).default(30),
  isAccessibilityCritical: z.boolean().default(false),
});

export const assignIssueSchema = z.object({
  assignedTo: z.string().uuid().optional(),
  severity: issueSeveritySchema.optional(),
  departmentId: z.string().uuid().optional(),
});

export const repairIssueSchema = z.object({
  resolutionNotes: z.string().trim().min(5, 'Describe the repair performed').max(1500),
  partsUsed: z.string().trim().max(300).optional(),
  costCents: z.number().int().min(0).max(50_000_000).optional().default(0),
  verificationPhotoUrl: z
    .string()
    .trim()
    .max(2_500_000)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('https://') ||
        val.startsWith('data:image/jpeg;base64,') ||
        val.startsWith('data:image/png;base64,') ||
        val.startsWith('data:image/webp;base64,'),
      'Invalid image URL format'
    )
    .optional(),
});

export const verifyIssueSchema = z.object({
  decision: z.enum(['approve', 'reopen', 'reject_spam']),
  notes: z.string().trim().max(600).optional(),
});

export const redeemBeverageSchema = z.object({
  beverageId: z.string().uuid(),
});

export const vendingConsumeSchema = z.object({
  code: z.string().trim().min(4).max(32),
  terminalId: z.string().trim().min(2).max(40).default('VM-STUDENT-UNION-01'),
});

export const reversePointsSchema = z.object({
  userId: z.string().uuid(),
  amount: z.number().int().min(1).max(1000),
  reason: z.string().trim().min(5).max(300),
  issueId: z.string().uuid().nullable().optional(),
});

export const updateRewardConfigSchema = z.object({
  pointsPerVerifiedReport: z.number().int().min(1).max(100),
  duplicateConfirmPoints: z.number().int().min(0).max(20),
  dailyReportLimit: z.number().int().min(1).max(10),
  lowReliabilityThreshold: z.number().int().min(0).max(100),
  lowReliabilityDailyCap: z.number().int().min(0).max(5),
  spamPenaltyPoints: z.number().int().min(0).max(100),
  voucherTtlMinutes: z.number().int().min(5).max(1440),
  campusTimezone: z.string().trim().min(3).max(64),
});

export const joinQueueSchema = z.object({
  counterId: z.string().uuid(),
  purpose: z.string().trim().min(2).max(160).default('General Assistance'),
});

export const adminUpdateUserSchema = z.object({
  role: userRoleSchema.optional(),
  isActive: z.boolean().optional(),
  dailyReportLimitOverride: z.number().int().min(0).max(10).nullable().optional(),
});
