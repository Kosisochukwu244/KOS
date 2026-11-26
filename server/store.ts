import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import { getEnvConfig, isAdminEmail } from './config';
import type {
  AiInsight,
  AiInsightContent,
  DemoSettings,
  Farm,
  PlantRecommendation,
  Profile,
  ProfileStatus,
  Robot,
  RobotCommand,
  RobotCommandType,
  RobotDrive,
  RobotEvent,
  RobotEventLevel,
  RobotState,
  ScoutRecord,
  SessionUser,
} from '../src/lib/types';
import { extractFirstName, maskIssuedBy } from '../src/lib/turnsLogic';
import { computeEffectiveSpeeds } from '../src/lib/robotStatus';

export const SESSION_COOKIE_NAME = 'kdroid_session';
export const SB_ACCESS_COOKIE = 'kdroid_sb_access';
export const SB_REFRESH_COOKIE = 'kdroid_sb_refresh';

function cookieFlags(req: Request): string {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    String(req.headers.origin || '').startsWith('https://') ||
    String(req.headers.referer || '').startsWith('https://');
  if (isHttps) {
    return 'Path=/; HttpOnly; SameSite=None; Secure; Partitioned';
  }
  return 'Path=/; HttpOnly; SameSite=Lax';
}

export function setCookieHeader(
  req: Request,
  res: Response,
  name: string,
  value: string,
  maxAgeSec: number = 60 * 60 * 24 * 7,
) {
  const existing = res.getHeader('Set-Cookie');
  const cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAgeSec}; ${cookieFlags(req)}`;
  if (!existing) {
    res.setHeader('Set-Cookie', [cookie]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookie]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookie]);
  }
}

export function clearAuthCookies(req: Request, res: Response) {
  const names = [SESSION_COOKIE_NAME, SB_ACCESS_COOKIE, SB_REFRESH_COOKIE];
  const cleared = names.map((n) => `${n}=; Max-Age=0; ${cookieFlags(req)}`);
  res.setHeader('Set-Cookie', cleared);
}

// ---------- Local Demo Mode In-Memory Store ----------
interface LocalUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
}

class LocalDemoStore {
  users = new Map<string, LocalUserRecord>();
  usersByEmail = new Map<string, LocalUserRecord>();
  profiles = new Map<string, Profile>();
  farms: Farm[] = [];
  robots = new Map<string, Robot>();
  scoutRecords: ScoutRecord[] = [];
  commands: RobotCommand[] = [];
  events: RobotEvent[] = [];
  drives = new Map<string, RobotDrive>();
  insights = new Map<string, AiInsight>();
  settings: DemoSettings = {
    id: 1,
    turn_minutes: 3,
    auto_admit_next: false,
    allow_deploy: false,
    allow_test_drive: false,
    test_drive_max_mps: 0.2,
    test_drive_max_rad_s: 0.8,
    open_for_requests: true,
  };

  // Built-in virtual robot state (active only in local demo mode)
  simulatorEnabled = process.env.ROBOT_SIMULATOR !== 'false';
  private autodriveTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private autodriveRunId = '';
  private autodriveSeq = 0;
  private autodriveDist = 0;
  private autodriveStep = 0;
  private lastDriveSeqSeen = -1;
  private driveLeaseUntil = 0;
  private driveMoving = false;
  private leaseCheckTimer: NodeJS.Timeout | null = null;

  constructor() {
    const now = Date.now();
    this.farms = [
      {
        id: 'farm-1',
        name: 'Demo Tomato Block A',
        crop_type: 'tomato',
        rows_count: 6,
        plants_per_row: 10,
        created_at: new Date(now - 86_400_000 * 14).toISOString(),
      },
    ];

    this.robots.set('kdroid-1', {
      id: 'kdroid-1',
      name: 'Kdroid UGV Beast #1',
      farm_id: 'farm-1',
      last_seen_at: new Date(now - 2_000).toISOString(),
      state: 'IDLE',
      battery_pct: 91,
      last_error: null,
      created_at: new Date(now - 86_400_000 * 14).toISOString(),
    });

    this.drives.set('kdroid-1', {
      robot_id: 'kdroid-1',
      x: 0,
      z: 0,
      seq: 0,
      lease_ms: 600,
      user_id: null,
      updated_at: new Date(now).toISOString(),
    });

    // Pre-seed realistic tomato scouting records (image_url: null -> clean SVG leaf fallback, zero stock photos)
    this.scoutRecords = [
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-101',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'healthy',
        disease_guess: null,
        ripeness: 'red_ripe',
        confidence: 0.96,
        note: 'Clean canopy, uniform fruit colour, zero foliar lesions.',
        image_url: null,
        row_number: 1,
        plant_index: 1,
        scout_run_id: 'run-a104',
        seq: 1,
        distance_m: 0.8,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 72 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-102',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'diseased',
        disease_guess: 'Early Blight',
        ripeness: 'turning',
        confidence: 0.89,
        note: 'Concentric dark target spots visible on two lower leaflets.',
        image_url: null,
        row_number: 1,
        plant_index: 4,
        scout_run_id: 'run-a104',
        seq: 2,
        distance_m: 2.6,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 68 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-103',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'caution',
        disease_guess: 'Mild Leaf Curl',
        ripeness: 'green',
        confidence: 0.76,
        note: 'Slight upward cupping along upper shoot margins.',
        image_url: null,
        row_number: 2,
        plant_index: 2,
        scout_run_id: 'run-a104',
        seq: 3,
        distance_m: 4.5,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 64 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-104',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'healthy',
        disease_guess: null,
        ripeness: 'turning',
        confidence: 0.94,
        note: 'Dense stem structure with balanced truss spacing.',
        image_url: null,
        row_number: 2,
        plant_index: 6,
        scout_run_id: 'run-a104',
        seq: 4,
        distance_m: 6.2,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 59 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-105',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'diseased',
        disease_guess: 'Bacterial Spot',
        ripeness: 'green',
        confidence: 0.84,
        note: 'Water-soaked dark specks clustered near leaf tip.',
        image_url: null,
        row_number: 3,
        plant_index: 3,
        scout_run_id: 'run-b208',
        seq: 1,
        distance_m: 1.4,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 28 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-106',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'healthy',
        disease_guess: null,
        ripeness: 'mature_green',
        confidence: 0.95,
        note: 'Vigorous new growth and intact lower foliage.',
        image_url: null,
        row_number: null,
        plant_index: null,
        scout_run_id: 'run-b208',
        seq: 2,
        distance_m: 3.1,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 24 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-107',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'caution',
        disease_guess: 'Magnesium Deficiency',
        ripeness: 'turning',
        confidence: 0.79,
        note: 'Early interveinal yellowing on older lower leaves.',
        image_url: null,
        row_number: null,
        plant_index: null,
        scout_run_id: 'run-b208',
        seq: 3,
        distance_m: 5.0,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 19 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        capture_id: 'kd-2026-108',
        farm_id: 'farm-1',
        robot_id: 'kdroid-1',
        crop_type: 'tomato',
        status: 'healthy',
        disease_guess: null,
        ripeness: 'red_ripe',
        confidence: 0.97,
        note: 'Fruit cluster firm and evenly pigmented.',
        image_url: null,
        row_number: null,
        plant_index: null,
        scout_run_id: 'run-b208',
        seq: 4,
        distance_m: 6.7,
        command_id: null,
        ai_recommendation: null,
        captured_at: new Date(now - 15 * 60_000).toISOString(),
      },
    ];

    this.events = [
      {
        id: crypto.randomUUID(),
        robot_id: 'kdroid-1',
        level: 'info',
        message: 'Scout run run-b208 completed (4 captures synced).',
        created_at: new Date(now - 14 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        robot_id: 'kdroid-1',
        level: 'warn',
        message: 'Flagged Bacterial Spot in Row 3 · Plant 3 (84% confidence).',
        created_at: new Date(now - 27 * 60_000).toISOString(),
      },
    ];

    // Seed an admin account & 1 audience user for effortless local testing
    this.seedLocalAccount('admin@kdroid.ag', 'kdroid-admin', 'Presenter Admin', 'new');
    this.seedLocalAccount('maya@demo.ag', 'kdroid-demo', 'Maya Lin', 'waiting', new Date(now - 90_000).toISOString());

    this.startSimulatorLoop();
  }

  private hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  verifyPassword(password: string, stored: string): boolean {
    const [salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  private seedLocalAccount(
    email: string,
    password: string,
    displayName: string,
    status: ProfileStatus,
    queuedAt: string | null = null,
  ) {
    const id = crypto.randomUUID();
    const normEmail = email.toLowerCase();
    const rec: LocalUserRecord = {
      id,
      email: normEmail,
      passwordHash: this.hashPassword(password),
      displayName,
    };
    this.users.set(id, rec);
    this.usersByEmail.set(normEmail, rec);
    this.profiles.set(id, {
      user_id: id,
      email: normEmail,
      display_name: displayName,
      status,
      queued_at: queuedAt,
      turn_started_at: null,
      turn_ends_at: null,
      turn_ended_at: null,
      created_at: new Date().toISOString(),
    });
  }

  createLocalUser(email: string, password: string, displayName: string): LocalUserRecord {
    const normEmail = email.trim().toLowerCase();
    if (this.usersByEmail.has(normEmail)) {
      throw new Error('An account with this email already exists.');
    }
    const id = crypto.randomUUID();
    const rec: LocalUserRecord = {
      id,
      email: normEmail,
      passwordHash: this.hashPassword(password),
      displayName: displayName.trim() || normEmail.split('@')[0],
    };
    this.users.set(id, rec);
    this.usersByEmail.set(normEmail, rec);
    this.profiles.set(id, {
      user_id: id,
      email: normEmail,
      display_name: rec.displayName,
      status: 'new',
      queued_at: null,
      turn_started_at: null,
      turn_ends_at: null,
      turn_ended_at: null,
      created_at: new Date().toISOString(),
    });
    return rec;
  }

  startSimulatorLoop() {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      if (!this.simulatorEnabled) return;
      const robot = this.robots.get('kdroid-1');
      if (robot) {
        robot.last_seen_at = new Date().toISOString();
      }
    }, 4500);
    this.heartbeatTimer.unref?.();

    this.leaseCheckTimer = setInterval(() => {
      if (!this.simulatorEnabled) return;
      const robot = this.robots.get('kdroid-1');
      if (!robot || robot.state !== 'MANUAL') {
        this.driveMoving = false;
        return;
      }
      const drive = this.drives.get('kdroid-1');
      if (!drive) return;
      const now = Date.now();
      if (drive.seq > this.lastDriveSeqSeen) {
        this.lastDriveSeqSeen = drive.seq;
        this.driveLeaseUntil = now + drive.lease_ms;
        if (drive.x === 0 && drive.z === 0) {
          this.driveMoving = false;
        } else {
          this.driveMoving = true;
        }
      } else if (this.driveMoving && now > this.driveLeaseUntil) {
        this.driveMoving = false;
        this.addEvent('kdroid-1', 'info', 'Manual drive lease expired (600 ms) — robot halted.');
      }
    }, 150);
    this.leaseCheckTimer.unref?.();
  }

  addEvent(robotId: string, level: RobotEventLevel, message: string) {
    this.events.unshift({
      id: crypto.randomUUID(),
      robot_id: robotId,
      level,
      message,
      created_at: new Date().toISOString(),
    });
    if (this.events.length > 100) {
      this.events.length = 100;
    }
  }

  simulateCommandExecution(cmd: RobotCommand) {
    if (!this.simulatorEnabled) return;
    const robot = this.robots.get(cmd.robot_id);
    if (!robot) return;

    const updateCmd = (patch: Partial<RobotCommand>) => {
      Object.assign(cmd, patch, { updated_at: new Date().toISOString() });
    };

    const insertSimCapture = (opts: {
      commandId?: string;
      scoutRunId?: string;
      seq?: number;
      distanceM?: number;
    }) => {
      const samples = [
        {
          status: 'healthy' as const,
          disease_guess: null,
          ripeness: 'turning',
          confidence: 0.94,
          note: 'Healthy tomato cluster and intact foliage.',
        },
        {
          status: 'diseased' as const,
          disease_guess: 'Early Blight',
          ripeness: 'green',
          confidence: 0.88,
          note: 'Target-ring necrotic spots detected on lower leaf.',
        },
        {
          status: 'caution' as const,
          disease_guess: 'Leaf Curl',
          ripeness: 'mature_green',
          confidence: 0.77,
          note: 'Mild leaf margin curl; verify irrigation spacing.',
        },
        {
          status: 'not_target' as const,
          disease_guess: null,
          ripeness: null,
          confidence: 0.92,
          note: 'No tomato crop detected in camera view.',
        },
      ];
      const pick = samples[Math.floor(Math.random() * samples.length)];
      const captureId = `sim-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 5)}`;
      const rec: ScoutRecord = {
        id: crypto.randomUUID(),
        capture_id: captureId,
        farm_id: 'farm-1',
        robot_id: cmd.robot_id,
        crop_type: 'tomato',
        status: pick.status,
        disease_guess: pick.disease_guess,
        ripeness: pick.ripeness,
        confidence: pick.confidence,
        note: pick.note,
        image_url: null,
        row_number: null,
        plant_index: null,
        scout_run_id: opts.scoutRunId ?? null,
        seq: opts.seq ?? null,
        distance_m: opts.distanceM ?? null,
        command_id: opts.commandId ?? null,
        ai_recommendation: null,
        captured_at: new Date().toISOString(),
      };
      this.scoutRecords.unshift(rec);
      return rec;
    };

    const stopAutodrive = () => {
      if (this.autodriveTimer) {
        clearInterval(this.autodriveTimer);
        this.autodriveTimer = null;
      }
    };

    setTimeout(() => {
      updateCmd({ status: 'acked' });

      if (cmd.command === 'estop') {
        stopAutodrive();
        robot.state = 'ESTOPPED';
        robot.last_error = 'Emergency stop latched';
        robot.last_seen_at = new Date().toISOString();
        this.addEvent(cmd.robot_id, 'warn', `Emergency stop triggered by ${cmd.issued_by}`);
        updateCmd({ status: 'done', result: 'ESTOPPED' });
        return;
      }

      if (cmd.command === 'clear_estop') {
        robot.state = 'IDLE';
        robot.last_error = null;
        robot.last_seen_at = new Date().toISOString();
        this.addEvent(cmd.robot_id, 'info', 'Emergency stop cleared by admin');
        updateCmd({ status: 'done', result: 'IDLE' });
        return;
      }

      if (cmd.command === 'stop') {
        stopAutodrive();
        if (robot.state !== 'ESTOPPED') {
          robot.state = 'STOPPED';
          robot.last_seen_at = new Date().toISOString();
          setTimeout(() => {
            if (robot.state === 'STOPPED') robot.state = 'IDLE';
          }, 500);
        }
        this.addEvent(cmd.robot_id, 'info', `Stop executed (${cmd.issued_by})`);
        updateCmd({ status: 'done', result: 'STOPPED' });
        return;
      }

      if (robot.state === 'ESTOPPED') {
        updateCmd({ status: 'failed', result: 'Robot is ESTOPPED' });
        return;
      }

      if (cmd.command === 'snap_and_classify') {
        robot.state = 'CAPTURING';
        robot.last_seen_at = new Date().toISOString();
        updateCmd({ stage: 'capturing' });

        setTimeout(() => {
          if (robot.state === 'ESTOPPED') return;
          robot.state = 'ANALYSING';
          robot.last_seen_at = new Date().toISOString();
          updateCmd({ stage: 'analysing' });

          setTimeout(() => {
            if (robot.state === 'ESTOPPED') return;
            const rec = insertSimCapture({ commandId: cmd.id });
            robot.state = 'IDLE';
            robot.last_seen_at = new Date().toISOString();
            updateCmd({ status: 'done', stage: 'syncing', result: rec.capture_id });
            this.addEvent(
              cmd.robot_id,
              rec.status === 'diseased' ? 'warn' : 'info',
              `Crop check ${rec.capture_id}: ${rec.status}${rec.disease_guess ? ` (${rec.disease_guess})` : ''}`,
            );
          }, 1100);
        }, 900);
        return;
      }

      if (cmd.command === 'deploy_autodrive') {
        stopAutodrive();
        this.autodriveRunId = `run-${Date.now().toString(16).slice(-5)}`;
        this.autodriveSeq = 0;
        this.autodriveDist = 0;
        this.autodriveStep = 0;
        robot.state = 'DRIVING';
        robot.last_seen_at = new Date().toISOString();
        updateCmd({ status: 'done', result: this.autodriveRunId });
        this.addEvent(cmd.robot_id, 'info', `Autodrive deployed (${this.autodriveRunId})`);

        this.autodriveTimer = setInterval(() => {
          if (!this.simulatorEnabled || robot.state === 'ESTOPPED') {
            stopAutodrive();
            return;
          }
          this.autodriveStep = (this.autodriveStep + 1) % 4;
          robot.last_seen_at = new Date().toISOString();
          if (this.autodriveStep === 0) {
            robot.state = 'DRIVING';
            this.autodriveDist = Number((this.autodriveDist + 0.9).toFixed(1));
          } else if (this.autodriveStep === 1) {
            robot.state = 'CHECKING';
          } else if (this.autodriveStep === 2) {
            if (Math.random() < 0.3) {
              robot.state = 'TURNING';
              this.addEvent(cmd.robot_id, 'info', 'No tomato crop in view — turning to next row');
            } else {
              robot.state = 'CAPTURING';
            }
          } else if (this.autodriveStep === 3 && robot.state === 'CAPTURING') {
            robot.state = 'ANALYSING';
            this.autodriveSeq += 1;
            const rec = insertSimCapture({
              scoutRunId: this.autodriveRunId,
              seq: this.autodriveSeq,
              distanceM: this.autodriveDist,
            });
            this.addEvent(
              cmd.robot_id,
              rec.status === 'diseased' ? 'warn' : 'info',
              `Autodrive #${this.autodriveSeq} (${this.autodriveDist}m): ${rec.status}`,
            );
          }
        }, 1800);
        this.autodriveTimer.unref?.();
        return;
      }

      if (cmd.command === 'test_drive_start') {
        stopAutodrive();
        robot.state = 'MANUAL';
        robot.last_seen_at = new Date().toISOString();
        this.lastDriveSeqSeen = this.drives.get(cmd.robot_id)?.seq ?? 0;
        this.addEvent(cmd.robot_id, 'info', `Entered MANUAL test drive (${cmd.issued_by})`);
        updateCmd({ status: 'done', result: 'MANUAL' });
        return;
      }

      if (cmd.command === 'test_drive_stop') {
        robot.state = 'IDLE';
        robot.last_seen_at = new Date().toISOString();
        this.addEvent(cmd.robot_id, 'info', 'Exited MANUAL test drive');
        updateCmd({ status: 'done', result: 'IDLE' });
      }
    }, 150);
  }
}

