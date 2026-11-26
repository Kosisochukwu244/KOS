import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, Battery, Compass, Grid, Images } from 'lucide-react';
import { api, type RobotWithStatus } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { CropStatusBadge, RobotLiveBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import { formatRecordLocation } from '../lib/robotStatus';
import { computeFieldMetrics } from '../lib/insightsLogic';
import type { Farm, ScoutRecord, SessionUser } from '../lib/types';

export function OverviewPage({ user }: { user: SessionUser }) {
  const [farm, setFarm] = useState<Farm | null>(null);
  const [robot, setRobot] = useState<RobotWithStatus | null>(null);
  const [records, setRecords] = useState<ScoutRecord[]>([]);
  const [queueSummary, setQueueSummary] = useState<{
    activeFirstName: string | null;
    waitingCount: number;
  }>({ activeFirstName: null, waitingCount: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = () =>
      api
        .getOverview()
        .then((d) => {
          setFarm(d.farm);
          setRobot(d.robot);
          setRecords(d.records);
          setQueueSummary(d.queueSummary);
          setLoading(false);
        })
        .catch(() => setLoading(false));

    void load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);

  const metrics = computeFieldMetrics(records);

  return (
    <DashboardShell
      user={user}
      title="Overview"
      subtitle={farm ? `${farm.name} · ${farm.crop_type}` : 'Tomato scouting control room'}
      headerRight={
        <Link
          to="/dashboard/live"
          className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Activity className="w-4 h-4" aria-hidden="true" />
          Open Kdroid Live
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Robot & Demo Queue Banner */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="kd-card p-5 lg:col-span-2 flex flex-wrap items-center justify-between gap-4 bg-[#F4FAF6]">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                {robot ? <RobotLiveBadge status={robot.liveStatus} /> : null}
                <span className="font-bold text-[#0B5D33]">{robot?.name ?? 'Kdroid UGV'}</span>
              </div>
              <p className="font-mono text-xs text-[#55665B]">
                State: <strong className="text-[#0B1A10]">{robot?.state ?? 'IDLE'}</strong> · Last
                heartbeat: {robot?.heartbeatAge ?? 'No heartbeat yet'}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-xs text-[#55665B]">Battery</p>
                <p className="font-mono text-lg font-bold text-[#0B1A10] inline-flex items-center gap-1 tabular-nums">
                  <Battery className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                  {robot?.battery_pct != null ? `${robot.battery_pct}%` : '–'}
                </p>
              </div>
            </div>
          </div>

          <div className="kd-card p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#55665B]">Live demo queue</p>
              <p className="font-bold text-[#0B1A10] mt-0.5">
                {queueSummary.activeFirstName
                  ? `Active: ${queueSummary.activeFirstName}`
                  : 'No active driver'}
              </p>
              <p className="font-mono text-xs text-[#55665B] tabular-nums">
                {queueSummary.waitingCount} waiting in line
              </p>
            </div>
            <Link
              to="/dashboard/live"
              className="min-h-[44px] px-4 rounded-xl border border-[#DCE8E0] hover:bg-[#F4FAF6] text-sm font-semibold text-[#0B5D33] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Queue
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Total captures</p>
            <p className="mt-2 font-mono text-3xl font-bold text-[#0B1A10] tabular-nums">
              {metrics.total}
            </p>
          </div>
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Healthy rate</p>
            <p className="mt-2 font-mono text-3xl font-bold text-[#16A34A] tabular-nums">
              {metrics.healthyRatePct}%
            </p>
          </div>
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Flagged (diseased + caution)</p>
            <p className="mt-2 font-mono text-3xl font-bold text-[#DC2626] tabular-nums">
              {metrics.diseased + metrics.caution}
            </p>
          </div>
          <div className="kd-card p-5">
            <p className="text-sm text-[#55665B]">Avg confidence</p>
            <p className="mt-2 font-mono text-3xl font-bold text-[#0B5D33] tabular-nums">
              {metrics.avgConfidencePct}%
            </p>
          </div>
        </div>

        {/* Quick View Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            to="/dashboard/needs-attention"
            className="kd-card p-5 hover:border-[#16A34A] transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#0B1A10]">Needs Attention</p>
                <p className="text-xs text-[#55665B]">
                  {metrics.diseased + metrics.caution} flagged plants
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#55665B]" aria-hidden="true" />
          </Link>

          <Link
            to="/dashboard/field-map"
            className="kd-card p-5 hover:border-[#16A34A] transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <Grid className="w-5 h-5 text-[#16A34A]" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#0B1A10]">Field Map</p>
                <p className="text-xs text-[#55665B]">Plot grid & scout run timeline</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#55665B]" aria-hidden="true" />
          </Link>

          <Link
            to="/dashboard/gallery"
            className="kd-card p-5 hover:border-[#16A34A] transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <Images className="w-5 h-5 text-[#0B5D33]" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#0B1A10]">Gallery</p>
                <p className="text-xs text-[#55665B]">Browse all HUD captures</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#55665B]" aria-hidden="true" />
          </Link>
        </div>

        {/* Recent Captures */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-[#0B5D33]">Recent captures</h2>
            <Link to="/dashboard/gallery" className="text-sm font-semibold text-[#15803D] hover:underline">
              View all
            </Link>
          </div>

          {loading ? (
            <div className="kd-card p-8 text-center text-[#55665B]">Loading captures…</div>
          ) : records.length === 0 ? (
            <div className="kd-card p-8 text-center space-y-2">
              <Compass className="w-8 h-8 text-[#16A34A] mx-auto" aria-hidden="true" />
              <p className="font-semibold text-[#0B1A10]">No scouting captures yet</p>
              <p className="text-sm text-[#55665B]">
                Open Kdroid Live to capture your first tomato crop check.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {records.slice(0, 6).map((rec) => {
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
                        <span className="font-mono text-xs text-[#55665B] truncate">
                          {loc.secondary}
                        </span>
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
      </div>
    </DashboardShell>
  );
}
