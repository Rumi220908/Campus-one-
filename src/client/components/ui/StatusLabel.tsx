import React from 'react';

const STATUS_MAP: Record<string, { label: string; colorClass: string }> = {
  open: { label: 'Open', colorClass: 'text-amber-700' },
  assigned: { label: 'Assigned', colorClass: 'text-sky-700' },
  in_progress: { label: 'In Progress', colorClass: 'text-sky-700' },
  pending_verification: {
    label: 'Pending Verification',
    colorClass: 'text-teal-700',
  },
  verified_closed: { label: 'Verified Closed', colorClass: 'text-emerald-700' },
  reopened: { label: 'Reopened', colorClass: 'text-red-700' },
  rejected: { label: 'Rejected (Spam)', colorClass: 'text-red-700' },
  operational: { label: 'Operational', colorClass: 'text-emerald-700' },
  needs_inspection: { label: 'Needs Inspection', colorClass: 'text-amber-700' },
  under_maintenance: { label: 'Under Maintenance', colorClass: 'text-amber-700' },
  out_of_service: { label: 'Out of Service', colorClass: 'text-red-700' },
  low: { label: 'Low', colorClass: 'text-slate-600' },
  medium: { label: 'Medium', colorClass: 'text-amber-700' },
  high: { label: 'High', colorClass: 'text-orange-700' },
  critical: { label: 'Critical', colorClass: 'text-red-700 font-semibold' },
  active: { label: 'Active', colorClass: 'text-emerald-700' },
  consumed: { label: 'Consumed', colorClass: 'text-slate-500' },
  expired: { label: 'Expired', colorClass: 'text-red-700' },
  waiting: { label: 'Waiting', colorClass: 'text-amber-700' },
  serving: { label: 'Now Serving', colorClass: 'text-emerald-700 font-semibold' },
  completed: { label: 'Completed', colorClass: 'text-slate-500' },
  cancelled: { label: 'Cancelled', colorClass: 'text-slate-400' },
  paused: { label: 'Paused', colorClass: 'text-amber-700' },
  closed: { label: 'Closed', colorClass: 'text-red-700' },
};

export function StatusLabel({ value }: { value: string }) {
  const entry = STATUS_MAP[value] || {
    label: value.replace(/_/g, ' '),
    colorClass: 'text-slate-700',
  };
  return (
    <span className={`inline-flex items-center text-xs font-medium whitespace-nowrap ${entry.colorClass}`}>
      {entry.label}
    </span>
  );
}
