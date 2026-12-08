import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  DuplicateCandidate,
  IssueCategory,
  IssueSeverity,
  PredictiveRecurrence,
  TriageResult,
} from '../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError, apiFetch, uploadIssueImage } from '../../lib/api.ts';
import { StatusLabel } from '../../components/ui/StatusLabel.tsx';

interface PassportResponse {
  asset: {
    id: string;
    assetCode: string;
    qrToken: string;
    name: string;
    category: IssueCategory;
    buildingId: string;
    buildingName: string;
    buildingZone: string;
    departmentId: string;
    departmentName: string;
    floor: string;
    room: string;
    status: string;
    isAccessibilityCritical: boolean;
    hasVerifiedRamp: boolean;
    liftOperational: boolean;
    lastInspectedAt: string | null;
    nextInspectionDue: string | null;
  };
  predictive: PredictiveRecurrence;
  openIssues: Array<{
    id: string;
    ticketNumber: string;
    title: string;
    status: string;
    severity: string;
    reportCount: number;
    createdAt: string;
  }>;
  maintenanceLogs: Array<{
    id: string;
    actionType: string;
    summary: string;
    partsUsed: string | null;
    performedByName: string;
    createdAt: string;
  }>;
}

const DRAFT_STORAGE_KEY = 'campusone_offline_report_draft';

