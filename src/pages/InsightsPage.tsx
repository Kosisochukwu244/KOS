import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, Printer, Sparkles, Table } from 'lucide-react';
import { api, type InsightsDataResponse } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { AI_DISCLAIMER } from '../lib/insightsLogic';
import type { AiInsight, SessionUser } from '../lib/types';

export function InsightsPage({ user }: { user: SessionUser }) {
  const [range, setRange] = useState<'all' | '24h' | '7d'>('all');
  const [run, setRun] = useState<string>('');
  const [mine, setMine] = useState<boolean>(false);
  const [data, setData] = useState<InsightsDataResponse | null>(null);
  const [insight, setInsight] = useState<AiInsight | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const loadData = useCallback(() => {
    api
      .getInsightsData({ range, run: run || undefined, mine })
      .then(setData)
      .catch(() => undefined);
  }, [range, run, mine]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleGenerateAi() {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await api.generateInsightsSummary({
        range,
        run: run || undefined,
        mine,
      });
      setInsight(res.insight);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Unable to generate AI summary.');
    } finally {
      setGenerating(false);
    }
  }

  const qs = new URLSearchParams();
  qs.set('range', range);
  if (run) qs.set('run', run);
  if (mine) qs.set('mine', '1');
  const qsStr = qs.toString();

  const m = data?.metrics;
  const maxDisease = Math.max(1, ...(m?.diseaseFrequencies.map((d) => d.count) ?? [1]));
  const maxBucket = Math.max(1, ...(m?.confidenceBuckets.map((b) => b.count) ?? [1]));

  return (
    <DashboardShell
      user={user}
      title="AI Insights & Reports"
      subtitle="Field-wide analytics, agronomic action plan, and exportable reports"
      headerRight={
        <div className="flex items-center gap-2">
          <a
            href={`/api/insights/report.csv?${qsStr}`}
            className="min-h-[44px] px-3.5 rounded-xl border border-[#DCE8E0] bg-white hover:bg-[#F4FAF6] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Table className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
            Download CSV
          </a>
          <a
            href={`/api/insights/report.pdf?${qsStr}`}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            Download report (PDF)
          </a>
          <Link
            to={`/dashboard/insights/print?${qsStr}`}
            className="hidden sm:inline-flex min-h-[44px] px-3.5 rounded-xl border border-[#DCE8E0] hover:bg-[#F4FAF6] text-sm font-semibold items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-[#0B5D33]" aria-hidden="true" />
            Print view
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Filters */}
        <div className="kd-card p-4 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="ins-range" className="text-xs font-mono uppercase text-[#55665B]">
              Range
            </label>
            <select
              id="ins-range"
              value={range}
              onChange={(e) => setRange(e.target.value as 'all' | '24h' | '7d')}
              className="min-h-[44px] rounded-xl border border-[#DCE8E0] px-3 text-sm bg-white"
            >
              <option value="all">All time</option>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="ins-run" className="text-xs font-mono uppercase text-[#55665B]">
              Scout run
            </label>
            <select
              id="ins-run"
              value={run}
              onChange={(e) => setRun(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#DCE8E0] px-3 text-sm bg-white"
            >
              <option value="">All runs</option>
              {(data?.runs ?? []).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-[#DCE8E0] cursor-pointer text-sm">
            <input
              type="checkbox"
              checked={mine}
              onChange={(e) => setMine(e.target.checked)}
              className="w-4 h-4 accent-[#16A34A]"
            />
            My results only
          </label>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Total captures</p>
            <p className="mt-1 font-mono text-3xl font-bold tabular-nums">{m?.total ?? 0}</p>
          </div>
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Healthy</p>
            <p className="mt-1 font-mono text-3xl font-bold text-[#16A34A] tabular-nums">
              {m?.healthy ?? 0}
            </p>
          </div>
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Diseased + Caution</p>
            <p className="mt-1 font-mono text-3xl font-bold text-[#DC2626] tabular-nums">
              {(m?.diseased ?? 0) + (m?.caution ?? 0)}
            </p>
          </div>
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Avg confidence</p>
            <p className="mt-1 font-mono text-3xl font-bold text-[#0B5D33] tabular-nums">
              {m?.avgConfidencePct ?? 0}%
            </p>
          </div>
        </div>

        {/* Charts Row: Health-Mix Gauge + Disease Frequency Bars */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 kd-card p-5 space-y-4">
            <h2 className="text-lg font-bold text-[#0B5D33]">Health-mix gauge</h2>
            <div className="flex items-center gap-6">
              <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90 shrink-0" aria-label="Healthy percentage gauge">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#DCE8E0" strokeWidth="14" />
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke="#16A34A"
                  strokeWidth="14"
                  strokeDasharray={`${((m?.healthyRatePct ?? 0) / 100) * 289} 289`}
                  strokeLinecap="round"
                />
              </svg>
              <div className="space-y-1.5 text-sm">
                <p className="font-mono text-3xl font-bold text-[#0B1A10] tabular-nums">
                  {m?.healthyRatePct ?? 0}%
                </p>
                <p className="text-[#55665B]">Healthy crop frames</p>
                <p className="font-mono text-xs text-[#55665B] tabular-nums">
                  Diseased: {m?.diseased ?? 0} · Caution: {m?.caution ?? 0} · Non-crop: {m?.notTarget ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 kd-card p-5 space-y-4">
            <h2 className="text-lg font-bold text-[#0B5D33]">Disease frequency</h2>
            {!m || m.diseaseFrequencies.length === 0 ? (
              <p className="text-sm text-[#55665B]">No diseased detections in the selected filter.</p>
            ) : (
              <div className="space-y-3">
                {m.diseaseFrequencies.map((d) => (
                  <div key={d.disease} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-[#0B1A10]">{d.disease}</span>
                      <span className="font-mono text-xs text-[#55665B] tabular-nums">
                        {d.count}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F4FAF6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#DC2626]"
                        style={{ width: `${(d.count / maxDisease) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Run Trends + Confidence Distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="kd-card p-5 space-y-3">
            <h2 className="text-lg font-bold text-[#0B5D33]">Health trend across scout runs</h2>
            {!m || m.runTrends.length === 0 ? (
              <p className="text-sm text-[#55665B]">No runs recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {m.runTrends.map((rt) => (
                  <div key={rt.runId} className="flex items-center gap-3 text-sm">
                    <span className="w-24 font-mono text-xs text-[#55665B] truncate">
                      {rt.runId}
                    </span>
                    <div className="flex-1 h-3 rounded-full bg-[#F4FAF6] overflow-hidden">
                      <div
                        className="h-full bg-[#16A34A] rounded-full"
                        style={{ width: `${rt.healthyPct}%` }}
                      />
                    </div>
                    <span className="w-20 text-right font-mono text-xs tabular-nums">
                      {rt.healthyPct}% ({rt.total})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="kd-card p-5 space-y-3">
            <h2 className="text-lg font-bold text-[#0B5D33]">Confidence distribution</h2>
            <div className="space-y-2.5">
              {(m?.confidenceBuckets ?? []).map((b) => (
                <div key={b.label} className="flex items-center gap-3 text-sm">
                  <span className="w-20 font-mono text-xs text-[#55665B]">{b.label}</span>
                  <div className="flex-1 h-3 rounded-full bg-[#F4FAF6] overflow-hidden">
                    <div
                      className="h-full bg-[#0B5D33] rounded-full"
                      style={{ width: `${(b.count / maxBucket) * 100}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-xs tabular-nums">{b.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* AI Summary Card & Prioritised Actions */}
        <div className="kd-card p-6 space-y-4 bg-[#F4FAF6]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0B5D33]">AI Agronomic Summary</h2>
              <p className="text-xs text-[#55665B]">
                Integrated pest management recommendations generated strictly from current scouting telemetry.
              </p>
            </div>
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateAi}
              className="min-h-[44px] px-5 rounded-xl bg-[#0B5D33] hover:bg-[#15803D] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {generating ? 'Generating…' : 'Generate AI summary'}
            </button>
          </div>

          {!data?.aiStatus.configured && (
            <p className="text-xs font-mono text-[#B45309] bg-[#FEF3C7] border border-[#FDE68A] rounded-xl px-3 py-2">
              {data?.aiStatus.reason}
            </p>
          )}

          {genError && (
            <p className="text-sm text-[#B91C1C] bg-[#FEE2E2] border border-[#FECACA] rounded-xl px-3.5 py-2.5">
              {genError}
            </p>
          )}

          {insight && (
            <div className="space-y-4 bg-white rounded-2xl border border-[#DCE8E0] p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs uppercase font-bold px-2.5 py-1 rounded bg-[#F4FAF6] border border-[#DCE8E0] text-[#0B5D33]">
                  Risk level: {insight.content.risk_level}
                </span>
              </div>
              <p className="text-[#0B1A10]">{insight.content.summary}</p>

              {insight.content.actions.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold text-sm text-[#0B5D33]">Prioritised actions</h3>
                  <div className="space-y-2">
                    {insight.content.actions.map((a, idx) => (
                      <div key={idx} className="rounded-xl border border-[#DCE8E0] p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0B1A10]">{a.action}</span>
                          <span className="font-mono text-[11px] uppercase px-2 py-0.5 rounded bg-[#F4FAF6] text-[#15803D]">
                            {a.priority} · {a.timing}
                          </span>
                        </div>
                        {a.why && <p className="text-[#55665B] mt-1">{a.why}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-[#55665B] italic pt-2 border-t border-[#DCE8E0]">
                {AI_DISCLAIMER}
              </p>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