export const localDemoStore = new LocalDemoStore();

// ---------- Signed Local Session Token ----------
function signLocalToken(userId: string): string {
  const secret = getEnvConfig().sessionSecret;
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyLocalToken(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const secret = getEnvConfig().sessionSecret;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: string };
    return parsed.uid ?? null;
  } catch {
    return null;
  }
}

// ---------- Supabase Clients ----------
let cachedAdminClient: SupabaseClient | null = null;
let cachedAnonClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  const cfg = getEnvConfig();
  if (!cfg.hasSupabase) return null;
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(cfg.supabaseUrl, cfg.supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdminClient;
}

export function getSupabaseAnon(): SupabaseClient | null {
  const cfg = getEnvConfig();
  if (!cfg.hasSupabase) return null;
  if (!cachedAnonClient) {
    cachedAnonClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAnonClient;
}

// ---------- Session Resolution & Profile Sync ----------
export async function resolveSessionUser(
  req: Request,
  res: Response,
): Promise<SessionUser | null> {
  const cfg = getEnvConfig();
  const cookies = (req.cookies || {}) as Record<string, string | undefined>;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  if (!cfg.hasSupabase) {
    const token = bearerToken || cookies[SESSION_COOKIE_NAME];
    const uid = verifyLocalToken(token);
    if (!uid) return null;
    const u = localDemoStore.users.get(uid);
    if (!u) {
      clearAuthCookies(req, res);
      return null;
    }
    return {
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      isAdmin: isAdminEmail(u.email),
    };
  }

  const sbAdmin = getSupabaseAdmin()!;
  const sbAnon = getSupabaseAnon()!;
  const accessToken = bearerToken || cookies[SB_ACCESS_COOKIE];
  const refreshToken = cookies[SB_REFRESH_COOKIE];

  if (!accessToken && !refreshToken) return null;

  if (accessToken) {
    const { data, error } = await sbAdmin.auth.getUser(accessToken);
    if (!error && data.user) {
      const email = data.user.email || '';
      const displayName =
        (data.user.user_metadata?.full_name as string | undefined) ||
        email.split('@')[0] ||
        'Guest';
      return {
        id: data.user.id,
        email,
        displayName,
        isAdmin: isAdminEmail(email),
      };
    }

    const msg = (error?.message || '').toLowerCase();
    const code = ((error as { code?: string } | null)?.code || '').toLowerCase();
    if (msg.includes('refresh_token_not_found') || code.includes('refresh_token_not_found')) {
      await sbAnon.auth.signOut().catch(() => undefined);
      clearAuthCookies(req, res);
      return null;
    }
  }

  if (refreshToken) {
    const { data, error } = await sbAnon.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session || !data.user) {
      const msg = (error?.message || '').toLowerCase();
      const code = ((error as { code?: string } | null)?.code || '').toLowerCase();
      if (
        msg.includes('refresh_token_not_found') ||
        code.includes('refresh_token_not_found') ||
        msg.includes('invalid refresh token')
      ) {
        await sbAnon.auth.signOut().catch(() => undefined);
      }
      clearAuthCookies(req, res);
      return null;
    }
    setCookieHeader(req, res, SB_ACCESS_COOKIE, data.session.access_token);
    setCookieHeader(req, res, SB_REFRESH_COOKIE, data.session.refresh_token);
    const email = data.user.email || '';
    const displayName =
      (data.user.user_metadata?.full_name as string | undefined) ||
      email.split('@')[0] ||
      'Guest';
    return {
      id: data.user.id,
      email,
      displayName,
      isAdmin: isAdminEmail(email),
    };
  }

  clearAuthCookies(req, res);
  return null;
}

