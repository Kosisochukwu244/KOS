import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  FileDown,
  Gamepad2,
  Navigation,
  OctagonAlert,
  RefreshCw,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import { api, type LiveStateResponse } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { CropStatusBadge, RobotLiveBadge } from '../components/StatusBadge';
import { ScoutImage } from '../components/ScoutImage';
import { DrivingPad } from '../components/DrivingPad';
import { isAutodriveState, isRobotMovingState } from '../lib/robotStatus';
import { AI_DISCLAIMER } from '../lib/insightsLogic';
import type { RobotCommand, ScoutRecord, SessionUser } from '../lib/types';

export function LivePage({ user }: { user: SessionUser }) {
  const [state, setState] = useState<LiveStateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyCmd, setBusyCmd] = useState(false);

  const [trackedCmd, setTrackedCmd] = useState<RobotCommand | null>(null);
  const [trackedRecord, setTrackedRecord] = useState<ScoutRecord | null>(null);
  const [cmdStartedMs, setCmdStartedMs] = useState<number | null>(null);
  const [showPad, setShowPad] = useState(false);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const loadLiveState = useCallback(async () => {
    try {
      const data = await api.getLiveState();
      setState(data);
      if (!trackedCmd && data.latestSnapCmd) {
        setTrackedCmd(data.latestSnapCmd);
        setTrackedRecord(data.latestSnapRecord);
      }
      if (data.robot?.state === 'MANUAL' && data.profile.status === 'active') {
        // Keep pad available when robot enters MANUAL
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh live status.');
    }
  }, [trackedCmd]);

  useEffect(() => {
    void loadLiveState();
    const id = setInterval(() => void loadLiveState(), 2000);
    return () => clearInterval(id);
  }, [loadLiveState]);

  // Poll active snap command every 2s until done/failed
  useEffect(() => {
    if (!trackedCmd || (trackedCmd.status !== 'pending' && trackedCmd.status !== 'acked')) {
      return;
    }
    const id = setInterval(async () => {
      try {
        const res = await api.getCommandStatus(trackedCmd.id);
        setTrackedCmd(res.command);
        if (res.record) {
          setTrackedRecord(res.record);
        }
      } catch {
        // Ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(id);
  }, [trackedCmd]);

  // Countdown timer for active turn
  useEffect(() => {
    const endsAt = state?.profile.turn_ends_at;
    if (state?.profile.status !== 'active' || !endsAt) {
      setCountdown('');
      return;
    }
    const tick = () => {
      const n = Date.now();
      setNowMs(n);
      const sec = Math.max(0, Math.floor((Date.parse(endsAt) - n) / 1000));
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      setCountdown(`${m}:${String(s).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [state?.profile.status, state?.profile.turn_ends_at]);

  // Automatically open DrivingPad once robot enters MANUAL after test_drive_start
  useEffect(() => {
    if (state?.profile.status === 'active' && state.robot?.state === 'MANUAL') {
      setShowPad(true);
    } else if (
      showPad &&
      (state?.profile.status !== 'active' || state?.robot?.state === 'ESTOPPED')
    ) {
      setShowPad(false);
    }
  }, [state?.profile.status, state?.robot?.state, showPad]);

  async function handleJoinQueue() {
    setError(null);
    try {
      await api.joinQueue();
      await loadLiveState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join queue.');
    }
  }

  async function handleEndTurn() {
    setError(null);
    try {
      await api.endMyTurn();
      setShowPad(false);
      await loadLiveState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to end turn.');
    }
  }

  async function handleCommand(
    cmd: 'snap_and_classify' | 'deploy_autodrive' | 'test_drive_start' | 'test_drive_stop' | 'stop' | 'estop',
  ) {
    setBusyCmd(true);
    setError(null);
    try {
      const res = await api.sendCommand(cmd);
      if (cmd === 'snap_and_classify') {
        setTrackedCmd(res.command);
        setTrackedRecord(null);
        setCmdStartedMs(Date.now());
      }
      if (cmd === 'test_drive_stop' || cmd === 'stop' || cmd === 'estop') {
        setShowPad(false);
      }
      await loadLiveState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Command failed.');
    } finally {
      setBusyCmd(false);
    }
  }

  async function handleRequestFix(recordId: string) {
    setFixingId(recordId);
    setError(null);
    try {
      const res = await api.generatePlantFix(recordId);
      if (trackedRecord?.id === recordId) {
        setTrackedRecord(res.record);
      }
      await loadLiveState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch recommendation.');
    } finally {
      setFixingId(null);
    }
  }

  const robot = state?.robot ?? null;
  const settings = state?.settings ?? null;
  const profile = state?.profile ?? null;
  const isLive = robot?.liveStatus === 'LIVE';
  const robotState = robot?.state ?? 'IDLE';
  const isMoving = isRobotMovingState(robotState);
  const autodriveRunning = isAutodriveState(robotState);
  const snapTakingLong =
    trackedCmd &&
    (trackedCmd.status === 'pending' || trackedCmd.status === 'acked') &&
    cmdStartedMs != null &&
    nowMs - cmdStartedMs > 30_000;

  return (
    <DashboardShell
      user={user}
      title="Kdroid Live"
      subtitle="Audience live scouting queue and real-time robot controls"
      headerRight={robot ? <RobotLiveBadge status={robot.liveStatus} /> : null}
    >
      {showPad && settings && (
        <DrivingPad
          robotState={robotState}
          settings={settings}
          turnEndsAt={profile?.turn_ends_at ?? null}
          onExit={() => void handleCommand('test_drive_stop')}
          onEstop={() => void handleCommand('estop')}
        />
      )}

      <div className="max-w-3xl mx-auto space-y-5">
        {/* Persistent Robot Status & Safety Banner */}
        <div
          className={`kd-card p-4 flex flex-wrap items-center justify-between gap-3 ${
            isMoving ? 'bg-[#FEF3C7] border-[#F59E0B]' : 'bg-[#F4FAF6]'
          }`}
        >
          <div className="flex items-center gap-3">
            {robot ? <RobotLiveBadge status={robot.liveStatus} /> : null}
            <div>
              <p className="font-mono text-xs uppercase font-bold text-[#0B1A10]">
                State: {robotState} · Battery: {robot?.battery_pct != null ? `${robot.battery_pct}%` : '–'}
              </p>
              <p className="text-xs text-[#55665B]">
                Heartbeat: {robot?.heartbeatAge ?? 'No heartbeat yet'}
                {state?.activeFirstName ? ` · Active driver: ${state.activeFirstName}` : ''}
              </p>
            </div>
          </div>

          {isMoving && (
            <div className="inline-flex items-center gap-2 rounded-xl bg-[#DC2626] text-white px-3.5 py-2 text-xs font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              Robot is moving, keep clear
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FECACA] bg-[#FEE2E2] p-4 text-sm text-[#B91C1C] flex items-start gap-2.5"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!state ? (
          <div className="kd-card p-8 text-center text-[#55665B]">Loading live session…</div>
        ) : profile?.status === 'new' ? (
          /* STATE: NEW */
          <div className="kd-card p-6 sm:p-10 text-center space-y-5">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B5D33]">
              Take a turn with Kdroid
            </h2>
            <p className="text-[#55665B] max-w-md mx-auto">
              One person controls Kdroid at a time. Join the queue to snap tomato health on stage or take a spin.
            </p>
            {!settings?.open_for_requests ? (
              <div className="rounded-xl bg-[#F4FAF6] border border-[#DCE8E0] p-4 text-sm font-medium text-[#55665B]">
                Queue requests are currently closed by the presenter.
              </div>
            ) : (
              <button
                type="button"
                onClick={handleJoinQueue}
                className="w-full sm:w-auto min-h-[56px] px-8 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-lg font-bold transition-colors"
              >
                Join the queue
              </button>
            )}
          </div>
        ) : profile?.status === 'waiting' ? (
          /* STATE: WAITING */
          <div className="kd-card p-6 sm:p-10 text-center space-y-6">
            <div className="w-16 h-16 rounded-full bg-[#F4FAF6] border-2 border-[#16A34A] mx-auto flex items-center justify-center">
              <Users className="w-7 h-7 text-[#16A34A] animate-live-dot" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <p className="font-mono text-sm uppercase font-bold text-[#15803D]">
                Waiting in line
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold text-[#0B1A10] tabular-nums">
                You're #{state.queuePosition} in line
              </h2>
              <p className="text-sm text-[#55665B]">
                Stay on this screen—your controls unlock automatically when the presenter admits you.
              </p>
            </div>

            {state.aheadFirstNames.length > 0 && (
              <div className="rounded-xl bg-[#F4FAF6] border border-[#DCE8E0] p-4 text-sm">
                <span className="font-semibold text-[#0B5D33]">Ahead of you: </span>
                <span className="text-[#55665B]">{state.aheadFirstNames.join(' · ')}</span>
              </div>
            )}
          </div>
        ) : profile?.status === 'active' ? (
          /* STATE: ACTIVE */
          <div className="space-y-5">
            {/* Turn Header */}
            <div className="kd-card p-5 flex items-center justify-between gap-4 border-[#16A34A]">
              <div>
                <p className="font-mono text-xs uppercase font-bold text-[#15803D]">
                  Your turn is active
                </p>
                <p className="text-sm text-[#55665B]">
                  {isLive
                    ? 'Tap Check my crop health while the tomato plant is in front of Kdroid.'
                    : `Controls disabled: robot is ${robot?.liveStatus ?? 'OFFLINE'} (${robot?.heartbeatAge ?? 'no heartbeat'}).`}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-2xl sm:text-3xl font-bold text-[#0B5D33] tabular-nums">
                  {countdown || '–'}
                </p>
                <p className="font-mono text-[11px] text-[#55665B] uppercase">Remaining</p>
              </div>
            </div>

            {/* Primary Controls (56px tall, white + green) */}
            <div className="space-y-3">
              <button
                type="button"
                disabled={!isLive || busyCmd || robotState === 'ESTOPPED'}
                onClick={() => void handleCommand('snap_and_classify')}
                className="w-full min-h-[56px] px-6 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] disabled:bg-[#94A3B8] disabled:cursor-not-allowed text-white text-lg font-bold inline-flex items-center justify-center gap-3 transition-colors shadow-sm"
              >
                <Camera className="w-5 h-5" aria-hidden="true" />
                Check my crop health
              </button>

              {settings?.allow_deploy && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={!isLive || busyCmd || robotState === 'ESTOPPED' || robotState === 'MANUAL'}
                    onClick={() => void handleCommand('deploy_autodrive')}
                    className="min-h-[56px] px-5 rounded-2xl bg-white hover:bg-[#F4FAF6] disabled:opacity-50 border-2 border-[#16A34A] text-[#0B5D33] font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Navigation className="w-5 h-5 text-[#16A34A]" aria-hidden="true" />
                    Deploy Kdroid
                  </button>
                  <button
                    type="button"
                    disabled={busyCmd}
                    onClick={() => void handleCommand('stop')}
                    className="min-h-[56px] px-5 rounded-2xl bg-white hover:bg-[#F4FAF6] border border-[#DCE8E0] text-[#0B1A10] font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Square className="w-4 h-4" aria-hidden="true" />
                    Stop autodrive
                  </button>
                </div>
              )}

              {settings?.allow_test_drive && !autodriveRunning && (
                <button
                  type="button"
                  disabled={!isLive || busyCmd || robotState === 'ESTOPPED'}
                  onClick={() => {
                    if (robotState === 'MANUAL') setShowPad(true);
                    else void handleCommand('test_drive_start');
                  }}
                  className="w-full min-h-[56px] px-5 rounded-2xl bg-[#F4FAF6] hover:bg-[#DCFCE7] disabled:opacity-50 border border-[#16A34A]/50 text-[#0B5D33] font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Gamepad2 className="w-5 h-5 text-[#16A34A]" aria-hidden="true" />
                  {robotState === 'MANUAL' ? 'Open Test drive pad' : 'Test drive'}
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCommand('estop')}
                  className="min-h-[56px] px-5 rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <OctagonAlert className="w-5 h-5" aria-hidden="true" />
                  Emergency stop
                </button>
                <button
                  type="button"
                  onClick={handleEndTurn}
                  className="min-h-[56px] px-5 rounded-2xl bg-white hover:bg-[#F4FAF6] border border-[#DCE8E0] text-[#0B1A10] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <CheckCircle2 className="w-5 h-5 text-[#16A34A]" aria-hidden="true" />
                  I'm done
                </button>
              </div>
            </div>

            {/* Snap Progress Timeline & Result Card */}
            {trackedCmd && trackedCmd.command === 'snap_and_classify' && (
              <div className="kd-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-[#0B5D33]">Crop Health Check Progress</h3>
                  <span className="font-mono text-xs uppercase text-[#55665B]">
                    {trackedCmd.status}
                    {trackedCmd.stage ? ` · ${trackedCmd.stage}` : ''}
                  </span>
                </div>

                {/* 4-step timeline */}
                <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                  {[
                    { label: 'Requested', done: true },
                    {
                      label: 'Capturing',
                      done:
                        trackedCmd.status === 'acked' ||
                        trackedCmd.stage === 'capturing' ||
                        trackedCmd.stage === 'analysing' ||
                        trackedCmd.status === 'done',
                    },
                    {
                      label: 'Analysing',
                      done:
                        trackedCmd.stage === 'analysing' ||
                        trackedCmd.stage === 'syncing' ||
                        trackedCmd.status === 'done',
                    },
                    { label: 'Done', done: trackedCmd.status === 'done' },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className={`rounded-xl py-2 px-1 border ${
                        s.done
                          ? 'bg-[#DCFCE7] border-[#16A34A] text-[#15803D] font-bold'
                          : 'bg-[#F4FAF6] border-[#DCE8E0] text-[#55665B]'
                      }`}
                    >
                      {s.label}
                    </div>
                  ))}
                </div>

                {snapTakingLong && (
                  <div className="rounded-xl bg-[#FEF3C7] border border-[#FDE68A] p-3 flex items-center justify-between gap-3 text-sm text-[#B45309]">
                    <span className="inline-flex items-center gap-2">
                      <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Taking longer than expected.
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCommand('snap_and_classify')}
                      className="min-h-[40px] px-3 rounded-lg bg-white border border-[#F59E0B] font-semibold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Try again
                    </button>
                  </div>
                )}

                {trackedCmd.status === 'failed' && (
                  <div className="rounded-xl bg-[#FEE2E2] border border-[#FECACA] p-3 text-sm text-[#B91C1C]">
                    Capture failed: {trackedCmd.result || 'Robot reported an error.'}
                  </div>
                )}

                {trackedRecord && (
                  <div className="pt-2 border-t border-[#DCE8E0] grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                    <div className="sm:col-span-5">
                      <ScoutImage
                        src={trackedRecord.image_url}
                        alt={`Tomato capture ${trackedRecord.capture_id}`}
                        captureId={trackedRecord.capture_id}
                        capturedAt={trackedRecord.captured_at}
                        confidence={trackedRecord.confidence}
                        status={trackedRecord.status}
                      />
                    </div>
                    <div className="sm:col-span-7 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <CropStatusBadge status={trackedRecord.status} />
                        {trackedRecord.confidence != null && (
                          <span className="font-mono text-xs text-[#55665B] tabular-nums">
                            {Math.round(trackedRecord.confidence * 100)}% confidence
                          </span>
                        )}
                      </div>

                      {trackedRecord.status === 'not_target' ? (
                        <p className="text-sm text-[#0B1A10] font-medium">
                          This frame does not appear to show a tomato crop. Point the camera at a tomato plant and try again.
                        </p>
                      ) : (
                        <>
                          <h4 className="text-lg font-bold text-[#0B1A10]">
                            {trackedRecord.disease_guess || 'Healthy tomato foliage'}
                          </h4>
                          <p className="font-mono text-xs text-[#55665B]">
                            Ripeness: {trackedRecord.ripeness || 'not assessed'}
                          </p>
                          {trackedRecord.note && (
                            <p className="text-sm text-[#55665B]">{trackedRecord.note}</p>
                          )}
                        </>
                      )}

                      {trackedRecord.ai_recommendation ? (
                        <div className="rounded-xl bg-[#F4FAF6] border border-[#DCE8E0] p-3.5 space-y-2 text-sm">
                          <p className="font-semibold text-[#0B5D33]">Recommended steps</p>
                          <p className="text-[#0B1A10]">{trackedRecord.ai_recommendation.summary}</p>
                          <ul className="list-disc pl-4 space-y-1 text-[#55665B]">
                            {trackedRecord.ai_recommendation.steps.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                          <p className="text-[11px] text-[#55665B] italic pt-1">{AI_DISCLAIMER}</p>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={fixingId === trackedRecord.id}
                          onClick={() => void handleRequestFix(trackedRecord.id)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#0B5D33] hover:bg-[#15803D] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                        >
                          <Sparkles className="w-4 h-4" aria-hidden="true" />
                          {fixingId === trackedRecord.id ? 'Generating guidance…' : 'Get recommended fix'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Live Autodrive Feed during this turn */}
            {state.turnRecords.length > 0 && (
              <div className="kd-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-[#0B5D33]">Live captures from your turn</h3>
                  <span className="font-mono text-xs text-[#55665B] tabular-nums">
                    {state.turnRecords.length} total
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {state.turnRecords.map((rec) => (
                    <Link
                      key={rec.id}
                      to={`/dashboard/plants/${rec.id}`}
                      className="rounded-xl border border-[#DCE8E0] p-3 hover:bg-[#F4FAF6] transition-colors flex gap-3 items-center"
                    >
                      <div className="w-20 shrink-0">
                        <ScoutImage
                          src={rec.image_url}
                          alt={rec.capture_id}
                          captureId={rec.capture_id}
                          status={rec.status}
                          compact
                          className="aspect-square"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <CropStatusBadge status={rec.status} />
                        <p className="text-sm font-bold text-[#0B1A10] truncate">
                          {rec.disease_guess || 'Healthy'}
                        </p>
                        <p className="text-xs text-[#55665B] truncate">
                          {rec.distance_m != null ? `${rec.distance_m.toFixed(1)} m` : rec.capture_id}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* STATE: DONE */
          <div className="kd-card p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <span className="font-mono text-xs uppercase font-bold text-[#15803D]">
                Turn completed
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B1A10]">
                Thanks for scouting with Kdroid!
              </h2>
              <p className="text-[#55665B]">
                You captured {state.turnRecords.length}{' '}
                {state.turnRecords.length === 1 ? 'plant frame' : 'plant frames'} during your session.
              </p>
            </div>

            {state.turnRecords.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {state.turnRecords.map((rec) => (
                  <Link
                    key={rec.id}
                    to={`/dashboard/plants/${rec.id}`}
                    className="rounded-xl border border-[#DCE8E0] p-3 hover:bg-[#F4FAF6] transition-colors space-y-2"
                  >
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
                      <span className="text-xs font-semibold text-[#0B5D33] truncate">
                        {rec.disease_guess || 'Healthy'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <Link
                to="/dashboard/gallery"
                className="min-h-[48px] px-5 rounded-xl bg-[#0B5D33] text-white font-semibold inline-flex items-center gap-2"
              >
                View my results
              </Link>
              <a
                href="/api/insights/report.pdf"
                className="min-h-[48px] px-5 rounded-xl border border-[#DCE8E0] bg-white hover:bg-[#F4FAF6] text-[#0B1A10] font-semibold inline-flex items-center gap-2"
              >
                <FileDown className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                Download my report
              </a>
              <button
                type="button"
                onClick={handleJoinQueue}
                className="min-h-[48px] px-5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold inline-flex items-center gap-2"
              >
                Join again
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
