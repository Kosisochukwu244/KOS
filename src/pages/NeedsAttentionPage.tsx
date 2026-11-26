import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { CropStatusBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import { formatRecordLocation } from '../lib/robotStatus';
import type { ScoutRecord, SessionUser } from '../lib/types';

export function NeedsAttentionPage({ user }: { user: SessionUser }) {
  const [records, setRecords] = useState<ScoutRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getOverview()
      .then((d) => {
        const flagged = d.records.filter(
          (r) => r.status === 'diseased' || r.status === 'caution',
        );
        setRecords(flagged);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <DashboardShell
      user={user}
      title="Needs Attention"
      subtitle="Diseased and caution captures prioritised for inspection"
    >
      {loading ? (
        <div className="kd-card p-8 text-center text-[#55665B]">Loading flagged plants…</div>
      ) : records.length === 0 ? (
        <div className="kd-card p-10 text-center space-y-3">
          <CheckCircle2 className="w-10 h-10 text-[#16A34A] mx-auto" aria-hidden="true" />
          <h2 className="text-xl font-bold text-[#0B5D33]">All scouted plants look healthy</h2>
          <p className="text-sm text-[#55665B]">No diseased or caution captures are currently flagged.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {records.map((rec) => {
            const loc = formatRecordLocation(rec);
            return (
              <div key={rec.id} className="kd-card p-4 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <ScoutImage
                    src={rec.image_url}
                    alt={rec.capture_id}
                    captureId={rec.capture_id}
                    capturedAt={rec.captured_at}
                    confidence={rec.confidence}
                    status={rec.status}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <CropStatusBadge status={rec.status} />
                    <span className="font-mono text-xs text-[#55665B] tabular-nums">
                      {rec.confidence != null ? `${Math.round(rec.confidence * 100)}% conf` : '–'}
                    </span>
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-[#0B1A10]">
                      {rec.disease_guess || 'Potential stress'}
                    </h2>
                    <p className="font-mono text-xs text-[#15803D] mt-0.5">
                      {loc.primary} · {loc.secondary}
                    </p>
                    {rec.note && <p className="text-sm text-[#55665B] mt-2">{rec.note}</p>}
                  </div>
                </div>

                <Link
                  to={`/dashboard/plants/${rec.id}`}
                  className="min-h-[44px] w-full rounded-xl bg-[#0B5D33] hover:bg-[#15803D] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  Inspect & get fix
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </DashboardShell>
  );
}