export async function signUpUser(
  req: Request,
  res: Response,
  params: { name: string; email: string; password: string },
): Promise<
  | { ok: true; user: SessionUser; accessToken: string }
  | { ok: false; error: string; missingSession?: boolean }
> {
  const cfg = getEnvConfig();
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim() || cleanEmail.split('@')[0];

  if (!cfg.hasSupabase) {
    try {
      const user = localDemoStore.createLocalUser(cleanEmail, params.password, cleanName);
      const token = signLocalToken(user.id);
      setCookieHeader(req, res, SESSION_COOKIE_NAME, token);
      return {
        ok: true,
        accessToken: token,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          isAdmin: isAdminEmail(user.email),
        },
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Sign-up failed.' };
    }
  }

  const sbAnon = getSupabaseAnon()!;
  const { data, error } = await sbAnon.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: { data: { full_name: cleanName } },
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  if (!data.session || !data.user) {
    return {
      ok: false,
      missingSession: true,
      error:
        'Account created, but no active session was returned. Turn OFF "Confirm email" in Supabase Authentication → Providers → Email so audience members enter immediately.',
    };
  }

  setCookieHeader(req, res, SB_ACCESS_COOKIE, data.session.access_token);
  setCookieHeader(req, res, SB_REFRESH_COOKIE, data.session.refresh_token);

  const sessionUser: SessionUser = {
    id: data.user.id,
    email: cleanEmail,
    displayName: cleanName,
    isAdmin: isAdminEmail(cleanEmail),
  };
  await ensureProfile(sessionUser);
  return { ok: true, user: sessionUser, accessToken: data.session.access_token };
}

