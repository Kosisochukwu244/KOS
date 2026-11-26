import { Router, type Request, type Response } from 'express';
import { getEnvConfig } from '../config';
import { generateText, isAiConfigured } from '../ai/generateText';
import {
  buildIssuedBy,
  clearAuthCookies,
  deleteUserPermanently,
  ensureProfile,
  formatPublicQueueNames,
  getAllProfiles,
  getCachedInsight,
  getCommandById,
  getDemoSettings,
  getFarmAndRobot,
  getProfileById,
  getRecentCommands,
  getRecentEvents,
  getScoutRecordByCommandId,
  getScoutRecordById,
  getScoutRecords,
  getSupabaseAdmin,
  getUserCommands,
  insertRobotCommand,
  localDemoStore,
  loginUser,
  resolveSessionUser,
  saveCachedInsight,
  savePlantRecommendation,
  signUpUser,
  updateDemoSettings,
  updateProfileStatus,
  upsertRobotDrive,
} from '../store';
import { admit, endTurn, extendActiveTurn, getActiveTurn, requestTurn } from '../turns';
import {
  deriveRobotStatus,
  formatHeartbeatAge,
  sanitizeDriveIntent,
} from '../../src/lib/robotStatus';
import {
  computeQueueInfo,
  isNonStopCommand,
  isValidCommand,
  validateCommandRequest,
} from '../../src/lib/turnsLogic';
import {
  AI_DISCLAIMER,
  buildCsvReport,
  buildFallbackPlantRecommendation,
  buildSimplePdfBuffer,
  computeFieldMetrics,
  deterministicHash,
  parseAiInsightJson,
  parsePlantRecommendationJson,
} from '../../src/lib/insightsLogic';
import type { Profile, ScoutRecord, SessionUser } from '../../src/lib/types';

// In-memory rate-limit maps (per server instance)
const driveRateMap = new Map<string, number[]>();
const insightsRateMap = new Map<string, number[]>();

function setNoStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
}

async function requireAuth(
  req: Request,
  res: Response,
): Promise<{ user: SessionUser; profile: Profile } | null> {
  const user = await resolveSessionUser(req, res);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  const profile = await ensureProfile(user);
  if (profile.status === 'removed') {
    clearAuthCookies(req, res);
    res.status(403).json({ error: 'Your access has been removed.', removed: true });
    return null;
  }
  return { user, profile };
}

async function requireAdmin(
  req: Request,
  res: Response,
): Promise<{ user: SessionUser; profile: Profile } | null> {
  const auth = await requireAuth(req, res);
  if (!auth) return null;
  if (!auth.user.isAdmin) {
    res.status(403).json({ error: 'Admin access required.' });
    return null;
  }
  return auth;
}

