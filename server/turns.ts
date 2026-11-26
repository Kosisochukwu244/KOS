import { getEnvConfig } from './config';
import {
  getAllProfiles,
  getDemoSettings,
  getFarmAndRobot,
  getProfileById,
  getSupabaseAdmin,
  insertRobotCommand,
  updateProfileStatus,
  upsertRobotDrive,
} from './store';
import type { Profile } from '../src/lib/types';
import { shouldExpireTurn } from '../src/lib/turnsLogic';

async function enforceTurnStopSafety(robotId: string, reason: string) {
  await Promise.all([
    insertRobotCommand({
      robotId,
      command: 'stop',
      payload: { reason },
      userId: null,
      issuedBy: 'system',
    }).catch(() => undefined),
    upsertRobotDrive({
      robotId,
      x: 0,
      z: 0,
      userId: null,
    }).catch(() => undefined),
  ]);
}

export async function endTurn(reason: string = 'turn_ended'): Promise<string | null> {
  const cfg = getEnvConfig();
  const { robot } = await getFarmAndRobot();
  const robotId = robot?.id || cfg.robotId;

  const sb = getSupabaseAdmin();
  let endedUserId: string | null = null;

  if (!sb) {
    const profiles = await getAllProfiles();
    const active = profiles.find((p) => p.status === 'active');
    if (active) {
      await updateProfileStatus(active.user_id, {
        status: 'done',
        turn_ended_at: new Date().toISOString(),
      });
      endedUserId = active.user_id;
    }
  } else {
    const { data, error } = await sb.rpc('end_turn');
    if (error) throw error;
    endedUserId = (data as string | null) ?? null;
  }

  if (endedUserId) {
    await enforceTurnStopSafety(robotId, reason);
  }
  return endedUserId;
}

export async function admit(userId: string, overrideMinutes?: number): Promise<Profile> {
  const cfg = getEnvConfig();
  const { robot } = await getFarmAndRobot();
  const robotId = robot?.id || cfg.robotId;
  const settings = await getDemoSettings();
  const minutes = Math.max(1, Math.min(overrideMinutes ?? settings.turn_minutes ?? 3, 60));

  const target = await getProfileById(userId);
  if (!target) throw new Error('User profile not found.');
  if (target.status === 'removed') {
    throw new Error('Cannot admit a removed user. Restore them first.');
  }

  const allProfiles = await getAllProfiles();
  const priorActive = allProfiles.find((p) => p.status === 'active' && p.user_id !== userId);

  const sb = getSupabaseAdmin();
  let admitted: Profile;

  if (!sb) {
    const now = Date.now();
    if (priorActive) {
      await updateProfileStatus(priorActive.user_id, {
        status: 'done',
        turn_ended_at: new Date(now).toISOString(),
      });
    }
    admitted = await updateProfileStatus(userId, {
      status: 'active',
      turn_started_at: new Date(now).toISOString(),
      turn_ends_at: new Date(now + minutes * 60_000).toISOString(),
      turn_ended_at: null,
    });
  } else {
    const { data, error } = await sb.rpc('admit_user', {
      p_user: userId,
      p_minutes: minutes,
    });
    if (error) throw error;
    admitted = data as Profile;
  }

  if (priorActive) {
    await enforceTurnStopSafety(robotId, 'admitted_next_user');
  }

  return admitted;
}

export async function getActiveTurn(): Promise<Profile | null> {
  const all = await getAllProfiles();
  const active = all.find((p) => p.status === 'active') ?? null;

  if (active && shouldExpireTurn(active, Date.now())) {
    await endTurn('timer_expired');
    const settings = await getDemoSettings();
    if (settings.auto_admit_next) {
      const updatedProfiles = await getAllProfiles();
      const oldestWaiting = updatedProfiles
        .filter((p) => p.status === 'waiting')
        .sort((a, b) => Date.parse(a.queued_at || a.created_at) - Date.parse(b.queued_at || b.created_at))[0];
      if (oldestWaiting) {
        return admit(oldestWaiting.user_id);
      }
    }
    return null;
  }

  return active;
}

export async function requestTurn(userId: string): Promise<Profile> {
  const settings = await getDemoSettings();
  if (!settings.open_for_requests) {
    throw new Error('Queue requests are currently closed by the presenter.');
  }

  const profile = await getProfileById(userId);
  if (!profile) throw new Error('Profile not found.');
  if (profile.status === 'removed') {
    throw new Error('Your access has been removed.');
  }
  if (profile.status === 'active') {
    return profile;
  }

  const active = await getActiveTurn();
  if (!active && settings.auto_admit_next) {
    return admit(userId);
  }

  return updateProfileStatus(userId, {
    status: 'waiting',
    queued_at: profile.status === 'waiting' && profile.queued_at ? profile.queued_at : new Date().toISOString(),
  });
}

export async function extendActiveTurn(extraMinutes: number = 1): Promise<Profile | null> {
  const active = await getActiveTurn();
  if (!active) return null;
  const currentEnd = active.turn_ends_at ? Date.parse(active.turn_ends_at) : Date.now();
  const base = Math.max(Date.now(), currentEnd);
  const nextEnd = new Date(base + extraMinutes * 60_000).toISOString();
  return updateProfileStatus(active.user_id, { turn_ends_at: nextEnd });
}
