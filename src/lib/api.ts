import type {
  AiInsight,
  DemoSettings,
  Farm,
  Profile,
  Robot,
  RobotCommand,
  RobotCommandType,
  RobotEvent,
  RobotLiveStatus,
  ScoutRecord,
  SessionUser,
} from './types';
import type { FieldMetrics } from './insightsLogic';

export interface SessionResponse {
  user: SessionUser | null;
  profile: Profile | null;
  removed?: boolean;
  mode: 'supabase' | 'local-demo';
}

export interface RobotWithStatus extends Robot {
  liveStatus: RobotLiveStatus;
  heartbeatAge: string;
}

export interface LiveStateResponse {
  profile: Profile;
  queuePosition: number;
  aheadFirstNames: string[];
  totalWaiting: number;
  activeFirstName: string | null;
  settings: DemoSettings;
  robot: RobotWithStatus | null;
  latestSnapCmd: RobotCommand | null;
  latestSnapRecord: ScoutRecord | null;
  turnRecords: ScoutRecord[];
  mode: 'supabase' | 'local-demo';
}

export interface AdminOverviewResponse {
  activeProfile: Profile | null;
  profiles: Profile[];
  settings: DemoSettings;
  robot: RobotWithStatus | null;
  events: RobotEvent[];
  counters: {
    usersSignedUp: number;
    turnsTaken: number;
    snaps: number;
    deploys: number;
    plantsFlagged: number;
  };
  mode: 'supabase' | 'local-demo';
  simulatorEnabled: boolean;
}

export interface InsightsDataResponse {
  farm: Farm | null;
  robot: Robot | null;
  records: ScoutRecord[];
  metrics: FieldMetrics;
  runs: string[];
  aiStatus: { configured: boolean; provider: string; reason?: string };
}

const TOKEN_STORAGE_KEY = 'kdroid_access_token';

function getStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function setStoredToken(token: string | null | undefined) {
  try {
    if (typeof window === 'undefined') return;
    if (token) window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) || {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401 && url !== '/api/auth/login' && url !== '/api/auth/signup') {
      setStoredToken(null);
    }
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      data?: unknown;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  getSession: () => apiFetch<SessionResponse>('/api/auth/session'),
  signup: async (payload: { name: string; email: string; password: string }) => {
    const res = await apiFetch<{ user: SessionUser; profile: Profile; accessToken?: string }>(
      '/api/auth/signup',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (res.accessToken) setStoredToken(res.accessToken);
    return res;
  },
  login: async (payload: { email: string; password: string }) => {
    const res = await apiFetch<{ user: SessionUser; profile: Profile; accessToken?: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (res.accessToken) setStoredToken(res.accessToken);
    return res;
  },
  logout: async () => {
    setStoredToken(null);
    return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getPublicSummary: () =>
    apiFetch<{
      farmName: string;
      robot: (RobotWithStatus & { name: string }) | null;
      results: {
        plantsScouted: number;
        captures: number;
        diseasedFound: number;
        runs: number;
        healthyRatePct: number;
      } | null;
      sampleCapture: ScoutRecord | null;
    }>('/api/public/summary'),

  getOverview: () =>
    apiFetch<{
      farm: Farm | null;
      robot: RobotWithStatus | null;
      records: ScoutRecord[];
      settings: DemoSettings;
      queueSummary: { activeFirstName: string | null; waitingCount: number };
    }>('/api/dashboard/overview'),

  getPlantDetail: (id: string) =>
    apiFetch<{ record: ScoutRecord; farm: Farm | null; robot: Robot | null }>(
      `/api/dashboard/plants/${encodeURIComponent(id)}`,
    ),

  getLiveState: () => apiFetch<LiveStateResponse>('/api/live/state'),
  joinQueue: () => apiFetch<{ profile: Profile }>('/api/turns/request', { method: 'POST' }),
  endMyTurn: () => apiFetch<{ profile: Profile }>('/api/turns/end', { method: 'POST' }),

  sendCommand: (command: RobotCommandType) =>
    apiFetch<{ command: RobotCommand }>('/api/robot/command', {
      method: 'POST',
      body: JSON.stringify({ command }),
    }),
  getCommandStatus: (id: string) =>
    apiFetch<{ command: RobotCommand; record: ScoutRecord | null }>(
      `/api/robot/command/${encodeURIComponent(id)}`,
    ),

  sendDriveIntent: (x: number, z: number, keepalive: boolean = false) => {
    const token = getStoredToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch('/api/robot/drive', {
      method: 'POST',
      credentials: 'include',
      keepalive,
      headers,
      body: JSON.stringify({ x, z }),
    });
  },

  getAdminOverview: () => apiFetch<AdminOverviewResponse>('/api/admin/overview'),
  admitUser: (id: string) =>
    apiFetch<{ profile: Profile }>(`/api/admin/users/${encodeURIComponent(id)}/admit`, {
      method: 'POST',
    }),
  adminEndTurn: () => apiFetch<{ endedUserId: string | null }>('/api/admin/turns/end', { method: 'POST' }),
  adminExtendTurn: () => apiFetch<{ profile: Profile | null }>('/api/admin/turns/extend', { method: 'POST' }),
  removeUser: (id: string) =>
    apiFetch<{ profile: Profile }>(`/api/admin/users/${encodeURIComponent(id)}/remove`, {
      method: 'POST',
    }),
  restoreUser: (id: string) =>
    apiFetch<{ profile: Profile }>(`/api/admin/users/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),
  deleteUser: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateSettings: (patch: Partial<DemoSettings>) =>
    apiFetch<{ settings: DemoSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  toggleSimulator: (enabled: boolean) =>
    apiFetch<{ simulatorEnabled: boolean }>('/api/admin/simulator', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  getInsightsData: (params: { range?: string; run?: string; mine?: boolean }) => {
    const qs = new URLSearchParams();
    if (params.range) qs.set('range', params.range);
    if (params.run) qs.set('run', params.run);
    if (params.mine) qs.set('mine', '1');
    return apiFetch<InsightsDataResponse>(`/api/insights/data?${qs.toString()}`);
  },
  generateInsightsSummary: (params: { range?: string; run?: string; mine?: boolean }) =>
    apiFetch<{ insight: AiInsight; cached: boolean }>('/api/insights/generate', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  generatePlantFix: (recordId: string) =>
    apiFetch<{ record: ScoutRecord; cached: boolean }>('/api/insights/plant', {
      method: 'POST',
      body: JSON.stringify({ recordId }),
    }),

  runPreflight: () =>
    apiFetch<{
      checks: Array<{ name: string; ok: boolean; ms: number; detail: string }>;
      timestamp: string;
    }>('/api/preflight'),

  getStageData: () =>
    apiFetch<{
      activeFirstName: string | null;
      turnEndsAt: string | null;
      queueLength: number;
      robot: RobotWithStatus | null;
      latestRecord: ScoutRecord | null;
    }>('/api/stage'),
};
