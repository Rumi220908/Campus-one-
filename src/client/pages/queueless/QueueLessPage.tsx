import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, Ticket, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ApiClientError, apiFetch } from '../../lib/api.ts';
import { StatusLabel } from '../../components/ui/StatusLabel.tsx';

interface CounterRow {
  id: string;
  code: string;
  name: string;
  location: string;
  status: string;
  avgServiceMinutes: number;
  waitingCount: number;
  currentlyServing: string | null;
  estimatedWaitMins: number;
}

interface TokenRow {
  id: string;
  counterId: string;
  counterName: string;
  counterLocation: string;
  tokenNumber: string;
  purpose: string;
  status: string;
  estimatedWaitMins: number;
  waitSavedMins: number;
  createdAt: string;
}

export function QueueLessPage() {
  const { user } = useAuth();
  const { notify } = useToast();

  const [counters, setCounters] = useState<CounterRow[]>([]);
  const [myTokens, setMyTokens] = useState<TokenRow[]>([]);
  const [purposeByCounter, setPurposeByCounter] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const cRes = await apiFetch<{ counters: CounterRow[] }>('/api/queue/counters');
      setCounters(cRes.counters);
      if (user) {
        const tRes = await apiFetch<{ tokens: TokenRow[] }>('/api/queue/tokens/mine');
        setMyTokens(tRes.tokens);
      }
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Unable to load counters',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
  }, [user?.id]);

  const handleJoin = async (counterId: string) => {
    if (!user) {
      notify('Please sign in to claim a digital queue token.', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ token: { tokenNumber: string; estimatedWaitMins: number } }>(
        '/api/queue/tokens',
        {
          method: 'POST',
          body: JSON.stringify({
            counterId,
            purpose: purposeByCounter[counterId] || 'General Desk Assistance',
          }),
        }
      );
      notify(
        `Token ${res.token.tokenNumber} issued (~${res.token.estimatedWaitMins} min wait).`,
        'success'
      );
      await loadQueue();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not join queue',
        'error'
      );
    }
  };

  const handleCallNext = async (counterId: string) => {
    try {
      const res = await apiFetch<{ calledToken: { tokenNumber: string } | null }>(
        `/api/queue/counters/${counterId}/next`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      notify(
        res.calledToken
          ? `Now serving ${res.calledToken.tokenNumber}`
          : 'Queue cleared for this counter.',
        'success'
      );
      await loadQueue();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Could not advance queue',
        'error'
      );
    }
  };

  const handleCancelToken = async (tokenId: string) => {
    try {
      await apiFetch(`/api/queue/tokens/${tokenId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      notify('Queue token cancelled.', 'info');
      await loadQueue();
    } catch (err) {
      notify(
        err instanceof ApiClientError ? err.message : 'Failed to cancel token',
        'error'
      );
    }
  };

  const isMgrOrAdmin =
    user && ['department_manager', 'administrator'].includes(user.role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          QueueLess — Digital Service Counters
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Claim a mobile queue token remotely and track real-time estimated wait savings.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-48 rounded-xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {counters.map((counter) => (
            <div
              key={counter.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-500">
                    {counter.code}
                  </span>
                  <StatusLabel value={counter.status} />
                </div>
                <h2 className="mt-1.5 font-display text-base font-semibold text-slate-900">
                  {counter.name}
                </h2>
                <p className="text-xs text-slate-500">{counter.location}</p>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <div className="text-slate-500">Waiting</div>
                    <div className="font-mono font-semibold text-slate-900 flex items-center gap-1 mt-0.5">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {counter.waitingCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Est. Wait</div>
                    <div className="font-mono font-semibold text-teal-700 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3.5 h-3.5" />
                      {counter.estimatedWaitMins}m
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Serving</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {counter.currentlyServing || 'Idle'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={purposeByCounter[counter.id] || ''}
                  onChange={(e) =>
                    setPurposeByCounter({
                      ...purposeByCounter,
                      [counter.id]: e.target.value,
                    })
                  }
                  placeholder="Visit purpose (e.g., ID reissue)"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={counter.status !== 'open'}
                    onClick={() => handleJoin(counter.id)}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    <span>Get Token</span>
                  </button>
                  {isMgrOrAdmin && (
                    <button
                      type="button"
                      onClick={() => handleCallNext(counter.id)}
                      className="min-h-[44px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <span>Call Next</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {user && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            My Active & Recent Tokens
          </h2>
          {myTokens.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No digital queue tokens claimed yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {myTokens.map((t) => (
                <div
                  key={t.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {t.tokenNumber}
                      </span>
                      <StatusLabel value={t.status} />
                    </div>
                    <p className="text-slate-500 mt-0.5">
                      {t.counterName} · {t.purpose} · Saved ~{t.waitSavedMins} min
                    </p>
                  </div>
                  {t.status === 'waiting' && (
                    <button
                      type="button"
                      onClick={() => handleCancelToken(t.id)}
                      className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
