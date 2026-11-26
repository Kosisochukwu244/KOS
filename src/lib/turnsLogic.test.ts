import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeQueueInfo,
  maskIssuedBy,
  shouldExpireTurn,
  validateCommandRequest,
} from './turnsLogic';
import type { DemoSettings } from './types';

const baseSettings: DemoSettings = {
  id: 1,
  turn_minutes: 3,
  auto_admit_next: false,
  allow_deploy: false,
  allow_test_drive: false,
  test_drive_max_mps: 0.2,
  test_drive_max_rad_s: 0.8,
  open_for_requests: true,
};

test('computeQueueInfo returns 1-based position and only first names ahead', () => {
  const profiles = [
    { user_id: 'u2', display_name: 'Bob Builder', status: 'waiting' as const, queued_at: '2026-11-26T10:01:00Z' },
    { user_id: 'u1', display_name: 'Alice Wonder', status: 'waiting' as const, queued_at: '2026-11-26T10:00:00Z' },
    { user_id: 'u3', display_name: 'Charlie Day', status: 'waiting' as const, queued_at: '2026-11-26T10:02:00Z' },
  ];
  const info = computeQueueInfo(profiles, 'u3');
  assert.equal(info.position, 3);
  assert.deepEqual(info.aheadFirstNames, ['Alice', 'Bob']);
});

test('maskIssuedBy never leaks email and formats user hex prefix', () => {
  assert.equal(maskIssuedBy(true, 'ab12cd34-5678'), 'admin');
  assert.equal(maskIssuedBy(false, 'ab12cd34-5678'), 'user ab12');
});

test('shouldExpireTurn detects expired active turns', () => {
  const now = Date.UTC(2026, 10, 26, 12, 0, 0);
  assert.equal(
    shouldExpireTurn({ status: 'active', turn_ends_at: new Date(now - 1000).toISOString() }, now),
    true,
  );
  assert.equal(
    shouldExpireTurn({ status: 'active', turn_ends_at: new Date(now + 10000).toISOString() }, now),
    false,
  );
});

test('validateCommandRequest enforces active turn, flags, estop, and cooldowns', () => {
  const now = Date.UTC(2026, 10, 26, 12, 0, 10);

  // Non-active user cannot snap
  const nonActive = validateCommandRequest({
    isAdmin: false,
    profileStatus: 'waiting',
    command: 'snap_and_classify',
    settings: baseSettings,
    robotLiveStatus: 'LIVE',
    robotState: 'IDLE',
    hasInFlightSnap: false,
    lastNonStopCommandAtMs: null,
    nowMs: now,
  });
  assert.equal(nonActive.ok, false);

  // Active user cannot clear_estop
  const clearDenied = validateCommandRequest({
    isAdmin: false,
    profileStatus: 'active',
    command: 'clear_estop',
    settings: baseSettings,
    robotLiveStatus: 'LIVE',
    robotState: 'ESTOPPED',
    hasInFlightSnap: false,
    lastNonStopCommandAtMs: null,
    nowMs: now,
  });
  assert.equal(clearDenied.ok, false);

  // Stop & estop bypass LIVE check and cooldown
  const stopAllowed = validateCommandRequest({
    isAdmin: false,
    profileStatus: 'active',
    command: 'estop',
    settings: baseSettings,
    robotLiveStatus: 'OFFLINE',
    robotState: 'DRIVING',
    hasInFlightSnap: true,
    lastNonStopCommandAtMs: now - 500,
    nowMs: now,
  });
  assert.equal(stopAllowed.ok, true);

  // Duplicate in-flight snap rejected with 409
  const inflight = validateCommandRequest({
    isAdmin: false,
    profileStatus: 'active',
    command: 'snap_and_classify',
    settings: baseSettings,
    robotLiveStatus: 'LIVE',
    robotState: 'IDLE',
    hasInFlightSnap: true,
    lastNonStopCommandAtMs: null,
    nowMs: now,
  });
  assert.deepEqual(inflight, {
    ok: false,
    status: 409,
    error: 'A crop health capture is already in progress. Please wait for it to finish.',
  });
});
