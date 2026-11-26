import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { CropStatusBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import { formatRecordLocation } from '../lib/robotStatus';
import { AI_DISCLAIMER } from '../lib/insightsLogic';
import type { ScoutRecord, SessionUser } from '../lib/types';

export function PlantDetailPage({ user }: { user: SessionUser }) {
  const { id } = useParams<{ id: string }>();
  const [record, setRecord] = useState<ScoutRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [fixing, setFixing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api
      .getPlantDetail(id)
      .then((d) => {
        setRecord(d.record);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Plant record not found.');
        setLoading(false);
      });
  }, [id]);

  async function handleGetFix() {
    if (!record) return;
    setFixing(true);
    setError(null);
    try {
      const res = await api.generatePlantFix(record.id);
      setRecord(res.record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate fix.');
    } finally {
      setFixing(false);
    }
  }

  const loc = record ? formatRecordLocation(record) : null;

  return (
    <DashboardShell
      user={user}
      title="Plant Detail"
      subtitle={record ? `Capture ${record.capture_id}` : 'Inspect crop frame'}
    >
      <div className="max-w-4xl mx-auto space-y-5">
        <Link
          to="/dashboard/gallery"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#15803D] hover:underline min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Gallery
        </Link>

        {loading ? (
          <div className="kd-card p-8 text-center text-[#55665B]">Loading capture…</div>
        ) : error && !record ? (
          <div className="kd-card p-8 text-center text-[#B91C1C]">{error}</div>
        ) : record ? (
          <div className="kd-card p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-5">
              <ScoutImage
                src={record.image_url}
                alt={record.capture_id}
                captureId={record.capture_id}
                capturedAt={record.captured_at}
                confidence={record.confidence}
                status={record.status}
              />
            </div>

            <div className="md:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <CropStatusBadge status={record.status} />
                {record.confidence != null && (
                  <span className="font-mono text-xs text-[#55665B] tabular-nums">
                    Confidence: {Math.round(record.confidence * 100)}%
                  </span>
                )}
              </div>

              <div>
                <h2 className="text-2xl font-bold text-[#0B1A10]">
                  {record.status === 'not_target'
                    ? 'Not a tomato crop'
                    : record.disease_guess || 'Healthy tomato plant'}
                </h2>
                <p className="font-mono text-xs text-[#15803D] mt-1">
                  {loc?.primary} · {loc?.secondary}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4FAF6] border border-[#DCE8E0] p-3.5 text-sm">
                <div>
                  <p className="text-xs text-[#55665B]">Crop</p>
                  <p className="font-semibold capitalize">{record.crop_type}</p>
                </div>
                <div>
                  <p className="text-xs text-[#55665B]">Ripeness</p>
                  <p className="font-semibold">{record.ripeness || '–'}</p>
                </div>
              </div>

              {record.note && (
                <div>
                  <p className="text-xs font-semibold text-[#55665B] uppercase font-mono">
                    Vision Note
                  </p>
                  <p className="text-[#0B1A10] mt-1">{record.note}</p>
                </div>
              )}

              {error && <p className="text-sm text-[#B91C1C]">{error}</p>}

              {record.ai_recommendation ? (
                <div className="rounded-2xl bg-[#F4FAF6] border border-[#16A34A]/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-[#0B5D33]">Recommended Action</h3>
                    <span className="font-mono text-xs uppercase px-2 py-0.5 rounded bg-white border border-[#DCE8E0] text-[#0B5D33]">
                      {record.ai_recommendation.urgency}
                    </span>
                  </div>
                  <p className="text-sm text-[#0B1A10]">{record.ai_recommendation.summary}</p>
                  <ul className="list-disc pl-5 text-sm text-[#55665B] space-y-1">
                    {record.ai_recommendation.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-[#0B5D33] font-medium">
                    Follow-up: {record.ai_recommendation.monitoring}
                  </p>
                  <p className="text-xs text-[#55665B] italic pt-1 border-t border-[#DCE8E0]">
                    {AI_DISCLAIMER}
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={fixing}
                  onClick={handleGetFix}
                  className="min-h-[48px] px-5 rounded-xl bg-[#0B5D33] hover:bg-[#15803D] text-white font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  {fixing ? 'Generating recommended fix…' : 'Get recommended fix'}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </DashboardShell>
  );
}
