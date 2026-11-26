import type { DemoSettings, RobotLiveStatus, RobotState, ScoutRecord } from './types';

export const LIVE_THRESHOLD_MS = 20_000;
export const IDLE_THRESHOLD_MS = 5 * 60_000;
export const DRIVE_DEADZONE = 0.1;

export function deriveRobotStatus(
  lastSeenAt: string | null | undefined,
  nowMs: number = Date.now(),
): RobotLiveStatus {
  if (!lastSeenAt) return 'OFFLINE';
  const parsed = Date.parse(lastSeenAt);
  if (Number.isNaN(parsed)) return 'OFFLINE';
  const ageMs = Math.max(0, nowMs - parsed);
  if (ageMs < LIVE_THRESHOLD_MS) return 'LIVE';
  if (ageMs < IDLE_THRESHOLD_MS) return 'IDLE';
  return 'OFFLINE';
}

export function formatHeartbeatAge(
  lastSeenAt: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!lastSeenAt) return 'No heartbeat yet';
  const parsed = Date.parse(lastSeenAt);
  if (Number.isNaN(parsed)) return 'No heartbeat yet';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return `${diffSec} s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} ${diffMonths === 1 ? 'month' : 'months'} ago`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears} ${diffYears === 1 ? 'yr' : 'yrs'} ago`;
}

export function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatRecordLocation(record: Pick<
  ScoutRecord,
  'row_number' | 'plant_index' | 'scout_run_id' | 'seq' | 'distance_m' | 'captured_at'
>): { primary: string; secondary: string } {
  if (record.row_number != null && record.plant_index != null) {
    return {
      primary: `Row ${record.row_number} · Plant ${record.plant_index}`,
      secondary: formatShortTime(record.captured_at),
    };
  }
  if (record.scout_run_id) {
    const shortRun = record.scout_run_id.slice(0, 6);
    const seqLabel = record.seq != null ? ` · #${record.seq}` : '';
    const secondary =
      record.distance_m != null
        ? `${record.distance_m.toFixed(1)} m`
        : formatShortTime(record.captured_at);
    return {
      primary: `Run ${shortRun}${seqLabel}`,
      secondary,
    };
  }
  return {
    primary: `Captured ${formatShortTime(record.captured_at)}`,
    secondary: 'Direct snap',
  };
}

export function isRobotMovingState(state: RobotState | string | null | undefined): boolean {
  return state === 'DRIVING' || state === 'TURNING' || state === 'MANUAL';
}

export function isAutodriveState(state: RobotState | string | null | undefined): boolean {
  return (
    state === 'DRIVING' ||
    state === 'CHECKING' ||
    state === 'CAPTURING' ||
    state === 'ANALYSING' ||
    state === 'TURNING'
  );
}

export function sanitizeDriveIntent(
  rawX: unknown,
  rawZ: unknown,
  deadzone: number = DRIVE_DEADZONE,
): { x: number; z: number } | null {
  if (typeof rawX !== 'number' || typeof rawZ !== 'number') return null;
  if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return null;

  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const applyDeadzone = (v: number) => (Math.abs(v) < deadzone ? 0 : v);
  const round2 = (v: number) => {
    const r = Math.round(v * 100) / 100;
    return Object.is(r, -0) ? 0 : r;
  };

  return {
    x: round2(applyDeadzone(clamp(rawX))),
    z: round2(applyDeadzone(clamp(rawZ))),
  };
}

export function computeEffectiveSpeeds(
  x: number,
  z: number,
  settings: Pick<DemoSettings, 'test_drive_max_mps' | 'test_drive_max_rad_s'>,
  robotHardMaxMps: number = 0.3,
  robotHardMaxRadS: number = 1.2,
): { vx: number; wz: number; maxMps: number; maxRadS: number } {
  const maxMps = Math.min(settings.test_drive_max_mps, robotHardMaxMps);
  const maxRadS = Math.min(settings.test_drive_max_rad_s, robotHardMaxRadS);
  return {
    vx: Math.round(x * maxMps * 1000) / 1000,
    wz: Math.round(z * maxRadS * 1000) / 1000,
    maxMps,
    maxRadS,
  };
}
