import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEffectiveSpeeds,
  deriveRobotStatus,
  formatHeartbeatAge,
  formatRecordLocation,
  sanitizeDriveIntent,
} from './robotStatus';

test('deriveRobotStatus obeys 20s LIVE and 5m IDLE thresholds', () => {
  const now = Date.UTC(2026, 10, 26, 12, 0, 0);
  assert.equal(deriveRobotStatus(null, now), 'OFFLINE');
  assert.equal(deriveRobotStatus(new Date(now - 5_000).toISOString(), now), 'LIVE');
  assert.equal(deriveRobotStatus(new Date(now - 19_999).toISOString(), now), 'LIVE');
  assert.equal(deriveRobotStatus(new Date(now - 20_000).toISOString(), now), 'IDLE');
  assert.equal(deriveRobotStatus(new Date(now - 299_000).toISOString(), now), 'IDLE');
  assert.equal(deriveRobotStatus(new Date(now - 300_000).toISOString(), now), 'OFFLINE');
});

test('formatHeartbeatAge produces readable units and never raw huge minute totals', () => {
  const now = Date.UTC(2026, 10, 26, 12, 0, 0);
  assert.equal(formatHeartbeatAge(null, now), 'No heartbeat yet');
  assert.equal(formatHeartbeatAge(new Date(now - 12_000).toISOString(), now), '12 s ago');
  assert.equal(formatHeartbeatAge(new Date(now - 4 * 60_000).toISOString(), now), '4 min ago');
  assert.equal(formatHeartbeatAge(new Date(now - 90 * 86_400_000).toISOString(), now), '3 months ago');
});

test('formatRecordLocation handles missing grid positions without Location unknown', () => {
  const runRec = formatRecordLocation({
    row_number: null,
    plant_index: null,
    scout_run_id: 'run987654',
    seq: 4,
    distance_m: 3.45,
    captured_at: '2026-11-26T10:00:00.000Z',
  });
  assert.equal(runRec.primary, 'Run run987 · #4');
  assert.equal(runRec.secondary, '3.5 m');

  const gridRec = formatRecordLocation({
    row_number: 2,
    plant_index: 7,
    scout_run_id: null,
    seq: null,
    distance_m: null,
    captured_at: '2026-11-26T10:00:00.000Z',
  });
  assert.equal(gridRec.primary, 'Row 2 · Plant 7');
});

test('sanitizeDriveIntent clamps, deadzones, and rounds to 2 decimals', () => {
  assert.deepEqual(sanitizeDriveIntent(1.8, -1.4), { x: 1, z: -1 });
  assert.deepEqual(sanitizeDriveIntent(0.08, -0.09), { x: 0, z: 0 });
  assert.deepEqual(sanitizeDriveIntent(0.556, -0.234), { x: 0.56, z: -0.23 });
  assert.equal(sanitizeDriveIntent('0.5', 0), null);
});

test('computeEffectiveSpeeds obeys lower of settings and hard robot cap', () => {
  const res = computeEffectiveSpeeds(
    1,
    -1,
    { test_drive_max_mps: 0.25, test_drive_max_rad_s: 1.5 },
    0.2,
    0.8,
  );
  assert.equal(res.maxMps, 0.2);
  assert.equal(res.maxRadS, 0.8);
  assert.equal(res.vx, 0.2);
  assert.equal(res.wz, -0.8);
});