export async function loginUser(
  req: Request,
  res: Response,
  params: { email: string; password: string },
): Promise<{ ok: true; user: SessionUser; accessToken: string } | { ok: false; error: string }> {
  const cfg = getEnvConfig();
  const cleanEmail = params.email.trim().toLowerCase();

  if (!cfg.hasSupabase) {
    const rec = localDemoStore.usersByEmail.get(cleanEmail);
    if (!rec || !localDemoStore.verifyPassword(params.password, rec.passwordHash)) {
      return { ok: false, error: 'Invalid email or password.' };
    }
    const token = signLocalToken(rec.id);
    setCookieHeader(req, res, SESSION_COOKIE_NAME, token);
    return {
      ok: true,
      accessToken: token,
      user: {
        id: rec.id,
        email: rec.email,
        displayName: rec.displayName,
        isAdmin: isAdminEmail(rec.email),
      },
    };
  }

  const sbAnon = getSupabaseAnon()!;
  const { data, error } = await sbAnon.auth.signInWithPassword({
    email: cleanEmail,
    password: params.password,
  });
  if (error || !data.session || !data.user) {
    return { ok: false, error: error?.message || 'Invalid login credentials.' };
  }

  setCookieHeader(req, res, SB_ACCESS_COOKIE, data.session.access_token);
  setCookieHeader(req, res, SB_REFRESH_COOKIE, data.session.refresh_token);
  const displayName =
    (data.user.user_metadata?.full_name as string | undefined) ||
    cleanEmail.split('@')[0] ||
    'Guest';

  const sessionUser: SessionUser = {
    id: data.user.id,
    email: cleanEmail,
    displayName,
    isAdmin: isAdminEmail(cleanEmail),
  };
  await ensureProfile(sessionUser);
  return { ok: true, user: sessionUser, accessToken: data.session.access_token };
}

