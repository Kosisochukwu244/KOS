import { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, OctagonAlert, LogOut, Gauge } from 'lucide-react';
import { api } from '../lib/api';
import type { DemoSettings, RobotState } from '../lib/types';

interface DrivingPadProps {
  robotState: RobotState;
  settings: DemoSettings;
  turnEndsAt: string | null;
  onExit: () => void;
  onEstop: () => void;
}

export function DrivingPad({
  robotState,
  settings,
  turnEndsAt,
  onExit,
  onEstop,
}: DrivingPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const intentRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const lastInputMsRef = useRef<number>(Date.now());
  const exitedRef = useRef(false);

  const [stickPos, setStickPos] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [intentDisplay, setIntentDisplay] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [countdownText, setCountdownText] = useState<string>('');
  const [gamepadConnected, setGamepadConnected] = useState(false);

  const sendVector = useCallback(async (x: number, z: number, keepalive: boolean = false) => {
    const start = performance.now();
    try {
      const res = await api.sendDriveIntent(x, z, keepalive);
      if (res.ok) {
        setLatencyMs(Math.round(performance.now() - start));
      }
    } catch {
      // Network glitches fall back to robot's 600ms dead-man lease
    }
  }, []);

  const zeroOut = useCallback(
    (keepalive: boolean = false) => {
      intentRef.current = { x: 0, z: 0 };
      setStickPos({ dx: 0, dy: 0 });
      setIntentDisplay({ x: 0, z: 0 });
      void sendVector(0, 0, keepalive);
    },
    [sendVector],
  );

  const triggerExit = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    zeroOut(true);
    onExit();
  }, [onExit, zeroOut]);

  // Turn countdown timer
  useEffect(() => {
    if (!turnEndsAt) {
      setCountdownText('Admin session');
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((Date.parse(turnEndsAt) - Date.now()) / 1000));
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setCountdownText(`${m}:${String(s).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [turnEndsAt]);

  // 200ms drive loop while input is non-zero + 30s inactivity auto-exit + Gamepad polling
  useEffect(() => {
    const interval = setInterval(() => {
      // Check Gamepad API
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads();
        const activePad = pads.find((p) => p && p.connected);
        setGamepadConnected(Boolean(activePad));
        if (activePad && pointerIdRef.current === null && keysRef.current.size === 0) {
          const rawForward = -(activePad.axes[1] ?? 0);
          const rawTurn = -(activePad.axes[0] ?? 0);
          const x = Math.abs(rawForward) < 0.15 ? 0 : Math.max(-1, Math.min(1, rawForward));
          const z = Math.abs(rawTurn) < 0.15 ? 0 : Math.max(-1, Math.min(1, rawTurn));
          if (x !== 0 || z !== 0) {
            lastInputMsRef.current = Date.now();
          }
          intentRef.current = { x, z };
          setIntentDisplay({ x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) });
          setStickPos({ dx: -z * 48, dy: -x * 48 });
        }
      }

      const cur = intentRef.current;
      if (cur.x !== 0 || cur.z !== 0) {
        lastInputMsRef.current = Date.now();
        void sendVector(cur.x, cur.z);
      } else if (Date.now() - lastInputMsRef.current > 30_000) {
        triggerExit();
      }
    }, 200);

    return () => clearInterval(interval);
  }, [sendVector, triggerExit]);

  // Safety listeners: blur, visibilitychange, pagehide
  useEffect(() => {
    const handleBlur = () => zeroOut(true);
    const handleVis = () => {
      if (document.visibilityState === 'hidden') zeroOut(true);
    };
    const handlePageHide = () => zeroOut(true);

    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('pagehide', handlePageHide);
      if (!exitedRef.current) {
        zeroOut(true);
      }
    };
  }, [zeroOut]);

  // Keyboard WASD / Arrows
  useEffect(() => {
    const updateFromKeys = () => {
      const k = keysRef.current;
      let x = 0;
      let z = 0;
      if (k.has('w') || k.has('arrowup')) x += 1;
      if (k.has('s') || k.has('arrowdown')) x -= 1;
      if (k.has('a') || k.has('arrowleft')) z += 1;
      if (k.has('d') || k.has('arrowright')) z -= 1;

      const prev = intentRef.current;
      intentRef.current = { x, z };
      setIntentDisplay({ x, z });
      setStickPos({ dx: -z * 48, dy: -x * 48 });

      if (x !== 0 || z !== 0) {
        lastInputMsRef.current = Date.now();
        void sendVector(x, z);
      } else if (prev.x !== 0 || prev.z !== 0) {
        void sendVector(0, 0);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lower)) {
        e.preventDefault();
        if (!keysRef.current.has(lower)) {
          keysRef.current.add(lower);
          updateFromKeys();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase();
      if (keysRef.current.has(lower)) {
        keysRef.current.delete(lower);
        updateFromKeys();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [sendVector]);

  const updatePointerStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = Math.min(rect.width, rect.height) * 0.38;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    const normForward = -dy / maxRadius; // up = +1
    const normTurn = -dx / maxRadius; // left = +1
    const x = Math.abs(normForward) < 0.15 ? 0 : Number(normForward.toFixed(2));
    const z = Math.abs(normTurn) < 0.15 ? 0 : Number(normTurn.toFixed(2));

    lastInputMsRef.current = Date.now();
    intentRef.current = { x, z };
    setStickPos({ dx, dy });
    setIntentDisplay({ x, z });
  };

  const isGoodLatency = latencyMs == null || latencyMs < 600;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1A10] text-white flex flex-col justify-between p-4 sm:p-6 select-none"
      role="dialog"
      aria-label="Manual Test Drive Pad"
    >
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#16A34A] px-3 py-1 font-mono text-xs font-bold uppercase">
            <span className="w-2 h-2 rounded-full bg-[#84CC16] animate-live-dot" />
            {robotState}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 font-mono text-xs tabular-nums">
            <Gauge className="w-3.5 h-3.5 text-[#84CC16]" aria-hidden="true" />
            Max {settings.test_drive_max_mps.toFixed(2)} m/s · {settings.test_drive_max_rad_s.toFixed(1)} rad/s
          </span>
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-xs uppercase font-semibold ${
              isGoodLatency
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#FEE2E2] text-[#B91C1C]'
            }`}
          >
            {latencyMs == null ? 'Link ready' : `${isGoodLatency ? 'Good' : 'Laggy'} · ${latencyMs} ms`}
          </span>
          {gamepadConnected && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 font-mono text-xs">
              <Gamepad2 className="w-3.5 h-3.5 text-[#84CC16]" aria-hidden="true" />
              Gamepad
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-sm tabular-nums text-[#84CC16]">{countdownText}</span>
          <button
            type="button"
            onClick={triggerExit}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-semibold hover:bg-white/20 transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Exit test drive
          </button>
        </div>
      </div>

      {/* Center Joystick + Telemetry */}
      <div className="flex-1 flex flex-col md:flex-row items-center justify-center gap-8 py-4">
        <div
          ref={padRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pointerIdRef.current = e.pointerId;
            updatePointerStick(e.clientX, e.clientY);
            void sendVector(intentRef.current.x, intentRef.current.z);
          }}
          onPointerMove={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            updatePointerStick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            pointerIdRef.current = null;
            zeroOut(false);
          }}
          onPointerCancel={() => {
            pointerIdRef.current = null;
            zeroOut(true);
          }}
          style={{ touchAction: 'none' }}
          className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-full border-2 border-[#84CC16]/50 bg-[#132A1B] flex items-center justify-center cursor-grab active:cursor-grabbing shadow-inner"
          aria-label="Virtual driving joystick"
        >
          {/* Crosshairs */}
          <div className="absolute inset-x-6 h-px bg-white/15 pointer-events-none" />
          <div className="absolute inset-y-6 w-px bg-white/15 pointer-events-none" />
          <span className="absolute top-3 font-mono text-[11px] uppercase text-white/60 pointer-events-none">
            Forward
          </span>
          <span className="absolute bottom-3 font-mono text-[11px] uppercase text-white/60 pointer-events-none">
            Reverse
          </span>
          <span className="absolute left-3 font-mono text-[11px] uppercase text-white/60 pointer-events-none">
            Left
          </span>
          <span className="absolute right-3 font-mono text-[11px] uppercase text-white/60 pointer-events-none">
            Right
          </span>

          {/* Stick Knob */}
          <div
            style={{
              transform: `translate3d(${stickPos.dx}px, ${stickPos.dy}px, 0)`,
            }}
            className="w-20 h-20 rounded-full bg-[#16A34A] border-4 border-[#84CC16] shadow-lg flex items-center justify-center pointer-events-none transition-transform duration-75"
          >
            <div className="w-4 h-4 rounded-full bg-white/90" />
          </div>
        </div>

        <div className="flex flex-col items-center md:items-start gap-4 max-w-xs w-full">
          <div className="w-full rounded-2xl border border-white/15 bg-white/5 p-4 font-mono text-sm tabular-nums space-y-2">
            <div className="flex justify-between">
              <span className="text-white/60">Forward intent (x)</span>
              <span className="text-[#84CC16] font-bold">{intentDisplay.x.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/60">Turn intent (z)</span>
              <span className="text-[#84CC16] font-bold">{intentDisplay.z.toFixed(2)}</span>
            </div>
            <p className="text-xs text-white/65 pt-1 font-sans">
              Drag the stick, use WASD / Arrow keys, or connect a gamepad. Release halts within 600 ms.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              zeroOut(true);
              onEstop();
            }}
            className="w-full min-h-[64px] rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-display text-lg font-bold tracking-wide inline-flex items-center justify-center gap-3 shadow-lg transition-colors"
          >
            <OctagonAlert className="w-6 h-6" aria-hidden="true" />
            EMERGENCY STOP
          </button>
        </div>
      </div>

      {/* Footer note */}
      <p className="text-center text-xs text-white/60 font-mono">
        Dead-man lease active (600 ms) · Auto-exits after 30 s idle · Keep people clear of Kdroid
      </p>
    </div>
  );
}
