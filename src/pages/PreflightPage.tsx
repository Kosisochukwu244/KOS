import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import type { SessionUser } from '../lib/types';

export function PreflightPage({ user }: { user: SessionUser }) {
  const [checks, setChecks] = useState<
    Array<{ name: string; ok: boolean; ms: number; detail: string }>
  >([]);
  const [running, setRunning] = useState(true);
  const [timestamp, setTimestamp] = useState<string>('');

  async function runChecks() {
    setRunning(true);
    try {
      const res = await api.runPreflight();
      setChecks(res.checks);
      setTimestamp(res.timestamp);
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    void runChecks();
  }, []);

  const allOk = checks.length > 0 && checks.every((c) => c.ok);

  return (
    <DashboardShell
      user={user}
      title="Stage Preflight"
      subtitle="Live verification checklist before starting the audience demo"
      headerRight={
        <button
          type="button"
          disabled={running}
          onClick={runChecks}
          className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold inline-flex items-center gap-2"
        >
          <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} aria-hidden="true" />
          Run again
        </button>
      }
    >
      <div className="max-w-3xl mx-auto space-y-5">
        <div
          className={`kd-card p-5 flex items-center justify-between gap-4 ${
            running ? 'bg-[#F4FAF6]' : allOk ? 'bg-[#DCFCE7] border-[#16A34A]' : 'bg-[#FEE2E2] border-[#DC2626]'
          }`}
        >
          <div>
            <p className="font-bold text-lg text-[#0B1A10]">
              {running
                ? 'Running preflight checks…'
                : allOk
                  ? 'All preflight checks passed'
                  : 'One or more checks need attention'}
            </p>
            {timestamp && (
              <p className="font-mono text-xs text-[#55665B]">
                Checked at {new Date(timestamp).toLocaleTimeString()}
              </p>
            )}
          </div>
        </div>

        <div className="kd-card divide-y divide-[#DCE8E0]">
          {checks.map((c) => (
            <div key={c.name} className="p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {c.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <XCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div>
                  <p className="font-bold text-[#0B1A10]">{c.name}</p>
                  <p className="text-sm text-[#55665B]">{c.detail}</p>
                </div>
              </div>
              <span className="font-mono text-xs text-[#55665B] tabular-nums shrink-0">
                {c.ms} ms
              </span>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