// ---------- Data Access Operations ----------
export async function ensureProfile(user: SessionUser): Promise<Profile> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    let existing = localDemoStore.profiles.get(user.id);
    if (!existing) {
      existing = {
        user_id: user.id,
        email: user.email,
        display_name: user.displayName,
        status: 'new',
        queued_at: null,
        turn_started_at: null,
        turn_ends_at: null,
        turn_ended_at: null,
        created_at: new Date().toISOString(),
      };
      localDemoStore.profiles.set(user.id, existing);
    }
    return existing;
  }

  const { data: existing } = await sb
    .from('profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (existing) {
    if (!existing.email || !existing.display_name) {
      const { data: updated } = await sb
        .from('profiles')
        .update({
          email: existing.email || user.email,
          display_name: existing.display_name || user.displayName,
        })
        .eq('user_id', user.id)
        .select('*')
        .single();
      if (updated) return updated as Profile;
    }
    return existing as Profile;
  }

  const { data: inserted, error } = await sb
    .from('profiles')
    .upsert(
      {
        user_id: user.id,
        email: user.email,
        display_name: user.displayName,
        status: 'new',
      },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single();
  if (error) throw error;
  return inserted as Profile;
}

export async function getAllProfiles(): Promise<Profile[]> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return [...localDemoStore.profiles.values()].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    );
  }
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function getProfileById(userId: string): Promise<Profile | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return localDemoStore.profiles.get(userId) ?? null;
  const { data } = await sb.from('profiles').select('*').eq('user_id', userId).maybeSingle();
  return (data as Profile) ?? null;
}

