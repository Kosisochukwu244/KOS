import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Radio,
  ShieldAlert,
  WifiOff,
  Clock,
} from 'lucide-react';
import type { ProfileStatus, RobotLiveStatus, ScoutStatus } from '../lib/types';

export function CropStatusBadge({ status }: { status: ScoutStatus }) {
  if (status === 'healthy') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] px-2.5 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Healthy
      </span>
    );
  }
  if (status === 'diseased') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA] px-2.5 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
        Diseased
      </span>
    );
  }
  if (status === 'caution') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] px-2.5 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        Caution
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1] px-2.5 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      Not a tomato
    </span>
  );
}

export function RobotLiveBadge({ status }: { status: RobotLiveStatus }) {
  if (status === 'LIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B1A10] text-white px-3 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
        <span className="w-2 h-2 rounded-full bg-[#84CC16] animate-live-dot" aria-hidden="true" />
        <Radio className="w-3.5 h-3.5 text-[#84CC16]" aria-hidden="true" />
        LIVE
      </span>
    );
  }
  if (status === 'IDLE') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] px-3 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
        IDLE
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1] px-3 py-1 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0">
      <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
      OFFLINE
    </span>
  );
}

export function ProfileStatusBadge({ status }: { status: ProfileStatus }) {
  const styles: Record<ProfileStatus, string> = {
    new: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
    waiting: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    active: 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]',
    done: 'bg-[#F4FAF6] text-[#0B5D33] border-[#DCE8E0]',
    removed: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs uppercase font-semibold whitespace-nowrap shrink-0 ${styles[status]}`}
    >
      {status}
    </span>
  );
}