export function ScanPassportPage({
  qrToken,
  onNavigateIssues,
  onNavigateLogin,
}: {
  qrToken: string;
  onNavigateIssues: () => void;
  onNavigateLogin: () => void;
}) {
  const { user, demoLogin, refreshUser } = useAuth();
  const { notify } = useToast();

  const [data, setData] = useState<PassportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // <10s Quick Report sheet state
  const [reportOpen, setReportOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [title, setTitle] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [photoMime, setPhotoMime] = useState<'image/jpeg' | 'image/png' | 'image/webp' | undefined>();
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [triage, setTriage] = useState<TriageResult | null>(null);
  const [triaging, setTriaging] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const loadPassport = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<PassportResponse>(
        `/api/public/assets/${encodeURIComponent(qrToken)}`
      );
      setData(res);
    } catch (err) {
      setLoadError(
        err instanceof ApiClientError ? err.message : 'Unable to load asset passport.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setReportOpen(false);
    setTriage(null);
    setDuplicates([]);
    setQuotaError(null);
    setPhotoPreview('');
    setPhotoMime(undefined);
    setUploadedPhotoUrl('');
    loadPassport();
    // Restore offline-tolerant draft if present for this QR asset
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft.qrToken === qrToken && draft.description) {
          setDescription(draft.description);
          setTitle(draft.title || '');
        } else {
          setDescription('');
          setTitle('');
        }
      } else {
        setDescription('');
        setTitle('');
      }
    } catch {
      // Ignore storage errors
    }
  }, [qrToken]);

  useEffect(() => {
    if (!user) {
      setPhotoPreview('');
      setPhotoMime(undefined);
      setUploadedPhotoUrl('');
    }
  }, [user]);

  // Persist offline-tolerant draft locally on edits
  useEffect(() => {
    if (!reportOpen || !description.trim()) return;
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ qrToken, title, description })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [qrToken, title, description, reportOpen]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!user) {
      e.target.value = '';
      notify('Please sign in first before uploading photo evidence.', 'info');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      e.target.value = '';
      notify('Image exceeds the 5 MB upload limit.', 'error');
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      e.target.value = '';
      notify('Only JPEG, PNG, or WebP images are supported.', 'error');
      return;
    }

    setUploadingPhoto(true);
    try {
      const uploaded = await uploadIssueImage(file);
      setUploadedPhotoUrl(uploaded.url);
      setPhotoMime(file.type as 'image/jpeg' | 'image/png' | 'image/webp');
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotoPreview(reader.result);
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      e.target.value = '';
      setPhotoPreview('');
      setPhotoMime(undefined);
      setUploadedPhotoUrl('');
      notify(
        err instanceof ApiClientError ? err.message : 'Photo validation failed',
        'error'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const runSmartCheck = async () => {
    if (!data || description.trim().length < 6) {
      notify('Please describe the issue briefly first (6+ chars).', 'info');
      return;
    }
    if (!user) {
      notify('Sign in (or tap Try as Demo Student) to run triage & submit.', 'info');
      return;
    }
    setTriaging(true);
    setQuotaError(null);
    const derivedTitle =
      title.trim() || description.trim().split(/[.!?]/)[0].slice(0, 90);
    setTitle(derivedTitle);

    try {
      const triageRes = await apiFetch<{ triage: TriageResult }>(
        '/api/issues/triage-preview',
        {
          method: 'POST',
          body: JSON.stringify({
            description: description.trim(),
            assetId: data.asset.id,
            buildingId: data.asset.buildingId,
            photoBase64: photoPreview || undefined,
            photoMimeType: photoMime,
          }),
        }
      );
      setTriage(triageRes.triage);

      const dupRes = await apiFetch<{ duplicates: DuplicateCandidate[] }>(
        '/api/issues/check-duplicates',
        {
          method: 'POST',
          body: JSON.stringify({
            assetId: data.asset.id,
            buildingId: data.asset.buildingId,
            room: data.asset.room,
            category: triageRes.triage.category,
            title: derivedTitle,
            description: description.trim(),
          }),
        }
      );
      setDuplicates(dupRes.duplicates);
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Smart triage check failed',
        'error'
      );
    } finally {
      setTriaging(false);
    }
  };

  const handleConfirmDuplicate = async (issueId: string) => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/issues/${issueId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ note: description.trim() }),
      });
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      notify(res.message, 'success');
      setReportOpen(false);
      await loadPassport();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not confirm duplicate',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNew = async () => {
    if (!data) return;
    setSubmitting(true);
    setQuotaError(null);
    const finalTitle =
      title.trim() || description.trim().split(/[.!?]/)[0].slice(0, 90);
    const cat: IssueCategory = triage?.category ?? data.asset.category;
    const sev: IssueSeverity = triage?.severity ?? 'medium';

    try {
      await apiFetch('/api/issues', {
        method: 'POST',
        body: JSON.stringify({
          assetId: data.asset.id,
          buildingId: data.asset.buildingId,
          room: data.asset.room,
          category: cat,
          severity: sev,
          departmentId: triage?.departmentId ?? data.asset.departmentId,
          title: finalTitle.length >= 4 ? finalTitle : `${data.asset.name} issue`,
          description: description.trim(),
          photoUrl: uploadedPhotoUrl || undefined,
          aiTriageSource: triage?.source ?? 'rules',
          aiSuggestedCategory: triage?.category,
          aiSuggestedSeverity: triage?.severity,
          aiSuggestedDepartmentId: triage?.departmentId,
          aiConfidence: triage?.confidence,
        }),
      });
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setDescription('');
      setTitle('');
      setPhotoPreview('');
      setUploadedPhotoUrl('');
      setTriage(null);
      setDuplicates([]);
      setReportOpen(false);
      await refreshUser();
      await loadPassport();
      notify(
        'Issue logged & routed! CampusCredits will be awarded once staff fixes and it is verified.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Submission failed.';
      if (err instanceof ApiClientError && err.status === 429) {
        setQuotaError(msg);
      }
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="h-32 rounded-xl bg-slate-200 animate-pulse" />
        <div className="h-48 rounded-xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="max-w-xl mx-auto rounded-xl border border-red-200 bg-white p-6">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Asset Passport Unavailable
        </h2>
        <p className="mt-1 text-sm text-slate-600">{loadError}</p>
      </div>
    );
  }

  const { asset, predictive, openIssues, maintenanceLogs } = data;

  return (
    <div className="max-w-3xl mx-auto pb-24 space-y-5">
      {/* Public Zero-Login Asset Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
              <span>{asset.assetCode}</span>
              <span>/</span>
              <span>{asset.qrToken}</span>
              {!user && (
                <>
                  <span>·</span>
                  <span className="text-teal-700 font-sans font-medium">
                    Public Passport (No Login Required)
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-900">
              {asset.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {asset.buildingName} · {asset.floor} · {asset.room} · Managed by{' '}
              <span className="font-medium text-slate-800">{asset.departmentName}</span>
            </p>
          </div>
          <StatusLabel value={asset.status} />
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500">Open Issues</div>
            <div className="mt-0.5 text-base font-mono font-semibold text-slate-900">
              {openIssues.length}
            </div>
          </div>
          <div>
            <div className="text-slate-500">90-Day Recurrence</div>
            <div className="mt-0.5 text-base font-mono font-semibold text-slate-900">
              {predictive.failureCount90d} faults
            </div>
          </div>
          <div>
            <div className="text-slate-500">Accessibility Tag</div>
            <div className="mt-0.5 font-medium text-slate-800">
              {asset.isAccessibilityCritical ? 'Priority Step-Free Asset' : 'Standard Asset'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Last Inspection</div>
            <div className="mt-0.5 font-mono text-slate-800">
              {asset.lastInspectedAt
                ? new Date(asset.lastInspectedAt).toLocaleDateString()
                : 'Pending'}
            </div>
          </div>
        </div>

        {predictive.predictedFailureDays !== null && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                Predictive Recurrence Alert (~{predictive.predictedFailureDays} days):
              </span>{' '}
              {predictive.explanation}
            </div>
          </div>
        )}
      </section>

      {/* Open Issues */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Active Tickets on This Asset
          </h2>
          <button
            type="button"
            onClick={onNavigateIssues}
            className="text-xs font-medium text-teal-700 hover:text-teal-800"
          >
            Open Triage Board
          </button>
        </div>

        {openIssues.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No active issues on this asset right now.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {openIssues.map((issue) => (
              <div key={issue.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                    <span>{issue.ticketNumber}</span>
                    <span>·</span>
                    <span>{issue.reportCount} confirmations</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {issue.title}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusLabel value={issue.severity} />
                  <StatusLabel value={issue.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Chronological Maintenance History */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Verified Maintenance Ledger
        </h2>
        {maintenanceLogs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No repair history logged yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {maintenanceLogs.map((log) => (
              <div key={log.id} className="py-3 flex items-start gap-3">
                <Wrench className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                <div className="flex-1 text-sm">
                  <p className="font-medium text-slate-900">{log.summary}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {log.performedByName}
                    {log.partsUsed ? ` · Parts: ${log.partsUsed}` : ''} ·{' '}
                    {new Date(log.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mobile-First Sticky <10s Report CTA */}
      <div className="fixed bottom-20 md:bottom-5 left-0 right-0 px-4 z-30 pointer-events-none">
        <div className="max-w-3xl mx-auto flex justify-end pointer-events-auto">
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="w-full sm:w-auto min-h-[48px] rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white shadow-lg hover:bg-teal-800 transition-colors flex items-center justify-center gap-2"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Report Issue on {asset.assetCode} (Under 10s)</span>
          </button>
        </div>
      </div>

      {/* Quick Report Bottom Sheet / Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white p-5 sm:p-6 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Quick Report · {asset.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user
                    ? `Daily quota: ${user.remainingQuota} of ${user.dailyLimit} reports remaining today · +10 CampusCredits once verified`
                    : 'Draft saved locally · Sign in to submit & earn CampusCredits'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="min-h-[44px] px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            {!user && (
              <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-teal-950">
                  <strong>Viewing publicly.</strong> Sign in to submit & earn CampusCredits.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await demoLogin('student');
                        notify('Signed in as Demo Student (40 pts)', 'success');
                      } catch (err) {
                        notify(
                          err instanceof ApiClientError ? err.message : 'Demo login failed',
                          'error'
                        );
                      }
                    }}
                    className="min-h-[40px] rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5 inline mr-1" />
                    Try as Student
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateLogin}
                    className="min-h-[40px] rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 whitespace-nowrap"
                  >
                    Sign In
                  </button>
                </div>
              </div>
            )}

            {quotaError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {quotaError}
              </div>
            )}

            <div className="mt-4 space-y-4">
              {/* Camera / Photo Upload — Strictly Requires Login */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Photo Evidence (Optional, max 5MB)
                </label>
                {user ? (
                  <>
                    <label className="flex items-center justify-center gap-2 min-h-[48px] rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <Camera className="w-4 h-4 text-teal-700" />
                      <span>
                        {uploadingPhoto
                          ? 'Validating & uploading image...'
                          : photoPreview
                          ? 'Photo uploaded (tap to replace)'
                          : 'Take Photo or Choose Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        disabled={uploadingPhoto}
                        onChange={handlePhotoSelect}
                        className="hidden"
                      />
                    </label>
                    {photoPreview && (
                      <img
                        src={photoPreview}
                        alt="Issue attachment preview"
                        className="mt-2 h-28 w-full object-cover rounded-lg border border-slate-200"
                      />
                    )}
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3 min-h-[48px] rounded-lg border border-dashed border-slate-300 bg-slate-100/80 px-4 py-2.5 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>Sign in required to upload photo evidence.</span>
                    </div>
                    <button
                      type="button"
                      onClick={onNavigateLogin}
                      className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 shrink-0"
                    >
                      Sign In
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="qr-report-desc"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  What is wrong? (1–2 sentences)
                </label>
                <textarea
                  id="qr-report-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setTriage(null);
                    setDuplicates([]);
                  }}
                  placeholder="e.g., Water leaking from the drain valve and cooler is warm..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={triaging || description.trim().length < 6 || !user}
                onClick={runSmartCheck}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-teal-700" />
                <span>
                  {triaging
                    ? 'Running AI Triage & Duplicate Check...'
                    : 'Run AI Triage & Duplicate Check'}
                </span>
              </button>

              {triage && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between font-medium text-slate-900">
                    <span>
                      Routed to {triage.departmentName} ({triage.category} · {triage.severity})
                    </span>
                    <span className="font-mono text-[11px] text-teal-700">
                      {triage.source === 'gemini' ? 'Gemini AI' : 'Rule Fallback'} ·{' '}
                      {Math.round(triage.confidence * 100)}%
                    </span>
                  </div>
                  <p className="text-slate-600">{triage.rationale}</p>
                </div>
              )}

              {duplicates.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                    <Clock className="w-4 h-4 text-amber-700" />
                    <span>Duplicate Detected — Already Reported</span>
                  </div>
                  {duplicates.slice(0, 1).map((dup) => (
                    <div key={dup.id} className="text-xs text-amber-900 space-y-2">
                      <p>
                        <span className="font-mono font-semibold">{dup.ticketNumber}</span>:{' '}
                        {dup.title} ({dup.reportCount} reports)
                      </p>
                      <p className="text-[11px] text-amber-800">
                        {dup.matchReason}. Confirming boosts priority (+0 pts to prevent duplicate spam).
                      </p>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleConfirmDuplicate(dup.id)}
                        className="w-full min-h-[44px] rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                      >
                        Confirm Existing Issue (+0 pts)
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={
                  submitting ||
                  !user ||
                  description.trim().length < 6 ||
                  (user ? user.remainingQuota <= 0 : false)
                }
                onClick={handleSubmitNew}
                className="w-full min-h-[48px] rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting ? 'Submitting...' : 'Submit New Report'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
