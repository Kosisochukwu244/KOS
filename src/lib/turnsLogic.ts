import type {
  DemoSettings,
  Profile,
  RobotCommand,
  RobotCommandType,
  RobotLiveStatus,
  RobotState,
} from './types';
import { isAutodriveState } from './robotStatus';

export const ALLOWED_COMMANDS: readonly RobotCommandType[] = [
  'snap_and_classify',
  'deploy_autodrive',
  'test_drive_start',
  'test_drive_stop',
  'stop',
  'estop',
  'clear_estop',
] as const;

export function isValidCommand(cmd: unknown): cmd is RobotCommandType {
  return typeof cmd === 'string' && (ALLOWED_COMMANDS as readonly string[]).includes(cmd);
}

export function shouldExpireTurn(
  profile: Pick<Profile, 'status' | 'turn_ends_at'> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!profile || profile.status !== 'active' || !profile.turn_ends_at) return false;
  const endsMs = Date.parse(profile.turn_ends_at);
  if (Number.isNaN(endsMs)) return false;
  return endsMs <= nowMs;
}

export function extractFirstName(
  displayName: string | null | undefined,
  fallbackLabel: string = 'Guest',
): string {
  const trimmed = (displayName ?? '').trim();
  if (!trimmed) return fallbackLabel;
  const first = trimmed.split(/\s+/)[0];
  return first || fallbackLabel;
}

export function computeQueueInfo(
  allProfiles: Array<Pick<Profile, 'user_id' | 'display_name' | 'status' | 'queued_at'>>,
  targetUserId: string,
): { position: number; aheadFirstNames: string[]; totalWaiting: number } {
  const waiting = allProfiles
    .filter((p) => p.status === 'waiting')
    .sort((a, b) => {
      const ta = a.queued_at ? Date.parse(a.queued_at) : 0;
      const tb = b.queued_at ? Date.parse(b.queued_at) : 0;
      return ta - tb;
    });

  const idx = waiting.findIndex((p) => p.user_id === targetUserId);
  if (idx === -1) {
    return { position: 0, aheadFirstNames: [], totalWaiting: waiting.length };
  }

  return {
    position: idx + 1,
    aheadFirstNames: waiting.slice(0, idx).map((p) => extractFirstName(p.display_name)),
    totalWaiting: waiting.length,
  };
}

export function maskIssuedBy(isAdmin: boolean, userId: string): string {
  if (isAdmin) return 'admin';
  const hexOnly = userId.replace(/[^a-f0-9]/gi, '').toLowerCase();
  const suffix = (hexOnly.slice(0, 4) || '0000').padEnd(4, '0');
  return `user ${suffix}`;
}

export interface CommandAuthInput {
  isAdmin: boolean;
  profileStatus: Profile['status'];
  command: RobotCommandType;
  settings: DemoSettings;
  robotLiveStatus: RobotLiveStatus;
  robotState: RobotState;
  hasInFlightSnap: boolean;
  lastNonStopCommandAtMs: number | null;
  nowMs: number;
}

export type CommandAuthResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export function validateCommandRequest(input: CommandAuthInput): CommandAuthResult {
  const {
    isAdmin,
    profileStatus,
    command,
    settings,
    robotLiveStatus,
    robotState,
    hasInFlightSnap,
    lastNonStopCommandAtMs,
    nowMs,
  } = input;

  if (profileStatus === 'removed') {
    return { ok: false, status: 403, error: 'Your access has been removed.' };
  }

  if (!isAdmin) {
    if (profileStatus !== 'active') {
      return {
        ok: false,
        status: 403,
        error: 'Only the active turn holder can control Kdroid right now.',
      };
    }
    if (command === 'clear_estop') {
      return {
        ok: false,
        status: 403,
        error: 'Only the presenter admin can clear an emergency stop.',
      };
    }
    if (command === 'deploy_autodrive' && !settings.allow_deploy) {
      return {
        ok: false,
        status: 403,
        error: 'Autodrive deployment is disabled by the presenter.',
      };
    }
    if (
      (command === 'test_drive_start' || command === 'test_drive_stop') &&
      !settings.allow_test_drive
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Manual test drive is disabled by the presenter.',
      };
    }
  }

  const alwaysAllowed =
    command === 'stop' || command === 'estop' || command === 'test_drive_stop';

  if (!alwaysAllowed && robotLiveStatus !== 'LIVE') {
    return {
      ok: false,
      status: 409,
      error: `Robot is ${robotLiveStatus}. Commands require a LIVE heartbeat.`,
    };
  }

  if (
    (command === 'deploy_autodrive' || command === 'test_drive_start') &&
    robotState === 'ESTOPPED'
  ) {
    return {
      ok: false,
      status: 409,
      error: 'Robot is ESTOPPED. Presenter must clear the emergency stop first.',
    };
  }

  if (command === 'test_drive_start' && isAutodriveState(robotState)) {
    return {
      ok: false,
      status: 409,
      error: 'Autodrive is currently running. Tap Stop before starting Test drive.',
    };
  }

  if (command === 'deploy_autodrive' && robotState === 'MANUAL') {
    return {
      ok: false,
      status: 409,
      error: 'Exit Test drive before deploying Autodrive.',
    };
  }

  if (!alwaysAllowed) {
    if (command === 'snap_and_classify' && hasInFlightSnap) {
      return {
        ok: false,
        status: 409,
        error: 'A crop health capture is already in progress. Please wait for it to finish.',
      };
    }

    if (lastNonStopCommandAtMs != null && nowMs - lastNonStopCommandAtMs < 3000) {
      return {
        ok: false,
        status: 429,
        error: 'Please wait a moment between commands (3 s cooldown).',
      };
    }
  }

  return { ok: true };
}

export function isNonStopCommand(cmd: RobotCommand['command']): boolean {
  return cmd !== 'stop' && cmd !== 'estop' && cmd !== 'test_drive_stop';
}
