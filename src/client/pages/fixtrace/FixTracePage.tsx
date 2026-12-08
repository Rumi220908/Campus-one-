import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import { IssueCategory } from '../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError, apiFetch } from '../../lib/api.ts';
import { QrPassportModal } from '../../components/ui/QrPassportModal.tsx';
import { StatusLabel } from '../../components/ui/StatusLabel.tsx';

interface AssetRow {
  id: string;
  assetCode: string;
  qrToken: string;
  name: string;
  category: IssueCategory;
  buildingId: string;
  buildingName: string;
  departmentName: string;
  floor: string;
  room: string;
  status: string;
  isAccessibilityCritical: boolean;
  openIssuesCount: number;
  isInspectionOverdue: boolean;
  predictiveFailureDays: number | null;
}

interface IssueRow {
  id: string;
  ticketNumber: string;
  assetId: string | null;
  assetName: string | null;
  assetCode: string | null;
  assetQrToken: string | null;
  buildingName: string;
  departmentName: string;
  room: string | null;
  category: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  reportedBy: string;
  reporterName: string;
  assignedTo: string | null;
  assigneeName: string | null;
  resolvedBy: string | null;
  resolverName: string | null;
  resolutionNotes: string | null;
  aiTriageSource: string | null;
  reportCount: number;
  createdAt: string;
}

