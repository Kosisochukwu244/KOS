import { useState } from 'react';
import type { ScoutStatus } from '../lib/types';
import { formatShortTime } from '../lib/robotStatus';

interface ScoutImageProps {
  src: string | null | undefined;
  alt: string;
  captureId: string;
  capturedAt?: string;
  confidence?: number | null;
  status?: ScoutStatus;
  className?: string;
  compact?: boolean;
}

export function NeutralLeafFallback({
  status,
  captureId,
}: {
  status?: ScoutStatus;
  captureId?: string;
}) {
  const accent =
    status === 'diseased'
      ? '#DC2626'
      : status === 'caution'
        ? '#F59E0B'
        : status === 'not_target'
          ? '#94A3B8'
          : '#16A34A';

  return (
    <div className="w-full h-full bg-[#F4FAF6] flex flex-col items-center justify-center p-4 text-center select-none">
      <svg
        viewBox="0 0 120 120"
        className="w-20 h-20 mb-2"
        aria-hidden="true"
      >
        <rect x="8" y="8" width="104" height="104" rx="14" fill="#FFFFFF" stroke="#DCE8E0" />
        <path
          d="M60 92 C60 92 60 54 60 36"
          stroke="#0B5D33"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M60 44 C78 30 92 38 88 58 C84 74 66 74 60 66 Z"
          fill="#DCFCE7"
          stroke={accent}
          strokeWidth="2.2"
        />
        <path
          d="M60 54 C42 40 28 48 32 68 C36 82 54 80 60 72 Z"
          fill="#ECFDF5"
          stroke="#16A34A"
          strokeWidth="2.2"
        />
        <circle cx="74" cy="52" r="4" fill={accent} opacity="0.85" />
      </svg>
      <span className="font-mono text-[11px] uppercase tracking-wider text-[#55665B]">
        {captureId ? `Frame ${captureId}` : 'No camera image stored'}
      </span>
    </div>
  );
}

export function ScoutImage({
  src,
  alt,
  captureId,
  capturedAt,
  confidence,
  status,
  className = 'aspect-[4/3]',
  compact = false,
}: ScoutImageProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;
  const confLabel = confidence != null ? `${Math.round(confidence * 100)}%` : '–';

  return (
    <div
      className={`hud-corners relative overflow-hidden rounded-xl border border-[#DCE8E0] bg-[#F4FAF6] ${className}`}
    >
      {showImage ? (
        <img
          src={src!}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <NeutralLeafFallback status={status} captureId={captureId} />
      )}

      <div
        className={`absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-[#0B1A10]/80 text-white px-3 ${
          compact ? 'py-1.5 text-[11px]' : 'py-2 text-xs'
        } font-mono tabular-nums`}
      >
        <span className="truncate">{captureId}</span>
        <span className="shrink-0 text-[#84CC16]">
          {capturedAt ? `${formatShortTime(capturedAt)} · ${confLabel}` : confLabel}
        </span>
      </div>
    </div>
  );
}
