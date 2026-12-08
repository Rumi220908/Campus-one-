import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coffee, Cpu, XCircle } from 'lucide-react';
import { ApiClientError, apiFetch } from '../../lib/api.ts';

export function VendingSimulatorPage({
  prefilledCode = '',
}: {
  prefilledCode?: string;
}) {
  const [code, setCode] = useState(prefilledCode);
  const [terminalId, setTerminalId] = useState('VM-STUDENT-UNION-01');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
    beverageName?: string;
  } | null>(null);

  useEffect(() => {
    if (prefilledCode) {
      setCode(prefilledCode);
      setResult(null);
    }
  }, [prefilledCode]);

  const handleValidateAndConsume = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await apiFetch<{
        dispensed: boolean;
        beverageName: string;
        message: string;
      }>('/api/vending/validate-consume', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim(), terminalId }),
      });
      setResult({
        ok: true,
        beverageName: res.beverageName,
        message: res.message,
      });
    } catch (err) {
      setResult({
        ok: false,
        message:
          err instanceof ApiClientError
            ? err.message
            : 'Voucher validation failed.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          Vending Machine Simulator
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Simulated kiosk integration point for physical campus vending hardware (<code className="font-mono">POST /api/vending/validate-consume</code>).
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-900 text-white p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Coffee className="w-5 h-5 text-teal-400" />
            <div>
              <div className="font-display text-sm font-semibold">
                CampusOne Smart Kiosk Interface
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Atomic single-use voucher lock
              </div>
            </div>
          </div>
          <span className="font-mono text-xs text-teal-300">{terminalId}</span>
        </div>

        <form onSubmit={handleValidateAndConsume} className="space-y-4">
          <div>
            <label
              htmlFor="vending-terminal"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Vending Terminal ID
            </label>
            <select
              id="vending-terminal"
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-white"
            >
              <option value="VM-STUDENT-UNION-01">VM-STUDENT-UNION-01 (Student Union)</option>
              <option value="VM-LIBRARY-02">VM-LIBRARY-02 (Central Library)</option>
              <option value="VM-NORTH-HOSTEL-03">VM-NORTH-HOSTEL-03 (North Hostel)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="vending-code"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Enter or Scan Voucher Code
            </label>
            <input
              id="vending-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="CC-XXXXXX"
              className="w-full min-h-[48px] rounded-lg border border-slate-700 bg-slate-800 px-4 font-mono text-lg tracking-wider text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !code.trim()}
            className="w-full min-h-[48px] rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Validating Voucher...' : 'Validate & Dispense Beverage'}
          </button>
        </form>

        {result && (
          <div
            role="status"
            className={`rounded-lg border p-4 flex items-start gap-3 text-sm ${
              result.ok
                ? 'border-emerald-700 bg-emerald-950/60 text-emerald-100'
                : 'border-red-800 bg-red-950/60 text-red-100'
            }`}
          >
            {result.ok ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">
                {result.ok
                  ? `Dispensing: ${result.beverageName}`
                  : 'Dispense Rejected'}
              </div>
              <p className="text-xs opacity-90 mt-0.5">{result.message}</p>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-600 space-y-1.5">
        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
          <Cpu className="w-4 h-4 text-teal-700" />
          <span>Hardware Integration Assumption</span>
        </div>
        <p>
          Physical campus vending machines are simulated via this kiosk interface. A real MDB/RS-232 vending controller calls the exact same atomic endpoint (<code className="font-mono">POST /api/vending/validate-consume</code>), which executes a single conditional SQL update (<code className="font-mono">WHERE status = 'active' AND expires_at &gt; NOW()</code>) so concurrent or duplicate scans are always rejected.
        </p>
      </div>
    </div>
  );
}
