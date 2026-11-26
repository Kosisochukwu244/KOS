import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api, type RobotWithStatus } from '../lib/api';
import { CropStatusBadge, RobotLiveBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import type { ScoutRecord } from '../lib/types';

export function StagePage() {
  const [stage, setStage] = useState<{
    activeFirstName: string | null;
    turnEndsAt: string | null;
    queueLength: number;
    robot: RobotWithStatus | null;
    latestRecord: ScoutRecord | null;
  } | null>(null);
  const [timer, setTimer] = useState('–');

  useEffect(() => {
    const load = () =>
      api
        .getStageData()
        .then(setStage)
        .catch(() => undefined);

    void load();
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!stage?.turnEndsAt) {
      setTimer('–');
      return;
    }
    const tick = () => {
      const sec = Math.max(0, Math.floor((Date.parse(stage.turnEndsAt!) - Date.now()) / 1000));
      setTimer(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [stage?.turnEndsAt]);

  const latest = stage?.latestRecord ?? null;

  return (
    <div className="min-h-screen bg-white text-[#0B1A10] p-6 sm:p-10 flex flex-col justify-between text-[28px] leading-tight">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-6 border-b-2 border-[#DCE8E0] pb-6">
        <div className="flex items-center gap-5">
          <Link
            to="/dashboard/admin"
            className="min-h-[48px] min-w-[48px] rounded-xl border border-[#DCE8E0] flex items-center justify-center text-[#55665B] hover:bg-[#F4FAF6]"
            aria-label="Back to Admin Console"
          >
            <ArrowLeft className="w-6 h-6" />
          </Link>
          <span className="font-display font-bold text-[#0B5D33] text-4xl">Kdroid Live Stage</span>
        </div>

        <div className="flex items-center gap-4">
          {stage?.robot && <RobotLiveBadge status={stage.robot.liveStatus} />}
          <span className="font-mono text-2xl font-bold px-4 py-2 rounded-xl bg-[#F4FAF6] border border-[#DCE8E0]">
            {stage?.robot?.state ?? 'IDLE'}
          </span>
        </div>
      </div>

      {/* Main Projector Grid */}
      <div className="my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-3xl bg-[#F4FAF6] border-2 border-[#16A34A] p-8 space-y-4">
            <p className="font-mono text-xl uppercase text-[#15803D] font-bold">
              Now playing
            </p>
            <p className="text-5xl sm:text-6xl font-bold text-[#0B1A10]">
              {stage?.activeFirstName || 'Waiting for next guest'}
            </p>
            <div className="flex flex-wrap items-center gap-8 pt-2">
              <div>
                <p className="text-lg text-[#55665B]">Time left</p>
                <p className="font-mono text-4xl font-bold text-[#0B5D33] tabular-nums">{timer}</p>
              </div>
              <div>
                <p className="text-lg text-[#55665B]">Queue length</p>
                <p className="font-mono text-4xl font-bold text-[#0B1A10] tabular-nums">
                  {stage?.queueLength ?? 0}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          {latest ? (
            <div className="rounded-3xl border-2 border-[#DCE8E0] p-6 space-y-4 bg-white">
              <ScoutImage
                src={latest.image_url}
                alt={latest.capture_id}
                captureId={latest.capture_id}
                capturedAt={latest.captured_at}
                confidence={latest.confidence}
                status={latest.status}
              />
              <div className="flex items-center justify-between gap-4">
                <CropStatusBadge status={latest.status} />
                <span className="font-mono text-2xl font-bold text-[#0B1A10]">
                  {latest.disease_guess || 'Healthy tomato'}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border-2 border-[#DCE8E0] p-10 text-center text-[#55665B]">
              Latest capture will appear here automatically.
            </div>
          )}
        </div>
      </div>

      <p className="text-xl text-[#55665B] font-mono text-center">
        One guest controls Kdroid at a time · Keep clear when moving
      </p>
    </div>
  );
}
