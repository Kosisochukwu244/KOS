import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { DashboardShell } from '../components/DashboardShell';
import { CropStatusBadge } from '../components/StatusBadge';
import { formatRecordLocation } from '../lib/robotStatus';
import type { Farm, ScoutRecord, ScoutStatus, SessionUser } from '../lib/types';

const STATUS_DOT: Record<ScoutStatus, string> = {
  healthy: 'bg-[#16A34A] border-[#15803D]',
  diseased: 'bg-[#DC2626] border-[#991B1B]',
  caution: 'bg-[#F59E0B] border-[#B45309]',
  not_target: 'bg-[#94A3B8] border-[#475569]',
};

export function FieldMapPage({ user }: { user: SessionUser }) {
  const [farm, setFarm] = useState<Farm | null>(null);
  const [records, setRecords] = useState<ScoutRecord[]>([]);
  const [selected, setSelected] = useState<ScoutRecord | null>(null);

  useEffect(() => {
    api
      .getOverview()
      .then((d) => {
        setFarm(d.farm);
        setRecords(d.records);
        setSelected(d.records[0] ?? null);
      })
      .catch(() => undefined);
  }, []);

  const rows = farm?.rows_count ?? 6;
  const cols = farm?.plants_per_row ?? 10;

  const gridMap = new Map<string, ScoutRecord>();
  const timelineRecords: ScoutRecord[] = [];

  for (const r of records) {
    if (r.row_number != null && r.plant_index != null) {
      const key = `${r.row_number}-${r.plant_index}`;
      if (!gridMap.has(key)) gridMap.set(key, r);
    } else {
      timelineRecords.push(r);
    }
  }

  // Order timeline captures by seq / time ascending
  timelineRecords.sort((a, b) => {
    if (a.scout_run_id === b.scout_run_id && a.seq != null && b.seq != null) {
      return a.seq - b.seq;
    }
    return Date.parse(a.captured_at) - Date.parse(b.captured_at);
  });

  return (
    <DashboardShell
      user={user}
      title="Field Map"
      subtitle="Row-by-plant grid and continuous autonomous scout run timeline"
    >
      <div className="space-y-6">
        {/* Legend */}
        <div className="kd-card p-4 flex flex-wrap items-center gap-5 text-xs font-mono uppercase">
          <span className="inline-flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-[#16A34A]" /> Healthy
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-[#DC2626]" /> Diseased
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-[#F59E0B]" /> Caution
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-[#94A3B8]" /> Not a tomato
          </span>
        </div>

        {/* Scout Run Timeline Strip for records with no grid position */}
        <div className="kd-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#0B5D33]">Scout run timeline</h2>
              <p className="text-xs text-[#55665B]">
                Robot-driven captures without fixed row/plant coordinates, ordered by sequence and time.
              </p>
            </div>
            <span className="font-mono text-xs text-[#55665B] tabular-nums">
              {timelineRecords.length} captures
            </span>
          </div>

          {timelineRecords.length === 0 ? (
            <p className="text-sm text-[#55665B]">
              No run-timeline captures yet. Deploy Kdroid or run Check my crop health to stream points here.
            </p>
          ) : (
            <div className="flex items-center gap-3 overflow-x-auto pb-2">
              {timelineRecords.map((rec) => {
                const loc = formatRecordLocation(rec);
                const isSelected = selected?.id === rec.id;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelected(rec)}
                    className={`shrink-0 min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                      isSelected
                        ? 'border-[#0B5D33] bg-[#F4FAF6]'
                        : 'border-[#DCE8E0] bg-white hover:bg-[#F4FAF6]'
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded-full border shrink-0 ${STATUS_DOT[rec.status]}`} />
                    <div>
                      <p className="font-mono text-xs font-bold text-[#0B1A10] whitespace-nowrap">
                        {loc.primary}
                      </p>
                      <p className="font-mono text-[11px] text-[#55665B] whitespace-nowrap">
                        {loc.secondary}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Grid Map + Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 kd-card p-5 overflow-x-auto">
            <h2 className="text-lg font-bold text-[#0B5D33] mb-4">
              {farm?.name ?? 'Plot Grid'} ({rows} rows × {cols} plants)
            </h2>
            <div className="space-y-2.5 min-w-[540px]">
              {Array.from({ length: rows }, (_, rIdx) => {
                const rowNum = rIdx + 1;
                return (
                  <div key={rowNum} className="flex items-center gap-2">
                    <span className="w-14 font-mono text-xs text-[#55665B] shrink-0">
                      Row {rowNum}
                    </span>
                    <div className="grid grid-cols-10 gap-2 flex-1">
                      {Array.from({ length: cols }, (_, cIdx) => {
                        const plantNum = cIdx + 1;
                        const rec = gridMap.get(`${rowNum}-${plantNum}`);
                        const isSelected = rec && selected?.id === rec.id;
                        return (
                          <button
                            key={plantNum}
                            type="button"
                            disabled={!rec}
                            onClick={() => rec && setSelected(rec)}
                            title={
                              rec
                                ? `Row ${rowNum} Plant ${plantNum}: ${rec.status}`
                                : `Row ${rowNum} Plant ${plantNum}: No capture`
                            }
                            aria-label={
                              rec
                                ? `Row ${rowNum} Plant ${plantNum} ${rec.status}`
                                : `Row ${rowNum} Plant ${plantNum} empty`
                            }
                            className={`min-h-[44px] rounded-xl border flex items-center justify-center font-mono text-xs transition-all ${
                              rec
                                ? `${STATUS_DOT[rec.status]} text-white font-bold ${
                                    isSelected ? 'ring-2 ring-[#0B1A10] ring-offset-2' : ''
                                  }`
                                : 'bg-[#F4FAF6] border-[#DCE8E0] text-[#94A3B8] cursor-default'
                            }`}
                          >
                            {plantNum}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Plant Inspector */}
          <div className="lg:col-span-4 kd-card p-5 space-y-3">
            <h2 className="text-lg font-bold text-[#0B5D33]">Selected spot</h2>
            {selected ? (
              <div className="space-y-3">
                <CropStatusBadge status={selected.status} />
                <div>
                  <p className="font-bold text-[#0B1A10]">
                    {selected.disease_guess ||
                      (selected.status === 'not_target' ? 'Not a tomato' : 'Healthy tomato')}
                  </p>
                  <p className="font-mono text-xs text-[#15803D] mt-0.5">
                    {formatRecordLocation(selected).primary} · {formatRecordLocation(selected).secondary}
                  </p>
                </div>
                {selected.note && <p className="text-sm text-[#55665B]">{selected.note}</p>}
                <Link
                  to={`/dashboard/plants/${selected.id}`}
                  className="min-h-[44px] w-full rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold inline-flex items-center justify-center"
                >
                  Open plant detail
                </Link>
              </div>
            ) : (
              <p className="text-sm text-[#55665B]">
                Select any coloured grid cell or timeline point to inspect its diagnosis.
              </p>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