export function createApiRouter(): Router {
  const router = Router();

  // ---------- Auth ----------
  router.get('/auth/session', async (req, res) => {
    setNoStore(res);
    try {
      const user = await resolveSessionUser(req, res);
      if (!user) {
        res.json({ user: null, profile: null, mode: getEnvConfig().hasSupabase ? 'supabase' : 'local-demo' });
        return;
      }
      const profile = await ensureProfile(user);
      if (profile.status === 'removed') {
        clearAuthCookies(req, res);
        res.json({ user: null, profile, removed: true, mode: getEnvConfig().hasSupabase ? 'supabase' : 'local-demo' });
        return;
      }
      res.json({
        user,
        profile,
        removed: false,
        mode: getEnvConfig().hasSupabase ? 'supabase' : 'local-demo',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Session error' });
    }
  });

  router.post('/auth/signup', async (req, res) => {
    setNoStore(res);
    const { name, email, password } = (req.body || {}) as {
      name?: string;
      email?: string;
      password?: string;
    };
    if (!email || !password || password.length < 6) {
      res.status(400).json({ error: 'Valid email and password (at least 6 characters) are required.' });
      return;
    }
    const result = await signUpUser(req, res, {
      name: name || '',
      email,
      password,
    });
    if (!result.ok) {
      res.status(result.missingSession ? 409 : 400).json({
        error: result.error,
        missingSession: result.missingSession ?? false,
      });
      return;
    }
    const profile = await ensureProfile(result.user);
    res.json({ user: result.user, profile, accessToken: result.accessToken });
  });

  router.post('/auth/login', async (req, res) => {
    setNoStore(res);
    const { email, password } = (req.body || {}) as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const result = await loginUser(req, res, { email, password });
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    const profile = await ensureProfile(result.user);
    if (profile.status === 'removed') {
      clearAuthCookies(req, res);
      res.status(403).json({ error: 'Your access has been removed.', removed: true });
      return;
    }
    res.json({ user: result.user, profile, accessToken: result.accessToken });
  });

  router.post('/auth/logout', (req, res) => {
    setNoStore(res);
    clearAuthCookies(req, res);
    res.json({ ok: true });
  });

  // ---------- Public Landing Summary ----------
  router.get('/public/summary', async (_req, res) => {
    try {
      const [{ farm, robot }, records] = await Promise.all([
        getFarmAndRobot(),
        getScoutRecords(500),
      ]);
      const now = Date.now();
      const metrics = computeFieldMetrics(records);
      const distinctRuns = new Set(records.map((r) => r.scout_run_id).filter(Boolean)).size;
      const sampleCapture = records.find((r) => r.image_url) || records[0] || null;

      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=300');
      res.json({
        farmName: farm?.name ?? 'Kdroid Tomato Field',
        robot: robot
          ? {
              id: robot.id,
              name: robot.name,
              state: robot.state,
              battery_pct: robot.battery_pct,
              last_seen_at: robot.last_seen_at,
              liveStatus: deriveRobotStatus(robot.last_seen_at, now),
              heartbeatAge: formatHeartbeatAge(robot.last_seen_at, now),
            }
          : null,
        results:
          records.length > 0
            ? {
                plantsScouted: metrics.total,
                captures: records.length,
                diseasedFound: metrics.diseased,
                runs: distinctRuns || 1,
                healthyRatePct: metrics.healthyRatePct,
              }
            : null,
        sampleCapture,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load summary' });
    }
  });

  // ---------- Dashboard Read Routes ----------
  router.get('/dashboard/overview', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    await getActiveTurn();
    const [{ farm, robot }, records, settings, profiles] = await Promise.all([
      getFarmAndRobot(),
      getScoutRecords(250),
      getDemoSettings(),
      getAllProfiles(),
    ]);
    const now = Date.now();
    const queueNames = formatPublicQueueNames(profiles);

    res.json({
      farm,
      robot: robot
        ? {
            ...robot,
            liveStatus: deriveRobotStatus(robot.last_seen_at, now),
            heartbeatAge: formatHeartbeatAge(robot.last_seen_at, now),
          }
        : null,
      records,
      settings,
      queueSummary: queueNames,
    });
  });

  router.get('/dashboard/plants/:id', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const record = await getScoutRecordById(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Plant capture not found.' });
      return;
    }
    const { farm, robot } = await getFarmAndRobot();
    res.json({ record, farm, robot });
  });

  // ---------- Live Audience Turn State ----------
  router.get('/live/state', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const active = await getActiveTurn();
    const [profile, allProfiles, settings, { robot }, userCmds, allRecords] = await Promise.all([
      getProfileById(auth.user.id),
      getAllProfiles(),
      getDemoSettings(),
      getFarmAndRobot(),
      getUserCommands(auth.user.id, 10),
      getScoutRecords(100),
    ]);

    const currentProfile = profile ?? auth.profile;
    const queueInfo = computeQueueInfo(allProfiles, auth.user.id);
    const activePublic = formatPublicQueueNames(allProfiles);
    const now = Date.now();

    const latestSnapCmd =
      userCmds.find((c) => c.command === 'snap_and_classify') ?? null;
    const latestSnapRecord = latestSnapCmd
      ? await getScoutRecordByCommandId(latestSnapCmd.id)
      : null;

    let turnRecords: ScoutRecord[] = [];
    if (currentProfile.turn_started_at) {
      const startMs = Date.parse(currentProfile.turn_started_at);
      const endMs = currentProfile.turn_ended_at ? Date.parse(currentProfile.turn_ended_at) : now + 60_000;
      turnRecords = allRecords.filter((r) => {
        const t = Date.parse(r.captured_at);
        return t >= startMs && t <= endMs;
      });
    }

    res.json({
      profile: currentProfile,
      queuePosition: queueInfo.position,
      aheadFirstNames: queueInfo.aheadFirstNames,
      totalWaiting: queueInfo.totalWaiting,
      activeFirstName: active ? activePublic.activeFirstName : null,
      settings,
      robot: robot
        ? {
            ...robot,
            liveStatus: deriveRobotStatus(robot.last_seen_at, now),
            heartbeatAge: formatHeartbeatAge(robot.last_seen_at, now),
          }
        : null,
      latestSnapCmd,
      latestSnapRecord,
      turnRecords,
      mode: getEnvConfig().hasSupabase ? 'supabase' : 'local-demo',
    });
  });

  router.post('/turns/request', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;
    try {
      const updated = await requestTurn(auth.user.id);
      res.json({ profile: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to join queue.' });
    }
  });

  router.post('/turns/end', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const active = await getActiveTurn();
    if (active && active.user_id === auth.user.id) {
      await endTurn('user_done');
    }
    const updated = await getProfileById(auth.user.id);
    res.json({ profile: updated });
  });

  // ---------- Robot Command API (Section 5) ----------
  router.post('/robot/command', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const rawCommand = (req.body as { command?: unknown } | undefined)?.command;
    if (!isValidCommand(rawCommand)) {
      res.status(400).json({ error: 'Unknown or invalid robot command.' });
      return;
    }

    await getActiveTurn();
    const [freshProfile, settings, { robot }, recentCmds] = await Promise.all([
      getProfileById(auth.user.id),
      getDemoSettings(),
      getFarmAndRobot(),
      getRecentCommands(40),
    ]);

    const profileStatus = freshProfile?.status ?? auth.profile.status;
    const now = Date.now();
    const robotId = robot?.id ?? getEnvConfig().robotId;
    const robotLiveStatus = deriveRobotStatus(robot?.last_seen_at, now);
    const robotState = robot?.state ?? 'IDLE';

    const hasInFlightSnap = recentCmds.some(
      (c) =>
        c.robot_id === robotId &&
        c.command === 'snap_and_classify' &&
        (c.status === 'pending' || c.status === 'acked'),
    );

    const lastUserNonStop = recentCmds.find(
      (c) => c.user_id === auth.user.id && isNonStopCommand(c.command),
    );
    const lastNonStopCommandAtMs = lastUserNonStop
      ? Date.parse(lastUserNonStop.created_at)
      : null;

    const check = validateCommandRequest({
      isAdmin: auth.user.isAdmin,
      profileStatus,
      command: rawCommand,
      settings,
      robotLiveStatus,
      robotState,
      hasInFlightSnap,
      lastNonStopCommandAtMs,
      nowMs: now,
    });

    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const row = await insertRobotCommand({
      robotId,
      command: rawCommand,
      payload: { crop: getEnvConfig().cropName },
      userId: auth.user.id,
      issuedBy: buildIssuedBy(auth.user.isAdmin, auth.user.id),
    });

    if (rawCommand === 'stop' || rawCommand === 'estop' || rawCommand === 'test_drive_stop') {
      await upsertRobotDrive({
        robotId,
        x: 0,
        z: 0,
        userId: auth.user.id,
      });
    }

    res.json({ command: row });
  });

  router.get('/robot/command/:id', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const cmd = await getCommandById(req.params.id);
    if (!cmd) {
      res.status(404).json({ error: 'Command not found.' });
      return;
    }
    if (!auth.user.isAdmin && cmd.user_id !== auth.user.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const record = await getScoutRecordByCommandId(cmd.id);
    res.json({ command: cmd, record });
  });

  // ---------- Test Drive Lease API (Section 5b) ----------
  router.post('/robot/drive', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const now = Date.now();
    // Rate limit: max 8 requests per second per user
    const timestamps = (driveRateMap.get(auth.user.id) ?? []).filter((t) => now - t < 1000);
    if (timestamps.length >= 8) {
      res.status(429).json({ error: 'Drive input rate limit exceeded (max 8 req/s).' });
      return;
    }
    timestamps.push(now);
    driveRateMap.set(auth.user.id, timestamps);

    const sanitized = sanitizeDriveIntent(
      (req.body as { x?: unknown } | undefined)?.x,
      (req.body as { z?: unknown } | undefined)?.z,
      0.1,
    );
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid drive vector {x, z}.' });
      return;
    }

    await getActiveTurn();
    const [freshProfile, settings, { robot }] = await Promise.all([
      getProfileById(auth.user.id),
      getDemoSettings(),
      getFarmAndRobot(),
    ]);

    if (!auth.user.isAdmin) {
      if (freshProfile?.status !== 'active') {
        res.status(403).json({ error: 'Only the active turn holder can drive Kdroid.' });
        return;
      }
      if (!settings.allow_test_drive) {
        res.status(403).json({ error: 'Manual test drive is disabled by the presenter.' });
        return;
      }
    }

    const robotId = robot?.id ?? getEnvConfig().robotId;
    const liveStatus = deriveRobotStatus(robot?.last_seen_at, now);
    if (liveStatus !== 'LIVE') {
      res.status(409).json({ error: `Robot is ${liveStatus}.` });
      return;
    }
    if (!robot || robot.state === 'ESTOPPED') {
      res.status(409).json({ error: 'Robot is ESTOPPED.' });
      return;
    }
    if (robot.state !== 'MANUAL') {
      if (sanitized.x === 0 && sanitized.z === 0) {
        res.json({ ok: true, alreadyHalted: true });
        return;
      }
      res.status(409).json({ error: 'Robot must be in MANUAL state to drive.' });
      return;
    }

    const drive = await upsertRobotDrive({
      robotId,
      x: sanitized.x,
      z: sanitized.z,
      userId: auth.user.id,
    });

    res.json({ ok: true, drive });
  });

  // ---------- Admin Console Routes (Section 6) ----------
  router.get('/admin/overview', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;

    const active = await getActiveTurn();
    const [profiles, settings, { robot }, events, commands, records] = await Promise.all([
      getAllProfiles(),
      getDemoSettings(),
      getFarmAndRobot(),
      getRecentEvents(30),
      getRecentCommands(200),
      getScoutRecords(500),
    ]);

    const now = Date.now();
    const turnsTaken = profiles.filter((p) => p.turn_started_at != null).length;
    const snaps = commands.filter((c) => c.command === 'snap_and_classify').length;
    const deploys = commands.filter((c) => c.command === 'deploy_autodrive').length;
    const plantsFlagged = records.filter(
      (r) => r.status === 'diseased' || r.status === 'caution',
    ).length;

    res.json({
      activeProfile: active,
      profiles,
      settings,
      robot: robot
        ? {
            ...robot,
            liveStatus: deriveRobotStatus(robot.last_seen_at, now),
            heartbeatAge: formatHeartbeatAge(robot.last_seen_at, now),
          }
        : null,
      events,
      counters: {
        usersSignedUp: profiles.length,
        turnsTaken,
        snaps,
        deploys,
        plantsFlagged,
      },
      mode: getEnvConfig().hasSupabase ? 'supabase' : 'local-demo',
      simulatorEnabled: !getEnvConfig().hasSupabase ? localDemoStore.simulatorEnabled : false,
    });
  });

  router.post('/admin/users/:id/admit', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    try {
      const admitted = await admit(req.params.id);
      res.json({ profile: admitted });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Admit failed' });
    }
  });

  router.post('/admin/turns/end', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    const ended = await endTurn('admin_ended');
    res.json({ endedUserId: ended });
  });

  router.post('/admin/turns/extend', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    const updated = await extendActiveTurn(1);
    res.json({ profile: updated });
  });

  router.post('/admin/users/:id/remove', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    const active = await getActiveTurn();
    if (active && active.user_id === req.params.id) {
      await endTurn('user_removed');
    }
    const updated = await updateProfileStatus(req.params.id, { status: 'removed' });
    res.json({ profile: updated });
  });

  router.post('/admin/users/:id/restore', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    const updated = await updateProfileStatus(req.params.id, { status: 'new' });
    res.json({ profile: updated });
  });

  router.delete('/admin/users/:id', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    if (req.params.id === auth.user.id) {
      res.status(400).json({ error: 'Cannot delete your own active admin account.' });
      return;
    }
    const active = await getActiveTurn();
    if (active && active.user_id === req.params.id) {
      await endTurn('user_deleted');
    }
    await deleteUserPermanently(req.params.id);
    res.json({ ok: true });
  });

  router.patch('/admin/settings', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;

    const b = (req.body || {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    if (typeof b.turn_minutes === 'number' && Number.isFinite(b.turn_minutes)) {
      patch.turn_minutes = Math.max(1, Math.min(10, Math.round(b.turn_minutes)));
    }
    if (typeof b.auto_admit_next === 'boolean') patch.auto_admit_next = b.auto_admit_next;
    if (typeof b.allow_deploy === 'boolean') patch.allow_deploy = b.allow_deploy;
    if (typeof b.allow_test_drive === 'boolean') patch.allow_test_drive = b.allow_test_drive;
    if (typeof b.open_for_requests === 'boolean') patch.open_for_requests = b.open_for_requests;
    if (typeof b.test_drive_max_mps === 'number' && Number.isFinite(b.test_drive_max_mps)) {
      patch.test_drive_max_mps = Number(Math.max(0.05, Math.min(0.3, b.test_drive_max_mps)).toFixed(2));
    }
    if (typeof b.test_drive_max_rad_s === 'number' && Number.isFinite(b.test_drive_max_rad_s)) {
      patch.test_drive_max_rad_s = Number(Math.max(0.2, Math.min(1.2, b.test_drive_max_rad_s)).toFixed(2));
    }

    const updated = await updateDemoSettings(patch);
    res.json({ settings: updated });
  });

  router.post('/admin/simulator', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;
    if (getEnvConfig().hasSupabase) {
      res.status(400).json({ error: 'Built-in simulator only runs in local-demo mode.' });
      return;
    }
    const enabled = Boolean((req.body as { enabled?: boolean } | undefined)?.enabled);
    localDemoStore.simulatorEnabled = enabled;
    res.json({ simulatorEnabled: localDemoStore.simulatorEnabled });
  });

  // ---------- Insights & Reports (Section 7) ----------
  function filterRecordsForInsights(
    records: ScoutRecord[],
    query: Record<string, unknown>,
    userCmdIds: Set<string>,
  ) {
    const range = typeof query.range === 'string' ? query.range : 'all';
    const run = typeof query.run === 'string' ? query.run : '';
    const mine = query.mine === '1' || query.mine === 'true';
    const now = Date.now();

    return records.filter((r) => {
      if (range === '24h' && now - Date.parse(r.captured_at) > 86_400_000) return false;
      if (range === '7d' && now - Date.parse(r.captured_at) > 7 * 86_400_000) return false;
      if (run && r.scout_run_id !== run) return false;
      if (mine && (!r.command_id || !userCmdIds.has(r.command_id))) return false;
      return true;
    });
  }

  router.get('/insights/data', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const [allRecords, userCmds, { farm, robot }] = await Promise.all([
      getScoutRecords(500),
      getUserCommands(auth.user.id, 100),
      getFarmAndRobot(),
    ]);
    const userCmdIds = new Set(userCmds.map((c) => c.id));
    const filtered = filterRecordsForInsights(allRecords, req.query, userCmdIds);
    const metrics = computeFieldMetrics(filtered);
    const runs = [...new Set(allRecords.map((r) => r.scout_run_id).filter(Boolean))] as string[];

    res.json({
      farm,
      robot,
      records: filtered,
      metrics,
      runs,
      aiStatus: isAiConfigured(),
    });
  });

  router.post('/insights/generate', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const now = Date.now();
    const hourAgo = now - 3_600_000;
    const hits = (insightsRateMap.get(auth.user.id) ?? []).filter((t) => t > hourAgo);
    if (hits.length >= 5) {
      res.status(429).json({ error: 'Rate limit reached: maximum 5 AI insight summaries per hour.' });
      return;
    }

    const aiStatus = isAiConfigured();
    if (!aiStatus.configured) {
      res.status(400).json({ error: aiStatus.reason || 'AI provider not configured.', configured: false });
      return;
    }

    const body = (req.body || {}) as { range?: string; run?: string; mine?: boolean };
    const [allRecords, userCmds] = await Promise.all([
      getScoutRecords(500),
      getUserCommands(auth.user.id, 100),
    ]);
    const userCmdIds = new Set(userCmds.map((c) => c.id));
    const filtered = filterRecordsForInsights(
      allRecords,
      { range: body.range, run: body.run, mine: body.mine ? '1' : '0' },
      userCmdIds,
    );
    const metrics = computeFieldMetrics(filtered);
    const topFlagged = filtered
      .filter((r) => r.status === 'diseased' || r.status === 'caution')
      .slice(0, 12)
      .map((r) => ({
        capture_id: r.capture_id,
        status: r.status,
        disease_guess: r.disease_guess,
        confidence: r.confidence,
        note: r.note,
      }));

    const scope = `range=${body.range || 'all'}|run=${body.run || 'all'}|mine=${Boolean(body.mine)}`;
    const hashPayload = JSON.stringify({ scope, metrics, topFlagged });
    const dataHash = deterministicHash(hashPayload);

    const cached = await getCachedInsight(dataHash);
    if (cached) {
      res.json({ insight: cached, cached: true });
      return;
    }

    hits.push(now);
    insightsRateMap.set(auth.user.id, hits);

    const prompt = [
      `Analyze these ${getEnvConfig().cropName} crop-scouting camera results and return ONLY strict JSON with keys:`,
      `{"summary": string, "risk_level": "low"|"moderate"|"high", "findings": string[], "actions": [{"priority": "urgent"|"this_week"|"monitor", "action": string, "why": string, "timing": string}], "monitoring": string[], "limitations": string[]}`,
      `Rules:`,
      `- Use ONLY the supplied data. State uncertainty and camera confidence clearly.`,
      `- Prefer integrated pest management (IPM): sanitation, pruning infected leaves, base/drip irrigation, airflow improvement, isolating affected plants, follow-up scouting.`,
      `- NEVER include pesticide brand names and NEVER include chemical dosages.`,
      `- Tell the farmer to confirm with a local agricultural extension officer before any treatment.`,
      `- Write in plain, practical language for a smallholder farmer.`,
      `Data: ${hashPayload}`,
    ].join('\n');

    try {
      let raw = await generateText(prompt);
      let parsed = parseAiInsightJson(raw);
      if (!parsed) {
        raw = await generateText(`${prompt}\nReturn valid JSON only with no markdown.`);
        parsed = parseAiInsightJson(raw);
      }
      if (!parsed) {
        res.status(502).json({ error: 'AI returned malformed output. Please try again.' });
        return;
      }
      const saved = await saveCachedInsight(scope, dataHash, parsed);
      res.json({ insight: saved, cached: false });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI summary generation failed.' });
    }
  });

  router.post('/insights/plant', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const recordId = (req.body as { recordId?: string } | undefined)?.recordId;
    if (!recordId) {
      res.status(400).json({ error: 'recordId is required.' });
      return;
    }

    const record = await getScoutRecordById(recordId);
    if (!record) {
      res.status(404).json({ error: 'Scout record not found.' });
      return;
    }

    if (record.ai_recommendation) {
      res.json({ record, cached: true });
      return;
    }

    const aiStatus = isAiConfigured();
    if (!aiStatus.configured) {
      const fallback = buildFallbackPlantRecommendation(record);
      const updated = await savePlantRecommendation(record.id, fallback);
      res.json({ record: updated, cached: false, source: 'rule-based' });
      return;
    }

    const prompt = [
      `Provide practical smallholder guidance for this single ${record.crop_type} camera capture. Return ONLY JSON:`,
      `{"summary": string, "urgency": "urgent"|"this_week"|"monitor", "steps": string[], "monitoring": string}`,
      `Rules: Use ONLY supplied fields; state confidence uncertainty; prefer IPM sanitation, irrigation, airflow, isolating affected plants; NO pesticide brand names and NO dosages; remind farmer to confirm with a local agricultural extension officer.`,
      `Record: ${JSON.stringify({
        status: record.status,
        disease_guess: record.disease_guess,
        ripeness: record.ripeness,
        confidence: record.confidence,
        note: record.note,
      })}`,
    ].join('\n');

    try {
      const raw = await generateText(prompt);
      const parsed = parsePlantRecommendationJson(raw) ?? buildFallbackPlantRecommendation(record);
      const updated = await savePlantRecommendation(record.id, parsed);
      res.json({ record: updated, cached: false, source: 'ai' });
    } catch {
      const fallback = buildFallbackPlantRecommendation(record);
      const updated = await savePlantRecommendation(record.id, fallback);
      res.json({ record: updated, cached: false, source: 'rule-based' });
    }
  });

  router.get('/insights/report.csv', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const [allRecords, userCmds] = await Promise.all([
      getScoutRecords(500),
      getUserCommands(auth.user.id, 100),
    ]);
    const filtered = filterRecordsForInsights(
      allRecords,
      req.query,
      new Set(userCmds.map((c) => c.id)),
    );
    const csv = buildCsvReport(filtered);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="kdroid-scouting-report.csv"');
    res.send(csv);
  });

  router.get('/insights/report.pdf', async (req, res) => {
    setNoStore(res);
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const [allRecords, userCmds, { farm, robot }] = await Promise.all([
      getScoutRecords(500),
      getUserCommands(auth.user.id, 100),
      getFarmAndRobot(),
    ]);
    const filtered = filterRecordsForInsights(
      allRecords,
      req.query,
      new Set(userCmds.map((c) => c.id)),
    );
    const metrics = computeFieldMetrics(filtered);
    const flagged = filtered.filter((r) => r.status === 'diseased' || r.status === 'caution');

    const pdfBytes = buildSimplePdfBuffer({
      farmName: farm?.name ?? 'Demo Tomato Block A',
      robotName: robot?.name ?? 'Kdroid UGV Beast #1',
      dateRangeLabel: String(req.query.range || 'all'),
      metrics,
      flaggedRecords: flagged,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="kdroid-scouting-report.pdf"');
    res.send(Buffer.from(pdfBytes));
  });

  // ---------- Preflight & Stage View (Section 9) ----------
  router.get('/preflight', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;

    const checks: Array<{ name: string; ok: boolean; ms: number; detail: string }> = [];

    // 1. DB read
    const tDb = Date.now();
    try {
      const { farm, robot } = await getFarmAndRobot();
      checks.push({
        name: 'Database read (farms & robots)',
        ok: Boolean(robot),
        ms: Date.now() - tDb,
        detail: robot ? `Connected (${farm?.name ?? 'farm'}, robot ${robot.id})` : 'Robot row missing',
      });
    } catch (e) {
      checks.push({
        name: 'Database read (farms & robots)',
        ok: false,
        ms: Date.now() - tDb,
        detail: e instanceof Error ? e.message : 'Read error',
      });
    }

    // 2. Storage bucket check
    const tStor = Date.now();
    const sb = getSupabaseAdmin();
    if (!sb) {
      checks.push({
        name: 'Storage bucket (scout-images)',
        ok: true,
        ms: Date.now() - tStor,
        detail: 'Local Demo Mode (SVG leaf fallback active; Supabase Storage skipped)',
      });
    } else {
      try {
        const { error } = await sb.storage.from('scout-images').list('', { limit: 1 });
        checks.push({
          name: 'Storage bucket (scout-images)',
          ok: !error,
          ms: Date.now() - tStor,
          detail: error ? error.message : 'Bucket readable',
        });
      } catch (e) {
        checks.push({
          name: 'Storage bucket (scout-images)',
          ok: false,
          ms: Date.now() - tStor,
          detail: e instanceof Error ? e.message : 'Storage error',
        });
      }
    }

    // 3. Robot heartbeat age & state
    const tHb = Date.now();
    const { robot } = await getFarmAndRobot();
    const liveStatus = deriveRobotStatus(robot?.last_seen_at);
    checks.push({
      name: 'Robot heartbeat & state',
      ok: liveStatus === 'LIVE',
      ms: Date.now() - tHb,
      detail: robot
        ? `${liveStatus} · ${robot.state} · ${formatHeartbeatAge(robot.last_seen_at)}`
        : 'No robot row found',
    });

    // 4. demo_settings readable
    const tSet = Date.now();
    try {
      const s = await getDemoSettings();
      checks.push({
        name: 'Demo settings readable',
        ok: Boolean(s),
        ms: Date.now() - tSet,
        detail: `Turn ${s.turn_minutes}m · Deploy ${s.allow_deploy ? 'ON' : 'OFF'} · Test drive ${s.allow_test_drive ? 'ON' : 'OFF'}`,
      });
    } catch (e) {
      checks.push({
        name: 'Demo settings readable',
        ok: false,
        ms: Date.now() - tSet,
        detail: e instanceof Error ? e.message : 'Settings error',
      });
    }

    // 5. AI text generation (only if configured)
    const aiCfg = isAiConfigured();
    if (aiCfg.configured) {
      const tAi = Date.now();
      try {
        await generateText('Respond with {"ok":true} as JSON.');
        checks.push({
          name: `AI text generation (${aiCfg.provider})`,
          ok: true,
          ms: Date.now() - tAi,
          detail: 'Endpoint responded cleanly',
        });
      } catch (e) {
        checks.push({
          name: `AI text generation (${aiCfg.provider})`,
          ok: false,
          ms: Date.now() - tAi,
          detail: e instanceof Error ? e.message : 'AI error',
        });
      }
    } else {
      checks.push({
        name: `AI text generation (${aiCfg.provider})`,
        ok: true,
        ms: 0,
        detail: `Skipped (not configured: ${aiCfg.reason})`,
      });
    }

    // 6. Report generation
    const tRep = Date.now();
    try {
      const recs = await getScoutRecords(10);
      const pdf = buildSimplePdfBuffer({
        farmName: 'Preflight Check',
        robotName: robot?.name ?? 'kdroid-1',
        dateRangeLabel: 'all',
        metrics: computeFieldMetrics(recs),
        flaggedRecords: [],
      });
      checks.push({
        name: 'Report PDF & CSV generation',
        ok: pdf.byteLength > 100,
        ms: Date.now() - tRep,
        detail: `Generated ${pdf.byteLength} bytes`,
      });
    } catch (e) {
      checks.push({
        name: 'Report PDF & CSV generation',
        ok: false,
        ms: Date.now() - tRep,
        detail: e instanceof Error ? e.message : 'Report error',
      });
    }

    // 7. Test command round-trip (insert harmless stop, expect acked/done within 5s)
    const tCmd = Date.now();
    try {
      const robotId = robot?.id ?? getEnvConfig().robotId;
      const cmd = await insertRobotCommand({
        robotId,
        command: 'stop',
        payload: { preflight: true },
        userId: auth.user.id,
        issuedBy: 'admin',
      });
      let acked = false;
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const cur = await getCommandById(cmd.id);
        if (cur && (cur.status === 'acked' || cur.status === 'done')) {
          acked = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      checks.push({
        name: 'Test command round-trip (stop → acked)',
        ok: acked,
        ms: Date.now() - tCmd,
        detail: acked
          ? `Acknowledged in ${Date.now() - tCmd} ms`
          : 'Timed out after 5 s (start robot service or npm run fake-robot)',
      });
    } catch (e) {
      checks.push({
        name: 'Test command round-trip (stop → acked)',
        ok: false,
        ms: Date.now() - tCmd,
        detail: e instanceof Error ? e.message : 'Command error',
      });
    }

    res.json({ checks, timestamp: new Date().toISOString() });
  });

  router.get('/stage', async (req, res) => {
    setNoStore(res);
    const auth = await requireAdmin(req, res);
    if (!auth) return;

    const active = await getActiveTurn();
    const [profiles, { robot }, records] = await Promise.all([
      getAllProfiles(),
      getFarmAndRobot(),
      getScoutRecords(10),
    ]);
    const queueNames = formatPublicQueueNames(profiles);
    const now = Date.now();

    res.json({
      activeFirstName: active ? queueNames.activeFirstName : null,
      turnEndsAt: active?.turn_ends_at ?? null,
      queueLength: queueNames.waitingCount,
      robot: robot
        ? {
            ...robot,
            liveStatus: deriveRobotStatus(robot.last_seen_at, now),
            heartbeatAge: formatHeartbeatAge(robot.last_seen_at, now),
          }
        : null,
      latestRecord: records[0] ?? null,
    });
  });

  router.use((_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return router;
}