export async function updateProfileStatus(
  userId: string,
  patch: Partial<Profile>,
): Promise<Profile> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const p = localDemoStore.profiles.get(userId);
    if (!p) throw new Error('Profile not found');
    Object.assign(p, patch);
    return p;
  }
  const { data, error } = await sb
    .from('profiles')
    .update(patch)
    .eq('user_id', userId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Profile;
}

export async function deleteUserPermanently(userId: string): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const rec = localDemoStore.users.get(userId);
    if (rec) localDemoStore.usersByEmail.delete(rec.email);
    localDemoStore.users.delete(userId);
    localDemoStore.profiles.delete(userId);
    return;
  }
  const { error } = await sb.auth.admin.deleteUser(userId);
  if (error) throw error;
}

export async function getDemoSettings(): Promise<DemoSettings> {
  const sb = getSupabaseAdmin();
  if (!sb) return { ...localDemoStore.settings };
  const { data, error } = await sb
    .from('demo_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const { data: created, error: insErr } = await sb
      .from('demo_settings')
      .upsert({ id: 1 }, { onConflict: 'id' })
      .select('*')
      .single();
    if (insErr) throw insErr;
    return created as DemoSettings;
  }
  return data as DemoSettings;
}

export async function updateDemoSettings(patch: Partial<DemoSettings>): Promise<DemoSettings> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    Object.assign(localDemoStore.settings, patch);
    return { ...localDemoStore.settings };
  }
  const { data, error } = await sb
    .from('demo_settings')
    .update(patch)
    .eq('id', 1)
    .select('*')
    .single();
  if (error) throw error;
  return data as DemoSettings;
}

function normalizeConfidence(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1 ? Number((raw / 100).toFixed(2)) : raw;
  }
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'high') return 0.9;
    if (s === 'medium') return 0.72;
    if (s === 'low') return 0.45;
    const n = Number(s);
    if (Number.isFinite(n)) return n > 1 ? Number((n / 100).toFixed(2)) : n;
  }
  return null;
}

