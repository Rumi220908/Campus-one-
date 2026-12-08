import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Coffee, Gift, ShieldCheck, Ticket, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError, apiFetch } from '../../lib/api.ts';
import { StatusLabel } from '../../components/ui/StatusLabel.tsx';

interface BeverageItem {
  id: string;
  name: string;
  description: string;
  pointsCost: number;
  stockQty: number;
  dailyLimitPerUser: number;
}

interface LedgerRow {
  id: string;
  entryType: string;
  delta: number;
  reason: string;
  createdAt: string;
}

interface VoucherRow {
  id: string;
  code: string;
  qrPayload: string;
  pointsSpent: number;
  status: string;
  expiresAt: string;
  consumedAt: string | null;
  terminalId: string | null;
  beverageName: string;
}

interface LeaderboardEntry {
  rank: number;
  displayName: string;
  initials: string;
  totalEarnedPoints: number;
  reliabilityScore: number;
}

export function CampusCreditsPage({
  onOpenVending,
}: {
  onOpenVending: (code?: string) => void;
}) {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();

  const [catalog, setCatalog] = useState<BeverageItem[]>([]);
  const [balance, setBalance] = useState(0);
  const [pendingPoints, setPendingPoints] = useState(0);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [vouchers, setVouchers] = useState<VoucherRow[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [activeVoucherModal, setActiveVoucherModal] = useState<VoucherRow | null>(null);
  const [voucherQrUrl, setVoucherQrUrl] = useState('');

  const loadCredits = async () => {
    setLoading(true);
    try {
      const catRes = await apiFetch<{ catalog: BeverageItem[] }>('/api/rewards/catalog');
      setCatalog(catRes.catalog);
      if (user) {
        const [sumRes, lbRes] = await Promise.all([
          apiFetch<{
            balance: number;
            pendingPoints: number;
            ledger: LedgerRow[];
            vouchers: VoucherRow[];
          }>('/api/rewards/summary'),
          apiFetch<{ leaderboard: LeaderboardEntry[] }>('/api/rewards/leaderboard'),
        ]);
        setBalance(sumRes.balance);
        setPendingPoints(sumRes.pendingPoints);
        setLedger(sumRes.ledger);
        setVouchers(sumRes.vouchers);
        setLeaderboard(lbRes.leaderboard);
      }
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Failed to load CampusCredits',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCredits();
  }, [user?.id]);

  useEffect(() => {
    if (!activeVoucherModal) return;
    QRCode.toDataURL(activeVoucherModal.code, { width: 220, margin: 2 })
      .then(setVoucherQrUrl)
      .catch(() => setVoucherQrUrl(''));
  }, [activeVoucherModal]);

  const handleRedeem = async (bev: BeverageItem) => {
    setRedeemingId(bev.id);
    try {
      const res = await apiFetch<{ voucher: VoucherRow; newBalance: number }>(
        '/api/rewards/redeem',
        {
          method: 'POST',
          body: JSON.stringify({ beverageId: bev.id }),
        }
      );
      notify(`Voucher ${res.voucher.code} issued for ${bev.name}!`, 'success');
      setActiveVoucherModal(res.voucher);
      await refreshUser();
      await loadCredits();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Redemption failed',
        'error'
      );
    } finally {
      setRedeemingId(null);
    }
  };

  const minBeverageCost =
    catalog.length > 0 ? Math.min(...catalog.map((c) => c.pointsCost)) : 50;
  const progressPct = Math.min(100, Math.round((balance / minBeverageCost) * 100));
  const pointsNeeded = Math.max(0, minBeverageCost - balance);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            CampusCredits Wallet
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Append-only reward ledger · +10 pts per independently verified fix · Max 2 reports/day.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenVending()}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
        >
          <Coffee className="w-4 h-4 text-teal-700" />
          <span>Open Vending Simulator</span>
        </button>
      </div>

      {/* Wallet Balance & Progress */}
      {user ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="text-xs font-medium text-slate-500">
                  Available Ledger Balance
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-3xl font-mono font-bold tabular-nums text-slate-900">
                    {balance}
                  </span>
                  <span className="text-sm font-medium text-slate-500">pts</span>
                </div>
              </div>
              <div className="text-right text-xs">
                <div className="text-slate-500">Pending Until Verified</div>
                <div className="mt-0.5 font-mono font-semibold text-teal-700 tabular-nums">
                  +{pendingPoints} pts
                </div>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-slate-700">
                  Progress toward next free beverage ({minBeverageCost} pts)
                </span>
                <span className="font-mono text-slate-600 tabular-nums">
                  {pointsNeeded === 0
                    ? 'Ready to redeem!'
                    : `${pointsNeeded} pts away`}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span>
                Daily Quota:{' '}
                <strong className="font-mono text-slate-900">
                  {user.remainingQuota}/{user.dailyLimit}
                </strong>{' '}
                left today
              </span>
              <span>·</span>
              <span>
                Reliability Score:{' '}
                <strong className="font-mono text-slate-900">
                  {user.reliabilityScore}/100
                </strong>
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              <span>Anti-Abuse Rules</span>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 leading-relaxed">
              <li>1. Only first valid report earns full points (+10).</li>
              <li>2. Duplicates earn +0 pts (priority boost only).</li>
              <li>3. Staff cannot verify their own repairs.</li>
              <li>4. Spam rejections lower your reliability & daily cap.</li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          Viewing CampusCredits beverage catalog in Guest mode. Sign in as a Student to track your ledger balance and redeem vouchers.
        </div>
      )}

      {/* Beverage Catalog */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Beverage Redemption Catalog
        </h2>
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-40 rounded-xl bg-slate-200 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {catalog.map((item) => {
              const canAfford = user && balance >= item.pointsCost && item.stockQty > 0;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono font-semibold text-teal-700">
                        {item.pointsCost} pts
                      </span>
                      <span className="font-mono tabular-nums">
                        {item.stockQty} in stock
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-900">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford || redeemingId === item.id}
                    onClick={() => handleRedeem(item)}
                    className="w-full min-h-[44px] rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors"
                  >
                    {redeemingId === item.id
                      ? 'Issuing Voucher...'
                      : !user
                      ? 'Sign In to Redeem'
                      : item.stockQty === 0
                      ? 'Out of Stock'
                      : balance < item.pointsCost
                      ? `Need ${item.pointsCost - balance} more pts`
                      : 'Redeem Voucher'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Vouchers + Ledger + Opt-in Leaderboard */}
      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-5">
            {/* Vouchers */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Ticket className="w-4 h-4 text-teal-700" />
                <span>My Beverage Vouchers</span>
              </h2>
              {vouchers.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No vouchers redeemed yet. Earn 50 pts to unlock your first beverage.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {vouchers.map((v) => (
                    <div
                      key={v.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900">
                            {v.code}
                          </span>
                          <StatusLabel value={v.status} />
                        </div>
                        <p className="text-xs text-slate-500">
                          {v.beverageName} · {v.pointsSpent} pts · Expires{' '}
                          {new Date(v.expiresAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {v.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => onOpenVending(v.code)}
                            className="min-h-[40px] rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            Use at Vending
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveVoucherModal(v)}
                          className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Show QR
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Append-Only Ledger */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Append-Only Ledger History
              </h2>
              {ledger.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No transactions yet.</p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {ledger.map((row) => (
                    <div
                      key={row.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-medium text-slate-900">{row.reason}</div>
                        <div className="text-slate-500 font-mono text-[11px]">
                          {row.entryType.toUpperCase()} ·{' '}
                          {new Date(row.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          row.delta > 0 ? 'text-emerald-700' : 'text-slate-700'
                        }`}
                      >
                        {row.delta > 0 ? `+${row.delta}` : row.delta} pts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Privacy-Safe Opt-In Leaderboard */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-teal-700" />
                <span>Opt-In Contributors</span>
              </h2>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Only students who opt in via Settings appear here (first name + initials).
            </p>
            <div className="mt-3 divide-y divide-slate-100">
              {leaderboard.map((entry) => (
                <div
                  key={entry.rank}
                  className="py-2.5 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-slate-400 w-5">
                      #{entry.rank}
                    </span>
                    <span className="font-medium text-slate-900">
                      {entry.displayName}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-teal-700 tabular-nums">
                    {entry.totalEarnedPoints} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Voucher QR Modal */}
      {activeVoucherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 sm:p-6 text-center max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <span className="text-xs font-medium text-teal-700 flex items-center gap-1">
                <Gift className="w-4 h-4" /> Single-Use Voucher
              </span>
              <button
                type="button"
                onClick={() => setActiveVoucherModal(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
              {activeVoucherModal.beverageName}
            </h3>
            <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-slate-900">
              {activeVoucherModal.code}
            </p>
            {voucherQrUrl && (
              <img
                src={voucherQrUrl}
                alt={`Voucher QR ${activeVoucherModal.code}`}
                className="mx-auto mt-4 w-44 h-44 rounded-lg border border-slate-200 p-2"
              />
            )}
            <p className="mt-3 text-xs text-slate-500">
              Expires at {new Date(activeVoucherModal.expiresAt).toLocaleTimeString()} · Single use
            </p>
            {activeVoucherModal.status === 'active' && (
              <button
                type="button"
                onClick={() => {
                  const code = activeVoucherModal.code;
                  setActiveVoucherModal(null);
                  onOpenVending(code);
                }}
                className="mt-4 w-full min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Test in Vending Simulator
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
