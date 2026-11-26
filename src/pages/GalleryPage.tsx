import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { CropStatusBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import { formatRecordLocation } from '../lib/robotStatus';
import type { ScoutRecord, ScoutStatus, SessionUser } from '../lib/types';

export function GalleryPage({ user }: { user: SessionUser }) {
  const [records, setRecords] = useState<ScoutRecord[]>([]);
  const [filter, setFilter] = useState<'all' | ScoutStatus>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getOverview()
      .then((d) => {
        setRecords(d.records);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const filtered = filter === 'all' ? records : records.filter((r) => r.status === filter);

  return (
    <DashboardShell
      user={user}
      title="Gallery"
      subtitle="All tomato captures framed with HUD metadata"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          {(['all', 'healthy', 'diseased', 'caution', 'not_target'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`min-h-[44px] px-4 rounded-xl font-mono text-xs uppercase font-semibold border transition-colors ${
                filter === status
                  ? 'bg-[#16A34A] text-white border-[#16A34A]'
                  : 'bg-white text-[#0B1A10] border-[#DCE8E0] hover:bg-[#F4FAF6]'
              }`}
            >
              {status === 'not_target' ? 'Not tomato' : status}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="kd-card p-8 text-center text-[#55665B]">Loading gallery…</div>
        ) : filtered.length === 0 ? (
          <div className="kd-card p-8 text-center text-[#55665B]">
            No captures match this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((rec) => {
              const loc = formatRecordLocation(rec);
              return (
                <Link
                  key={rec.id}
                  to={`/dashboard/plants/${rec.id}`}
                  className="kd-card p-3.5 hover:border-[#16A34A] transition-colors space-y-3"
                >
                  <ScoutImage
                    src={rec.image_url}
                    alt={rec.capture_id}
                    captureId={rec.capture_id}
                    capturedAt={rec.captured_at}
                    confidence={rec.confidence}
                    status={rec.status}
                  />
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <CropStatusBadge status={rec.status} />
                      <span className="font-mono text-xs text-[#55665B]">{loc.secondary}</span>
                    </div>
                    <p className="font-bold text-[#0B1A10] truncate">
                      {rec.disease_guess || (rec.status === 'not_target' ? 'Not a tomato' : 'Healthy tomato')}
                    </p>
                    <p className="font-mono text-xs text-[#55665B] truncate">{loc.primary}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