function normalizeFarm(row: Record<string, unknown> | null | undefined): Farm | null {
  if (!row) return null;
  return {
    id: String(row.id ?? row.farm_id ?? 'farm-1'),
    name: String(row.name ?? 'Farm'),
    crop_type: String(row.crop_type ?? 'tomato'),
    rows_count: Number(row.rows_count ?? 6),
    plants_per_row: Number(row.plants_per_row ?? 10),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function normalizeRobot(row: Record<string, unknown> | null | undefined): Robot | null {
  if (!row) return null;
  return {
    id: String(row.id ?? row.robot_id ?? 'kdroid-1'),
    name: String(row.name ?? 'Kdroid'),
    farm_id: row.farm_id ? String(row.farm_id) : null,
    last_seen_at: row.last_seen_at ? String(row.last_seen_at) : null,
    state: (row.state ? String(row.state) : 'IDLE') as RobotState,
    battery_pct: row.battery_pct != null ? Number(row.battery_pct) : null,
    last_error: row.last_error ? String(row.last_error) : null,
    created_at: String(row.created_at ?? row.last_seen_at ?? new Date().toISOString()),
  };
}

function normalizeScoutRecord(row: Record<string, unknown>): ScoutRecord {
  const validStatuses = new Set(['healthy', 'diseased', 'caution', 'not_target']);
  const rawStatus = String(row.status ?? 'healthy');
  const status = (validStatuses.has(rawStatus) ? rawStatus : 'caution') as ScoutRecord['status'];
  return {
    id: String(row.id),
    capture_id: String(row.capture_id ?? row.id),
    farm_id: row.farm_id ? String(row.farm_id) : null,
    robot_id: row.robot_id ? String(row.robot_id) : null,
    crop_type: String(row.crop_type ?? row.crop ?? 'tomato'),
    status,
    disease_guess: row.disease_guess ? String(row.disease_guess) : null,
    ripeness: row.ripeness ? String(row.ripeness) : null,
    confidence: normalizeConfidence(row.confidence),
    note: row.note != null ? String(row.note) : row.notes != null ? String(row.notes) : null,
    image_url: row.image_url ? String(row.image_url) : null,
    row_number: row.row_number != null ? Number(row.row_number) : null,
    plant_index: row.plant_index != null ? Number(row.plant_index) : null,
    scout_run_id: row.scout_run_id ? String(row.scout_run_id) : null,
    seq: row.seq != null ? Number(row.seq) : null,
    distance_m: row.distance_m != null ? Number(row.distance_m) : null,
    command_id: row.command_id ? String(row.command_id) : null,
    ai_recommendation: (row.ai_recommendation as PlantRecommendation | null) ?? null,
    captured_at: String(row.captured_at ?? new Date().toISOString()),
  };
}

export async function getFarmAndRobot(): Promise<{ farm: Farm | null; robot: Robot | null }> {
  const cfg = getEnvConfig();
  const sb = getSupabaseAdmin();
  if (!sb) {
    return {
      farm: localDemoStore.farms[0] ?? null,
      robot: localDemoStore.robots.get(cfg.robotId) ?? [...localDemoStore.robots.values()][0] ?? null,
    };
  }
  const [{ data: farms }, { data: robots }] = await Promise.all([
    sb.from('farms').select('*').limit(1),
    sb.from('robots').select('*').order('last_seen_at', { ascending: false, nullsFirst: false }).limit(1),
  ]);
  return {
    farm: normalizeFarm((farms?.[0] as Record<string, unknown> | undefined) ?? null),
    robot: normalizeRobot((robots?.[0] as Record<string, unknown> | undefined) ?? null),
  };
}

export async function getScoutRecords(limit: number = 250): Promise<ScoutRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return [...localDemoStore.scoutRecords]
      .sort((a, b) => Date.parse(b.captured_at) - Date.parse(a.captured_at))
      .slice(0, limit);
  }
  const { data, error } = await sb
    .from('scout_records')
    .select('*')
    .order('captured_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Array<Record<string, unknown>>).map(normalizeScoutRecord);
}

export async function getScoutRecordById(id: string): Promise<ScoutRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return localDemoStore.scoutRecords.find((r) => r.id === id || r.capture_id === id) ?? null;
  }
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const query = sb.from('scout_records').select('*');
  const { data } = await (isUuid ? query.eq('id', id) : query.eq('capture_id', id)).maybeSingle();
  return data ? normalizeScoutRecord(data as Record<string, unknown>) : null;
}

export async function getScoutRecordByCommandId(commandId: string): Promise<ScoutRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return localDemoStore.scoutRecords.find((r) => r.command_id === commandId) ?? null;
  }
  const { data } = await sb
    .from('scout_records')
    .select('*')
    .eq('command_id', commandId)
    .maybeSingle();
  return data ? normalizeScoutRecord(data as Record<string, unknown>) : null;
}

export async function savePlantRecommendation(
  recordId: string,
  rec: PlantRecommendation,
): Promise<ScoutRecord> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const found = localDemoStore.scoutRecords.find((r) => r.id === recordId);
    if (!found) throw new Error('Scout record not found');
    found.ai_recommendation = rec;
    return found;
  }
  const { data, error } = await sb
    .from('scout_records')
    .update({ ai_recommendation: rec })
    .eq('id', recordId)
    .select('*')
    .single();
  if (error) throw error;
  return normalizeScoutRecord(data as Record<string, unknown>);
}

