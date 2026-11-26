import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Printer, ArrowLeft } from 'lucide-react';
import { api, type InsightsDataResponse } from '../lib/api';
import { AI_DISCLAIMER } from '../lib/insightsLogic';
import { CropStatusBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import { formatRecordLocation } from '../lib/robotStatus';

export function InsightsPrintPage() {
  const [params] = useSearchParams();
  const [data, setData] = useState<InsightsDataResponse | null>(null);

  const range = params.get('range') || 'all';
  const run = params.get('run') || '';
  const mine = params.get('mine') === '1';

  useEffect(() => {
    api
      .getInsightsData({ range, run: run || undefined, mine })
      .then(setData)
      .catch(() => undefined);
  }, [range, run, mine]);

  const m = data?.metrics;
  const flagged = (data?.records ?? []).filter(
    (r) => r.status === 'diseased' || r.status === 'caution',
  );

  return (
    <div className="min-h-screen bg-white text-[#0B1A10] p-6 sm:p-10 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE8E0] pb-4 no-print">
        <Link
          to="/dashboard/insights"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#15803D] min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to AI Insights
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] px-5 rounded-xl bg-[#16A34A] text-white font-semibold inline-flex items-center gap-2"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          Save as PDF
        </button>
      </div>

      <header className="space-y-1 border-b border-[#DCE8E0] pb-4">
        <h1 className="text-2xl font-bold text-[#0B5D33]">Kdroid Crop Scouting Report</h1>
        <p className="font-mono text-xs text-[#55665B]">
          Farm: {data?.farm?.name ?? 'Demo Tomato Block A'} · Robot: {data?.robot?.name ?? 'Kdroid UGV'} · Range: {range}
        </p>
      </header>

      {m && (
        <section className="grid grid-cols-4 gap-3">
          <div className="kd-card p-3">
            <p className="text-xs text-[#55665B]">Plants scouted</p>
            <p className="font-mono text-xl font-bold tabular-nums">{m.total}</p>
          </div>
          <div className="kd-card p-3">
            <p className="text-xs text-[#55665B]">Healthy</p>
            <p className="font-mono text-xl font-bold text-[#16A34A] tabular-nums">
              {m.healthy} ({m.healthyRatePct}%)
            </p>
          </div>
          <div className="kd-card p-3">
            <p className="text-xs text-[#55665B]">Diseased</p>
            <p className="font-mono text-xl font-bold text-[#DC2626] tabular-nums">{m.diseased}</p>
          </div>
          <div className="kd-card p-3">
            <p className="text-xs text-[#55665B]">Avg confidence</p>
            <p className="font-mono text-xl font-bold tabular-nums">{m.avgConfidencePct}%</p>
          </div>
        </section>
      )}

      {m && m.diseaseFrequencies.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0B5D33]">Disease summary</h2>
          <table className="w-full text-sm border border-[#DCE8E0]">
            <thead className="bg-[#F4FAF6] text-left">
              <tr>
                <th className="p-2 border-b border-[#DCE8E0]">Condition</th>
                <th className="p-2 border-b border-[#DCE8E0]">Count</th>
              </tr>
            </thead>
            <tbody>
              {m.diseaseFrequencies.map((d) => (
                <tr key={d.disease}>
                  <td className="p-2 border-b border-[#DCE8E0]">{d.disease}</td>
                  <td className="p-2 border-b border-[#DCE8E0] font-mono tabular-nums">{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#0B5D33]">Top flagged plants</h2>
        {flagged.length === 0 ? (
          <p className="text-sm text-[#55665B]">No flagged plants in this range.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {flagged.slice(0, 6).map((r) => {
              const loc = formatRecordLocation(r);
              return (
                <div key={r.id} className="kd-card p-3 space-y-2">
                  <ScoutImage
                    src={r.image_url}
                    alt={r.capture_id}
                    captureId={r.capture_id}
                    capturedAt={r.captured_at}
                    confidence={r.confidence}
                    status={r.status}
                    compact
                  />
                  <div className="flex items-center justify-between gap-2">
                    <CropStatusBadge status={r.status} />
                    <span className="font-mono text-xs text-[#55665B]">{loc.primary}</span>
                  </div>
                  <p className="font-bold text-sm">{r.disease_guess || 'Flagged plant'}</p>
                  {r.note && <p className="text-xs text-[#55665B]">{r.note}</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <footer className="pt-4 border-t border-[#DCE8E0] text-xs text-[#55665B] flex flex-wrap justify-between gap-2">
        <span>{AI_DISCLAIMER}</span>
        <span className="font-mono font-bold text-[#0B5D33]">Generated by Kdroid</span>
      </footer>
    </div>
  );
}
