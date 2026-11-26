import fs from 'node:fs';
import path from 'node:path';
import { config } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

config({
  path: [path.resolve(process.cwd(), '.env.local'), path.resolve(process.cwd(), '.env')],
  quiet: true,
});

const ROBOT_ID = process.env.ROBOT_ID || 'kdroid-1';
const FARM_ID = process.env.FARM_ID || 'farm-1';
const HARD_MAX_MPS = 0.25;
const HARD_MAX_RAD_S = 1.0;

type RobotState =
  | 'IDLE'
  | 'DRIVING'
  | 'CHECKING'
  | 'CAPTURING'
  | 'ANALYSING'
  | 'TURNING'
  | 'MANUAL'
  | 'BLOCKED'
  | 'STOPPED'
  | 'ESTOPPED';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  if (!process.argv.includes('--confirm')) {
    console.error(
      'Refusing to run fake-robot without --confirm.\nUsage: npm run fake-robot -- --confirm\nCleanup fake captures with: delete from public.scout_records where capture_id like \'fake-%\';',
    );
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });

  let state: RobotState = 'IDLE';
  let batteryPct = 91;
  let autodriveActive = false;
  let autodriveRunId = '';
  let autodriveSeq = 0;
  let autodriveDist = 0;

  let manualActive = false;
  let lastSeenSeq = -1;
  let leaseExpiresAtMs = 0;
  let currentlyMovingManual = false;

  async function sendHeartbeat() {
    const { error } = await supabase
      .from('robots')
      .update({
        last_seen_at: new Date().toISOString(),
        state,
        battery_pct: batteryPct,
        last_error: state === 'ESTOPPED' ? 'Emergency stop latched' : null,
      })
      .eq('robot_id', ROBOT_ID);

    if (error) {
      console.error('[heartbeat] error:', error.message);
    }
  }

  async function logEvent(level: 'info' | 'warn' | 'error', message: string) {
    console.log(`[${level.toUpperCase()}] ${message}`);
    await supabase.from('robot_events').insert({
      robot_id: ROBOT_ID,
      level,
      message,
    });
  }

  async function maybeUploadFakeImage(captureId: string): Promise<string | null> {
    const localPath = process.env.FAKE_IMAGE;
    if (!localPath) return null;
    const resolved = path.resolve(localPath);
    if (!fs.existsSync(resolved)) {
      console.warn(`[fake-robot] FAKE_IMAGE not found at ${resolved}; using null image_url`);
      return null;
    }
    const bytes = fs.readFileSync(resolved);
    const ext = path.extname(resolved) || '.jpg';
    const storagePath = `fake/${captureId}${ext}`;
    const { error } = await supabase.storage
      .from('scout-images')
      .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: true });
    if (error) {
      console.warn('[fake-robot] storage upload failed:', error.message);
      return null;
    }
    const { data } = supabase.storage.from('scout-images').getPublicUrl(storagePath);
    return data.publicUrl;
  }

  function randomClassification() {
    const pool = [
      {
        status: 'healthy' as const,
        disease_guess: null,
        ripeness: 'turning',
        confidence: 0.93,
        note: 'Healthy tomato foliage with clean leaf margins.',
      },
      {
        status: 'diseased' as const,
        disease_guess: 'Early Blight',
        ripeness: 'green',
        confidence: 0.87,
        note: 'Target-ring necrotic spots detected on lower leaflet.',
      },
      {
        status: 'caution' as const,
        disease_guess: 'Magnesium Deficiency',
        ripeness: 'mature_green',
        confidence: 0.76,
        note: 'Mild interveinal chlorosis on older leaves.',
      },
      {
        status: 'not_target' as const,
        disease_guess: null,
        ripeness: null,
        confidence: 0.91,
        note: 'No tomato crop detected in camera view.',
      },
    ];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  async function createFakeRecord(opts: {
    commandId?: string;
    scoutRunId?: string;
    seq?: number;
    distanceM?: number;
  }): Promise<string> {
    const captureId = `fake-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const cls = randomClassification();
    const imageUrl = await maybeUploadFakeImage(captureId);
    const { error } = await supabase.from('scout_records').insert({
      capture_id: captureId,
      farm_id: FARM_ID,
      robot_id: ROBOT_ID,
      crop: 'tomato',
      crop_type: 'tomato',
      status: cls.status,
      disease_guess: cls.disease_guess,
      ripeness: cls.ripeness,
      confidence: String(cls.confidence),
      notes: cls.note,
      note: cls.note,
      image_url: imageUrl,
      scout_run_id: opts.scoutRunId ?? null,
      seq: opts.seq ?? null,
      distance_m: opts.distanceM ?? null,
      command_id: opts.commandId ?? null,
      captured_at: new Date().toISOString(),
    });
    if (error) {
      throw error;
    }
    return captureId;
  }

  async function handleCommand(cmd: { id: string; command: string }) {
    console.log(`[cmd] received ${cmd.command} (${cmd.id})`);
    await supabase
      .from('robot_commands')
      .update({ status: 'acked', updated_at: new Date().toISOString() })
      .eq('id', cmd.id);

    if (cmd.command === 'estop') {
      autodriveActive = false;
      manualActive = false;
      currentlyMovingManual = false;
      state = 'ESTOPPED';
      await sendHeartbeat();
      await logEvent('warn', 'Emergency stop latched via command');
      await supabase
        .from('robot_commands')
        .update({ status: 'done', result: 'ESTOPPED', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      return;
    }

    if (cmd.command === 'clear_estop') {
      state = 'IDLE';
      await sendHeartbeat();
      await logEvent('info', 'Emergency stop cleared');
      await supabase
        .from('robot_commands')
        .update({ status: 'done', result: 'IDLE', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      return;
    }

    if (cmd.command === 'stop') {
      autodriveActive = false;
      manualActive = false;
      currentlyMovingManual = false;
      if (state !== 'ESTOPPED') state = 'STOPPED';
      await sendHeartbeat();
      await logEvent('info', 'Robot stopped');
      await supabase
        .from('robot_commands')
        .update({ status: 'done', result: 'STOPPED', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      await sleep(500);
      if (state === 'STOPPED') {
        state = 'IDLE';
        await sendHeartbeat();
      }
      return;
    }

    if (state === 'ESTOPPED') {
      await supabase
        .from('robot_commands')
        .update({
          status: 'failed',
          result: 'Robot is ESTOPPED',
          updated_at: new Date().toISOString(),
        })
        .eq('id', cmd.id);
      return;
    }

    if (cmd.command === 'snap_and_classify') {
      state = 'CAPTURING';
      await sendHeartbeat();
      await supabase
        .from('robot_commands')
        .update({ stage: 'capturing', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      await sleep(1200);

      state = 'ANALYSING';
      await sendHeartbeat();
      await supabase
        .from('robot_commands')
        .update({ stage: 'analysing', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      await sleep(1800);

      const captureId = await createFakeRecord({ commandId: cmd.id });
      await supabase
        .from('robot_commands')
        .update({
          status: 'done',
          stage: 'syncing',
          result: captureId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', cmd.id);
      state = 'IDLE';
      await sendHeartbeat();
      await logEvent('info', `Snap complete: ${captureId}`);
      return;
    }

    if (cmd.command === 'deploy_autodrive') {
      manualActive = false;
      autodriveActive = true;
      autodriveRunId = `run-${Date.now().toString(16).slice(-6)}`;
      autodriveSeq = 0;
      autodriveDist = 0;
      await logEvent('info', `Autodrive started (${autodriveRunId})`);
      await supabase
        .from('robot_commands')
        .update({ status: 'done', result: autodriveRunId, updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      return;
    }

    if (cmd.command === 'test_drive_start') {
      autodriveActive = false;
      manualActive = true;
      lastSeenSeq = -1;
      leaseExpiresAtMs = 0;
      currentlyMovingManual = false;
      state = 'MANUAL';
      await sendHeartbeat();
      await logEvent('info', 'Entered MANUAL test drive');
      await supabase
        .from('robot_commands')
        .update({ status: 'done', result: 'MANUAL', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
      return;
    }

    if (cmd.command === 'test_drive_stop') {
      manualActive = false;
      currentlyMovingManual = false;
      state = 'IDLE';
      await sendHeartbeat();
      await logEvent('info', 'Exited MANUAL test drive');
      await supabase
        .from('robot_commands')
        .update({ status: 'done', result: 'IDLE', updated_at: new Date().toISOString() })
        .eq('id', cmd.id);
    }
  }

  console.log(`Fake Kdroid started for robot=${ROBOT_ID}. Press Ctrl+C to stop.`);
  await sendHeartbeat();

  let lastHeartbeat = Date.now();
  let lastCmdPoll = 0;
  let lastAutodriveStep = 0;
  let autodrivePhase = 0;

  while (true) {
    const now = Date.now();

    if (now - lastHeartbeat >= 5000) {
      lastHeartbeat = now;
      await sendHeartbeat();
    }

    if (now - lastCmdPoll >= 1000) {
      lastCmdPoll = now;
      const { data: pending } = await supabase
        .from('robot_commands')
        .select('id, command')
        .eq('robot_id', ROBOT_ID)
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(5);

      if (pending && pending.length > 0) {
        for (const cmd of pending) {
          await handleCommand(cmd);
        }
      }
    }

    if (manualActive) {
      const [{ data: driveRow }, { data: settings }] = await Promise.all([
        supabase.from('robot_drive').select('*').eq('robot_id', ROBOT_ID).maybeSingle(),
        supabase.from('demo_settings').select('test_drive_max_mps, test_drive_max_rad_s').eq('id', 1).maybeSingle(),
      ]);

      if (driveRow) {
        const seqNum = Number(driveRow.seq ?? 0);
        const leaseMs = Number(driveRow.lease_ms ?? 600);
        if (seqNum > lastSeenSeq) {
          lastSeenSeq = seqNum;
          leaseExpiresAtMs = now + leaseMs;
          if (driveRow.x === 0 && driveRow.z === 0) {
            if (currentlyMovingManual) {
              console.log('[manual] Zero intent received — halting motors immediately');
            }
            currentlyMovingManual = false;
          } else {
            const capMps = Math.min(Number(settings?.test_drive_max_mps ?? 0.2), HARD_MAX_MPS);
            const capRadS = Math.min(Number(settings?.test_drive_max_rad_s ?? 0.8), HARD_MAX_RAD_S);
            const vx = (driveRow.x * capMps).toFixed(3);
            const wz = (driveRow.z * capRadS).toFixed(3);
            currentlyMovingManual = true;
            console.log(`[manual seq=${seqNum}] v_x=${vx} m/s  w_z=${wz} rad/s (lease ${leaseMs}ms)`);
          }
        } else if (currentlyMovingManual && now > leaseExpiresAtMs) {
          currentlyMovingManual = false;
          console.log(`[manual] Lease expired (${leaseMs}ms) — halting motors`);
        }
      }
      await sleep(150);
      continue;
    }

    if (autodriveActive && now - lastAutodriveStep >= 2200) {
      lastAutodriveStep = now;
      autodrivePhase = (autodrivePhase + 1) % 4;

      if (autodrivePhase === 0) {
        state = 'DRIVING';
        autodriveDist += 0.8;
        await sendHeartbeat();
      } else if (autodrivePhase === 1) {
        state = 'CHECKING';
        await sendHeartbeat();
      } else if (autodrivePhase === 2) {
        if (Math.random() < 0.35) {
          state = 'TURNING';
          await sendHeartbeat();
          await logEvent('info', 'No tomato in frame — turning to next spot');
        } else {
          state = 'CAPTURING';
          await sendHeartbeat();
        }
      } else if (autodrivePhase === 3 && state === 'CAPTURING') {
        state = 'ANALYSING';
        await sendHeartbeat();
        autodriveSeq += 1;
        const captureId = await createFakeRecord({
          scoutRunId: autodriveRunId,
          seq: autodriveSeq,
          distanceM: Number(autodriveDist.toFixed(1)),
        });
        await logEvent('info', `Autodrive captured ${captureId} (#${autodriveSeq})`);
      }
    }

    await sleep(250);
  }
}

main().catch((err) => {
  console.error('Fake robot crashed:', err);
  process.exit(1);
});
