import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Gamepad2,
  OctagonAlert,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Trash2,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { ProfileStatusBadge, RobotLiveBadge } from '../components/StatusBadge';
import { DrivingPad } from '../components/DrivingPad';
import { formatShortTime } from '../lib/robotStatus';
import type { DemoSettings, Profile, SessionUser } from '../lib/types';

export function AdminPage({ user }: { user: SessionUser }) {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Profile | null>(null);
  const [showPad, setShowPad] = useState(false);
  const [countdown, setCountdown] = useState('');

  const loadAdmin = useCallback(async () => {
    try {
      const res = await api.getAdminOverview();
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    }
  }, []);

  useEffect(() => {
    void loadAdmin();
    const id = setInterval(() => void loadAdmin(), 2500);
    return () => clearInterval(id);
  }, [loadAdmin]);

  useEffect(() => {
    const endsAt = data?.activeProfile?.turn_ends_at;
    if (!endsAt) {
      setCountdown('');
      return;
    }
    const tick = () => {
      const sec = Math.max(0, Math.floor((Date.parse(endsAt) - Date.now()) / 1000));
      setCountdown(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [data?.activeProfile?.turn_ends_at]);

  useEffect(() => {
    if (data?.robot?.state === 'ESTOPPED' && showPad) {
      setShowPad(false);
    }
  }, [data?.robot?.state, showPad]);

  async function runAction(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  }

  async function updateSetting(patch: Partial<DemoSettings>) {
    await runAction(() => api.updateSettings(patch));
  }

  const waitingSorted = (data?.profiles ?? [])
    .filter((p) => p.status === 'waiting')
    .sort((a, b) => Date.parse(a.queued_at || a.created_at) - Date.parse(b.queued_at || b.created_at));
  const nextInLine = waitingSorted[0] ?? null;

  const filteredProfiles = (data?.profiles ?? [])
    .filter((p) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (p.display_name || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        p.status.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (b.status === 'active' && a.status !== 'active') return 1;
      if (a.status === 'waiting' && b.status === 'waiting') {
        return Date.parse(a.queued_at || a.created_at) - Date.parse(b.queued_at || b.created_at);
      }
      if (a.status === 'waiting') return -1;
      if (b.status === 'waiting') return 1;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });

  const robot = data?.robot ?? null;
  const settings = data?.settings ?? null;

  return (
    <DashboardShell
      user={user}
      title="Admin Console"
      subtitle="Audience turn control, robot overrides, and live demo settings"
      headerRight={robot ? <RobotLiveBadge status={robot.liveStatus} /> : null}
    >
      {showPad && settings && robot && (
        <DrivingPad
          robotState={robot.state}
          settings={settings}
          turnEndsAt={null}
          onExit={() => void runAction(() => api.sendCommand('test_drive_stop')).then(() => setShowPad(false))}
          onEstop={() => void runAction(() => api.sendCommand('estop'))}
        />
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1A10]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm permanent deletion"
        >
          <div className="kd-card max-w-md w-full p-6 space-y-4">
            <h2 className="text-xl font-bold text-[#0B1A10]">Delete user permanently?</h2>
            <p className="text-sm text-[#55665B]">
              This will permanently remove <strong>{confirmDelete.display_name}</strong> ({confirmDelete.email}) and end their turn if active.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[#DCE8E0] font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDelete.user_id;
                  setConfirmDelete(null);
                  void runAction(() => api.deleteUser(id));
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] text-white font-semibold text-sm"
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FECACA] bg-[#FEE2E2] p-4 text-sm text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        {/* Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Users signed up', val: data?.counters.usersSignedUp ?? 0 },
            { label: 'Turns taken', val: data?.counters.turnsTaken ?? 0 },
            { label: 'Snaps', val: data?.counters.snaps ?? 0 },
            { label: 'Deploys', val: data?.counters.deploys ?? 0 },
            { label: 'Plants flagged', val: data?.counters.plantsFlagged ?? 0 },
          ].map((c) => (
            <div key={c.label} className="kd-card p-4">
              <p className="text-xs text-[#55665B]">{c.label}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#0B5D33] tabular-nums">
                {c.val}
              </p>
            </div>
          ))}
        </div>

        {/* Now Playing + Robot Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Now Playing */}
          <div className="lg:col-span-5 kd-card p-5 space-y-4 bg-[#F4FAF6]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#0B5D33]">Now playing</h2>
              {nextInLine && (
                <button
                  type="button"
                  onClick={() => void runAction(() => api.admitUser(nextInLine.user_id))}
                  className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                  Admit next ({nextInLine.display_name?.split(' ')[0]})
                </button>
              )}
            </div>

            {data?.activeProfile ? (
              <div className="rounded-xl bg-white border border-[#16A34A] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-lg text-[#0B1A10] truncate">
                      {data.activeProfile.display_name}
                    </p>
                    <p className="text-xs text-[#55665B] truncate">{data.activeProfile.email}</p>
                  </div>
                  <span className="font-mono text-2xl font-bold text-[#15803D] tabular-nums">
                    {countdown || '–'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void runAction(() => api.adminExtendTurn())}
                    className="min-h-[44px] px-4 rounded-xl border border-[#DCE8E0] hover:bg-[#F4FAF6] text-sm font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                    +1 min
                  </button>
                  <button
                    type="button"
                    onClick={() => void runAction(() => api.adminEndTurn())}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0B1A10] text-white text-sm font-semibold"
                  >
                    End turn
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-white border border-[#DCE8E0] p-4 text-sm text-[#55665B]">
                No user currently has the turn. Admit someone from the queue below.
              </div>
            )}
          </div>

          {/* Robot Panel */}
          <div className="lg:col-span-7 kd-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {robot ? <RobotLiveBadge status={robot.liveStatus} /> : null}
                <div>
                  <h2 className="text-lg font-bold text-[#0B5D33]">{robot?.name ?? 'Kdroid UGV'}</h2>
                  <p className="font-mono text-xs text-[#55665B]">
                    State: {robot?.state ?? 'IDLE'} · Battery:{' '}
                    {robot?.battery_pct != null ? `${robot.battery_pct}%` : '–'} · Heartbeat:{' '}
                    {robot?.heartbeatAge ?? 'No heartbeat yet'}
                  </p>
                </div>
              </div>

              {data?.mode === 'local-demo' && (
                <button
                  type="button"
                  onClick={() =>
                    void runAction(() => api.toggleSimulator(!data.simulatorEnabled))
                  }
                  className="min-h-[44px] px-3 rounded-xl border border-[#DCE8E0] text-xs font-mono uppercase"
                >
                  Sim: {data.simulatorEnabled ? 'ON' : 'OFF'}
                </button>
              )}
            </div>

            <div className="rounded-xl bg-[#FEE2E2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              Keep people clear of the robot. Physical kill switch within reach.
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => void runAction(() => api.sendCommand('snap_and_classify'))}
                className="min-h-[44px] px-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold"
              >
                Snap now
              </button>
              <button
                type="button"
                onClick={() => void runAction(() => api.sendCommand('deploy_autodrive'))}
                className="min-h-[44px] px-3 rounded-xl border border-[#16A34A] text-[#0B5D33] hover:bg-[#F4FAF6] text-sm font-semibold"
              >
                Deploy
              </button>
              <button
                type="button"
                onClick={() =>
                  void runAction(async () => {
                    if (robot?.state !== 'MANUAL') {
                      await api.sendCommand('test_drive_start');
                    }
                    setShowPad(true);
                  })
                }
                className="min-h-[44px] px-3 rounded-xl border border-[#DCE8E0] hover:bg-[#F4FAF6] text-sm font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Gamepad2 className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                Test drive
              </button>
              <button
                type="button"
                onClick={() => void runAction(() => api.sendCommand('stop'))}
                className="min-h-[44px] px-3 rounded-xl border border-[#DCE8E0] hover:bg-[#F4FAF6] text-sm font-semibold"
              >
                Stop
              </button>
              <button
                type="button"
                onClick={() => void runAction(() => api.sendCommand('estop'))}
                className="min-h-[44px] px-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                <OctagonAlert className="w-4 h-4" aria-hidden="true" />
                EMERGENCY STOP
              </button>
              <button
                type="button"
                onClick={() => void runAction(() => api.sendCommand('clear_estop'))}
                className="min-h-[44px] px-3 rounded-xl border border-[#0B5D33] text-[#0B5D33] hover:bg-[#F4FAF6] text-sm font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Clear E-stop
              </button>
            </div>
          </div>
        </div>

        {/* Settings + Event Log */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 kd-card p-5 space-y-4">
            <h2 className="text-lg font-bold text-[#0B5D33]">Live demo settings</h2>
            {settings && (
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="set-turn-min" className="block text-xs text-[#55665B] mb-1">
                      Turn length (1–10 min)
                    </label>
                    <input
                      id="set-turn-min"
                      type="number"
                      min={1}
                      max={10}
                      value={settings.turn_minutes}
                      onChange={(e) =>
                        void updateSetting({ turn_minutes: Number(e.target.value) || 3 })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8E0] px-3 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-max-mps" className="block text-xs text-[#55665B] mb-1">
                      Speed cap (0.05–0.30 m/s)
                    </label>
                    <input
                      id="set-max-mps"
                      type="number"
                      step={0.05}
                      min={0.05}
                      max={0.3}
                      value={settings.test_drive_max_mps}
                      onChange={(e) =>
                        void updateSetting({ test_drive_max_mps: Number(e.target.value) || 0.2 })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8E0] px-3 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-max-rad" className="block text-xs text-[#55665B] mb-1">
                      Turn cap (0.2–1.2 rad/s)
                    </label>
                    <input
                      id="set-max-rad"
                      type="number"
                      step={0.1}
                      min={0.2}
                      max={1.2}
                      value={settings.test_drive_max_rad_s}
                      onChange={(e) =>
                        void updateSetting({ test_drive_max_rad_s: Number(e.target.value) || 0.8 })
                      }
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8E0] px-3 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { key: 'open_for_requests' as const, label: 'Open for requests' },
                    { key: 'auto_admit_next' as const, label: 'Auto-admit next' },
                    { key: 'allow_deploy' as const, label: 'Allow Deploy' },
                    { key: 'allow_test_drive' as const, label: 'Allow Test drive' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="min-h-[44px] flex items-center justify-between gap-3 rounded-xl border border-[#DCE8E0] px-3.5 cursor-pointer hover:bg-[#F4FAF6]"
                    >
                      <span className="font-medium text-[#0B1A10]">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={settings[item.key]}
                        onChange={(e) => void updateSetting({ [item.key]: e.target.checked })}
                        className="w-4 h-4 accent-[#16A34A]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 kd-card p-5 space-y-3">
            <h2 className="text-lg font-bold text-[#0B5D33]">Event log (last 30)</h2>
            <div className="max-h-64 overflow-y-auto divide-y divide-[#DCE8E0]">
              {(data?.events ?? []).length === 0 ? (
                <p className="text-sm text-[#55665B]">No robot events logged yet.</p>
              ) : (
                (data?.events ?? []).map((ev) => (
                  <div key={ev.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <span
                        className={`font-mono uppercase font-bold mr-2 ${
                          ev.level === 'error'
                            ? 'text-[#DC2626]'
                            : ev.level === 'warn'
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }`}
                      >
                        [{ev.level}]
                      </span>
                      <span className="text-[#0B1A10]">{ev.message}</span>
                    </div>
                    <span className="font-mono text-[#55665B] shrink-0 tabular-nums">
                      {formatShortTime(ev.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Users Table */}
        <div className="kd-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#0B5D33]">Audience queue & users</h2>
            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-[#55665B] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, status…"
                aria-label="Search users"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#DCE8E0] text-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-[#DCE8E0] text-xs font-mono uppercase text-[#55665B]">
                <tr>
                  <th className="py-2.5 pr-4">Name</th>
                  <th className="py-2.5 pr-4">Email</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Queued</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE8E0]">
                {filteredProfiles.map((p) => (
                  <tr key={p.user_id} className="hover:bg-[#F4FAF6]/60">
                    <td className="py-3 pr-4 font-semibold text-[#0B1A10]">
                      {p.display_name || 'Guest'}
                    </td>
                    <td className="py-3 pr-4 text-[#55665B]">{p.email}</td>
                    <td className="py-3 pr-4">
                      <ProfileStatusBadge status={p.status} />
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-[#55665B] tabular-nums">
                      {p.queued_at ? formatShortTime(p.queued_at) : '–'}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {p.status !== 'removed' && p.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => void runAction(() => api.admitUser(p.user_id))}
                            className="min-h-[40px] px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold"
                          >
                            Admit
                          </button>
                        )}
                        {p.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void runAction(() => api.adminEndTurn())}
                            className="min-h-[40px] px-3 rounded-lg bg-[#0B1A10] text-white text-xs font-semibold"
                          >
                            End turn
                          </button>
                        )}
                        {p.status === 'removed' ? (
                          <button
                            type="button"
                            onClick={() => void runAction(() => api.restoreUser(p.user_id))}
                            className="min-h-[40px] px-3 rounded-lg border border-[#DCE8E0] hover:bg-[#F4FAF6] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void runAction(() => api.removeUser(p.user_id))}
                            className="min-h-[40px] px-3 rounded-lg border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                            Remove
                          </button>
                        )}
                        {p.user_id !== user.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(p)}
                            aria-label={`Delete ${p.display_name || p.email} permanently`}
                            className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE8E0] text-[#55665B] hover:text-[#DC2626] inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