export function FixTracePage({
  defaultTab = 'issues',
  onOpenScan,
}: {
  defaultTab?: 'issues' | 'assets';
  onOpenScan: (qrToken: string) => void;
}) {
  const { user, buildings, departments, refreshUser } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<'issues' | 'assets'>(defaultTab);
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [issues, setIssues] = useState<IssueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [accessibilityOnly, setAccessibilityOnly] = useState(false);

  // Modals
  const [qrAsset, setQrAsset] = useState<AssetRow | null>(null);
  const [repairIssue, setRepairIssue] = useState<IssueRow | null>(null);
  const [repairNotes, setRepairNotes] = useState('');
  const [partsUsed, setPartsUsed] = useState('');
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [newAsset, setNewAsset] = useState({
    name: '',
    category: 'plumbing' as IssueCategory,
    buildingId: '',
    departmentId: '',
    room: '',
    floor: 'Ground',
    inspectionIntervalDays: 30,
    isAccessibilityCritical: false,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [assetsRes, issuesRes] = await Promise.all([
        apiFetch<{ assets: AssetRow[] }>('/api/assets'),
        apiFetch<{ issues: IssueRow[] }>('/api/issues'),
      ]);
      setAssets(assetsRes.assets);
      setIssues(issuesRes.issues);
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Failed to load FixTrace data',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const isStaffOrMgr =
    user &&
    ['maintenance_staff', 'department_manager', 'administrator'].includes(user.role);
  const isMgrOrAdmin =
    user && ['department_manager', 'administrator'].includes(user.role);

  const handleClaimIssue = async (issueId: string) => {
    try {
      await apiFetch(`/api/issues/${issueId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({}),
      });
      notify('Task claimed and moved to In Progress.', 'success');
      await loadAll();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Unable to claim task',
        'error'
      );
    }
  };

  const handleSubmitRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repairIssue) return;
    try {
      await apiFetch(`/api/issues/${repairIssue.id}/repair`, {
        method: 'POST',
        body: JSON.stringify({
          resolutionNotes: repairNotes,
          partsUsed: partsUsed || undefined,
        }),
      });
      notify(
        'Repair logged! Status is now Pending Verification by reporter or manager.',
        'success'
      );
      setRepairIssue(null);
      setRepairNotes('');
      setPartsUsed('');
      await loadAll();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not log repair',
        'error'
      );
    }
  };

  const handleVerify = async (
    issueId: string,
    decision: 'approve' | 'reopen' | 'reject_spam'
  ) => {
    try {
      const res = await apiFetch<{ pointsAwarded: number }>(
        `/api/issues/${issueId}/verify`,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        }
      );
      if (decision === 'approve') {
        notify(
          `Verified closed! +${res.pointsAwarded} CampusCredits granted to reporter.`,
          'success'
        );
      } else if (decision === 'reject_spam') {
        notify('Report rejected as invalid and reliability score reduced.', 'info');
      } else {
        notify('Issue reopened for further maintenance.', 'info');
      }
      await refreshUser();
      await loadAll();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Verification failed',
        'error'
      );
    }
  };

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/assets', {
        method: 'POST',
        body: JSON.stringify({
          ...newAsset,
          buildingId: newAsset.buildingId || buildings[0]?.id,
          departmentId: newAsset.departmentId || departments[0]?.id,
        }),
      });
      notify('Asset registered with unique QR passport token.', 'success');
      setShowAddAsset(false);
      await loadAll();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not register asset',
        'error'
      );
    }
  };

  const filteredIssues = issues.filter((i) => {
    if (statusFilter !== 'all' && i.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      i.ticketNumber.toLowerCase().includes(q) ||
      i.title.toLowerCase().includes(q) ||
      i.buildingName.toLowerCase().includes(q) ||
      (i.assetName || '').toLowerCase().includes(q)
    );
  });

  const filteredAssets = assets.filter((a) => {
    if (accessibilityOnly && !a.isAccessibilityCritical) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.assetCode.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.buildingName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            FixTrace Operations
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            QR asset passports, duplicate-checked issue queue, staff repairs, and independent verification.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setTab('issues')}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'issues'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Issue Queue ({issues.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('assets')}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'assets'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              QR Assets ({assets.length})
            </button>
          </div>
          {isMgrOrAdmin && (
            <button
              type="button"
              onClick={() => setShowAddAsset(true)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Asset</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'issues'
                ? 'Search tickets, buildings, assets...'
                : 'Search asset codes, lifts, coolers...'
            }
            className="w-full min-h-[40px] rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>

        {tab === 'issues' ? (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter issues by status"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="verified_closed">Verified Closed</option>
            <option value="rejected">Rejected</option>
          </select>
        ) : (
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer px-2">
            <input
              type="checkbox"
              checked={accessibilityOnly}
              onChange={(e) => setAccessibilityOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>Accessibility-Critical Only (Lifts & Ramps)</span>
          </label>
        )}
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-16 rounded-xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : tab === 'issues' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filteredIssues.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No matching issues found. Scan any asset QR code to log a new fault.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredIssues.map((issue) => {
                const canVerifyAsReporter =
                  user &&
                  issue.status === 'pending_verification' &&
                  issue.reportedBy === user.id &&
                  issue.resolvedBy !== user.id;
                const canVerifyAsMgr =
                  isMgrOrAdmin &&
                  user &&
                  issue.status === 'pending_verification' &&
                  issue.resolvedBy !== user.id &&
                  issue.reportedBy !== user.id;

                return (
                  <div
                    key={issue.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">
                          {issue.ticketNumber}
                        </span>
                        <span>·</span>
                        <span>{issue.buildingName}</span>
                        {issue.room && (
                          <>
                            <span>·</span>
                            <span>{issue.room}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{issue.departmentName}</span>
                        <span>·</span>
                        <span className="font-mono">
                          {issue.reportCount} report{issue.reportCount > 1 ? 's' : ''}
                        </span>
                        {issue.aiTriageSource && (
                          <>
                            <span>·</span>
                            <span className="text-teal-700">
                              Routed via {issue.aiTriageSource === 'gemini' ? 'Gemini AI' : 'Rules'}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {issue.title}
                        </h3>
                        <StatusLabel value={issue.severity} />
                        <StatusLabel value={issue.status} />
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-2">
                        {issue.description}
                      </p>

                      {issue.resolutionNotes && (
                        <p className="text-xs text-teal-800 bg-teal-50/70 rounded px-2.5 py-1.5 mt-1">
                          <strong>Repair log ({issue.resolverName}):</strong>{' '}
                          {issue.resolutionNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {issue.assetQrToken && (
                        <button
                          type="button"
                          onClick={() => onOpenScan(issue.assetQrToken!)}
                          className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          View Asset
                        </button>
                      )}

                      {isStaffOrMgr &&
                        ['open', 'reopened'].includes(issue.status) && (
                          <button
                            type="button"
                            onClick={() => handleClaimIssue(issue.id)}
                            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Start Repair
                          </button>
                        )}

                      {isStaffOrMgr &&
                        ['open', 'assigned', 'in_progress', 'reopened'].includes(
                          issue.status
                        ) && (
                          <button
                            type="button"
                            onClick={() => setRepairIssue(issue)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>Mark Resolved</span>
                          </button>
                        )}

                      {(canVerifyAsReporter || canVerifyAsMgr) && (
                        <button
                          type="button"
                          onClick={() => handleVerify(issue.id, 'approve')}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirm Fix (+10 pts)</span>
                        </button>
                      )}

                      {isMgrOrAdmin &&
                        ['open', 'pending_verification'].includes(issue.status) && (
                          <button
                            type="button"
                            onClick={() => handleVerify(issue.id, 'reject_spam')}
                            className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject Spam</span>
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Asset Cards */}
          <div className="md:hidden space-y-3">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-slate-500">
                      {asset.assetCode}
                      {asset.isAccessibilityCritical ? ' · Step-Free Priority' : ''}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {asset.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {asset.buildingName} · {asset.floor} · {asset.room}
                    </p>
                  </div>
                  <StatusLabel value={asset.status} />
                </div>
                <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-3 font-mono text-slate-600">
                    <span>Open: {asset.openIssuesCount}</span>
                    {asset.predictiveFailureDays && (
                      <span className="text-amber-700 font-medium">
                        Risk ~{asset.predictiveFailureDays}d
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQrAsset(asset)}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenScan(asset.qrToken)}
                      className="min-h-[40px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Scan View
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Asset Table */}
          <div className="hidden md:block rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Asset</th>
                <th className="py-3 px-4 font-semibold">Location</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Open</th>
                <th className="py-3 px-4 font-semibold text-right">Risk Window</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssets.map((asset) => (
                <tr key={asset.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-mono text-[11px] text-slate-500">
                      {asset.assetCode}
                      {asset.isAccessibilityCritical ? ' · Step-Free Priority' : ''}
                    </div>
                    <div className="font-medium text-slate-900">{asset.name}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    <div>{asset.buildingName}</div>
                    <div className="text-[11px] text-slate-500">
                      {asset.floor} · {asset.room}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <StatusLabel value={asset.status} />
                    {asset.isInspectionOverdue && (
                      <div className="text-[11px] text-red-700 mt-0.5">
                        Inspection overdue
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {asset.openIssuesCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {asset.predictiveFailureDays ? (
                      <span className="text-amber-700 font-medium">
                        ~{asset.predictiveFailureDays}d
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setQrAsset(asset)}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenScan(asset.qrToken)}
                        className="min-h-[38px] rounded-lg bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        Scan View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      {/* QR Modal */}
      {qrAsset && (
        <QrPassportModal
          open={Boolean(qrAsset)}
          onClose={() => setQrAsset(null)}
          assetName={qrAsset.name}
          assetCode={qrAsset.assetCode}
          qrToken={qrAsset.qrToken}
          buildingName={qrAsset.buildingName}
          room={qrAsset.room}
          onOpenPassport={onOpenScan}
        />
      )}

      {/* Repair Log Modal */}
      {repairIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSubmitRepair}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-mono text-slate-500">
                  {repairIssue.ticketNumber}
                </p>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Log Staff Resolution
                </h3>
              </div>
              <ClipboardCheck className="w-5 h-5 text-teal-700" />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Work Performed & Verification Notes
              </label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={repairNotes}
                onChange={(e) => setRepairNotes(e.target.value)}
                placeholder="Replaced seal, flushed line, and tested 5 cycles..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Parts Used (Optional)
              </label>
              <input
                type="text"
                value={partsUsed}
                onChange={(e) => setPartsUsed(e.target.value)}
                placeholder="e.g., 12mm Brass Valve"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRepairIssue(null)}
                className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Submit for Verification
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Asset Modal */}
      {showAddAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAddAsset}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3.5 max-h-[90dvh] overflow-y-auto"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              Register New Campus Asset
            </h3>
            <input
              type="text"
              required
              placeholder="Asset Name (e.g., Library Elevator #2)"
              value={newAsset.name}
              onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={newAsset.buildingId || buildings[0]?.id || ''}
                onChange={(e) =>
                  setNewAsset({ ...newAsset, buildingId: e.target.value })
                }
                className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={newAsset.departmentId || departments[0]?.id || ''}
                onChange={(e) =>
                  setNewAsset({ ...newAsset, departmentId: e.target.value })
                }
                className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Room / Bay"
                value={newAsset.room}
                onChange={(e) => setNewAsset({ ...newAsset, room: e.target.value })}
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
              <select
                value={newAsset.category}
                onChange={(e) =>
                  setNewAsset({
                    ...newAsset,
                    category: e.target.value as IssueCategory,
                  })
                }
                className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
              >
                <option value="plumbing">Plumbing</option>
                <option value="electrical">Electrical</option>
                <option value="hvac">HVAC</option>
                <option value="it_av">IT / AV</option>
                <option value="accessibility">Accessibility</option>
                <option value="structural">Structural</option>
                <option value="safety">Safety</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={newAsset.isAccessibilityCritical}
                onChange={(e) =>
                  setNewAsset({
                    ...newAsset,
                    isAccessibilityCritical: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>
                <ShieldAlert className="w-3.5 h-3.5 inline mr-1 text-teal-700" />
                Accessibility-Critical Asset (Lift / Ramp)
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Register & Generate QR
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