export async function getRecentCommands(limit: number = 40): Promise<RobotCommand[]> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return localDemoStore.commands.slice(0, limit);
  }
  const { data, error } = await sb
    .from('robot_commands')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as RobotCommand[];
}

export async function getCommandById(id: string): Promise<RobotCommand | null> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return localDemoStore.commands.find((c) => c.id === id) ?? null;
  }
  const { data } = await sb.from('robot_commands').select('*').eq('id', id).maybeSingle();
  return (data as RobotCommand) ?? null;
}

export async function getUserCommands(userId: string, limit: number = 20): Promise<RobotCommand[]> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return localDemoStore.commands.filter((c) => c.user_id === userId).slice(0, limit);
  }
  const { data, error } = await sb
    .from('robot_commands')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as RobotCommand[];
}

export async function insertRobotCommand(params: {
  robotId: string;
  command: RobotCommandType;
  payload?: Record<string, unknown>;
  userId: string | null;
  issuedBy: string;
}): Promise<RobotCommand> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const nowIso = new Date().toISOString();
    const cmd: RobotCommand = {
      id: crypto.randomUUID(),
      robot_id: params.robotId,
      command: params.command,
      payload: params.payload ?? {},
      user_id: params.userId,
      issued_by: params.issuedBy,
      status: 'pending',
      stage: null,
      result: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    localDemoStore.commands.unshift(cmd);
    localDemoStore.simulateCommandExecution(cmd);
    return cmd;
  }

  const { data, error } = await sb
    .from('robot_commands')
    .insert({
      robot_id: params.robotId,
      command: params.command,
      payload: params.payload ?? {},
      user_id: params.userId,
      issued_by: params.issuedBy,
      status: 'pending',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as RobotCommand;
}

export async function upsertRobotDrive(params: {
  robotId: string;
  x: number;
  z: number;
  userId: string | null;
}): Promise<RobotDrive> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const existing = localDemoStore.drives.get(params.robotId) ?? {
      robot_id: params.robotId,
      x: 0,
      z: 0,
      seq: 0,
      lease_ms: 600,
      user_id: null,
      updated_at: new Date().toISOString(),
    };
    existing.x = params.x;
    existing.z = params.z;
    existing.seq += 1;
    existing.user_id = params.userId;
    existing.updated_at = new Date().toISOString();
    localDemoStore.drives.set(params.robotId, existing);

    if (params.x !== 0 || params.z !== 0) {
      const { vx, wz } = computeEffectiveSpeeds(params.x, params.z, localDemoStore.settings);
      // Quietly update telemetry only when state changes significantly; no noisy spam
      void vx;
      void wz;
    }
    return { ...existing };
  }

  const { data: current } = await sb
    .from('robot_drive')
    .select('seq, lease_ms')
    .eq('robot_id', params.robotId)
    .maybeSingle();

  const nextSeq = Number(current?.seq ?? 0) + 1;
  const leaseMs = Number(current?.lease_ms ?? 600);

  const { data, error } = await sb
    .from('robot_drive')
    .upsert(
      {
        robot_id: params.robotId,
        x: params.x,
        z: params.z,
        seq: nextSeq,
        lease_ms: leaseMs,
        user_id: params.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'robot_id' },
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as RobotDrive;
}

export async function getRobotDrive(robotId: string): Promise<RobotDrive | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return localDemoStore.drives.get(robotId) ?? null;
  const { data } = await sb.from('robot_drive').select('*').eq('robot_id', robotId).maybeSingle();
  return (data as RobotDrive) ?? null;
}

export async function getRecentEvents(limit: number = 30): Promise<RobotEvent[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return localDemoStore.events.slice(0, limit);
  const { data, error } = await sb
    .from('robot_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as RobotEvent[];
}

export async function getCachedInsight(dataHash: string): Promise<AiInsight | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return localDemoStore.insights.get(dataHash) ?? null;
  const { data } = await sb
    .from('ai_insights')
    .select('*')
    .eq('data_hash', dataHash)
    .maybeSingle();
  return (data as AiInsight) ?? null;
}

export async function saveCachedInsight(
  scope: string,
  dataHash: string,
  content: AiInsightContent,
): Promise<AiInsight> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const row: AiInsight = {
      id: crypto.randomUUID(),
      scope,
      data_hash: dataHash,
      content,
      created_at: new Date().toISOString(),
    };
    localDemoStore.insights.set(dataHash, row);
    return row;
  }
  const { data, error } = await sb
    .from('ai_insights')
    .upsert({ scope, data_hash: dataHash, content }, { onConflict: 'data_hash' })
    .select('*')
    .single();
  if (error) throw error;
  return data as AiInsight;
}

export function formatPublicQueueNames(
  profiles: Profile[],
): { activeFirstName: string | null; waitingCount: number } {
  const active = profiles.find((p) => p.status === 'active');
  const waitingCount = profiles.filter((p) => p.status === 'waiting').length;
  return {
    activeFirstName: active ? extractFirstName(active.display_name) : null,
    waitingCount,
  };
}

export function buildIssuedBy(isAdmin: boolean, userId: string): string {
  return maskIssuedBy(isAdmin, userId);
}
