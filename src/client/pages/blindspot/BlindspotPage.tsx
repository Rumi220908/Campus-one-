import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  FileText,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { ImpactMetrics, PredictiveRecurrence } from '../../../shared/types.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError, apiFetch } from '../../lib/api.ts';

interface BlindspotResponse {
  impactMetrics: ImpactMetrics;
  hotspots: Array<{
    buildingId: string;
    buildingCode: string;
    buildingName: string;
    zone: string;
    openIssues: number;
    highOrCriticalOpen: number;
    overdueAssets: number;
    recurringAssets: number;
    riskScore: number;
  }>;
  predictiveRecurrence: PredictiveRecurrence[];
  overdueInspections: Array<{
    id: string;
    assetCode: string;
    qrToken: string;
    name: string;
    buildingName: string;
    daysOverdue: number;
    isAccessibilityCritical: boolean;
  }>;
  categoryBreakdown: Array<{
    category: string;
    open: number;
    verified: number;
  }>;
  weeklyDigest?: {
    digestText: string;
    source: string;
    weekLabel?: string;
  };
}

export function BlindspotPage({
  onOpenScan,
  onOpenFixTrace,
}: {
  onOpenScan: (qrToken: string) => void;
  onOpenFixTrace: () => void;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<BlindspotResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingDigest, setRefreshingDigest] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<BlindspotResponse>('/api/public/overview');
      setData(res);
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Unable to load analytics',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRefreshDigest = async () => {
    setRefreshingDigest(true);
    try {
      const res = await apiFetch<{
        digest: { digestText: string; source: string; weekLabel?: string };
      }>('/api/blindspot/digest');
      setData((prev) => (prev ? { ...prev, weeklyDigest: res.digest } : prev));
      notify('Weekly operations briefing refreshed.', 'success');
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Failed to refresh digest',
        'error'
      );
    } finally {
      setRefreshingDigest(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  const m = data.impactMetrics;

  return (
    <div className="space-y-6">
      {/* Header + 1-Tap Hero QR Demo CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Campus Operations Overview & Blindspot Intelligence
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Before-and-after impact metrics, predictive recurrence modeling, and overdue maintenance alerts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenScan('QR-WC-204')}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            <span>Demo QR Scan (WC-204)</span>
          </button>
          <button
            type="button"
            onClick={onOpenFixTrace}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            Issue Queue
          </button>
        </div>
      </div>

      {/* 6 Measurable Impact KPIs (Before vs After 30-Second Story) */}
      <section aria-label="Measurable Campus Impact KPIs">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-medium text-slate-500">
              Mean Time to Resolve
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className="text-xl font-mono font-bold tabular-nums text-slate-900">
                {m.meanTimeToResolutionHours}h
              </span>
              <span className="inline-flex items-center text-[11px] font-mono text-emerald-700">
                <ArrowDownRight className="w-3 h-3" />
                from {m.baselineMttrHours}h
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-medium text-slate-500">
              Repeat-Failure Rate
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className="text-xl font-mono font-bold tabular-nums text-slate-900">
                {m.repeatFailureRatePct}%
              </span>
              <span className="inline-flex items-center text-[11px] font-mono text-emerald-700">
                <ArrowDownRight className="w-3 h-3" />
                from {m.baselineRepeatFailurePct}%
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-medium text-slate-500">
              Verified-Report Rate
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className="text-xl font-mono font-bold tabular-nums text-slate-900">
                {m.verifiedReportRatePct}%
              </span>
              <span className="inline-flex items-center text-[11px] font-mono text-emerald-700">
                <ArrowUpRight className="w-3 h-3" />
                from {m.baselineVerifiedRatePct}%
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-medium text-slate-500">
              Reports / Active Student
            </div>
            <div className="mt-1 text-xl font-mono font-bold tabular-nums text-slate-900">
              {m.reportsPerActiveStudent}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-medium text-slate-500">
              Rewards Redeemed
            </div>
            <div className="mt-1 text-xl font-mono font-bold tabular-nums text-slate-900">
              {m.rewardsRedeemedCount}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-medium text-slate-500">
              Avg Queue Wait Saved
            </div>
            <div className="mt-1 text-xl font-mono font-bold tabular-nums text-teal-700">
              {m.avgQueueWaitSavedMins} min
            </div>
          </div>
        </div>
      </section>

      {/* Plain-Language Weekly Admin Digest */}
      {data.weeklyDigest && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <FileText className="w-4 h-4 text-teal-700" />
              <span>Weekly Operations Briefing</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-[11px] text-teal-700">
                {data.weeklyDigest.source === 'gemini'
                  ? 'Gemini Executive Summary'
                  : 'Deterministic SQL Summary'}
              </span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              {data.weeklyDigest.digestText}
            </p>
          </div>
          <button
            type="button"
            disabled={refreshingDigest}
            onClick={handleRefreshDigest}
            className="min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingDigest ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </section>
      )}

      {/* Charts: Building Hotspots & Category Resolution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Building Hotspot Risk Index (0–100)
              </h2>
              <p className="text-xs text-slate-500">
                Weighted by open faults, severity, overdue inspections, and repeat failures.
              </p>
            </div>
            <Activity className="w-4 h-4 text-teal-700 shrink-0" />
          </div>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hotspots} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="buildingCode" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="riskScore" name="Risk Score" fill="#0F766E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 min-w-0">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Open vs. Verified Resolutions by Category
            </h2>
            <p className="text-xs text-slate-500">
              Tracks closure velocity across plumbing, electrical, HVAC, and accessibility.
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.categoryBreakdown}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="verified" name="Verified Closed" fill="#0D9488" radius={[4, 4, 0, 0]} />
                <Bar dataKey="open" name="Active Open" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Predictive Recurrence & Overdue Inspections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Predictive Asset Recurrence (MTBF Model)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Deterministic forecast of assets likely to fail again soon based on 90-day failure intervals.
          </p>
          <div className="mt-3 divide-y divide-slate-100">
            {data.predictiveRecurrence.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                No assets currently exhibit repeat-failure patterns.
              </p>
            ) : (
              data.predictiveRecurrence.map((item) => (
                <div key={item.assetId} className="py-3 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      {item.assetName}{' '}
                      <span className="font-mono text-slate-500">({item.assetCode})</span>
                    </span>
                    <span className="font-mono font-semibold text-amber-700">
                      ~{item.predictedFailureDays ?? 'N/A'} days
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{item.explanation}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-red-600" />
            <span>Overdue Preventive Inspections</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Assets past their scheduled maintenance window. Tap to inspect QR passport.
          </p>
          <div className="mt-3 divide-y divide-slate-100">
            {data.overdueInspections.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                All campus inspections are up to date.
              </p>
            ) : (
              data.overdueInspections.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {item.assetCode} · {item.buildingName} ·{' '}
                      <span className="text-red-700 font-semibold">
                        {item.daysOverdue}d overdue
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenScan(item.qrToken)}
                    className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Open QR
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
