import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileDown, Navigation, Radar, RotateCw, ShieldAlert } from 'lucide-react';
import type { ScoutRecord } from '../lib/types';

function useScrollProgress(containerRef: React.RefObject<HTMLDivElement | null>): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const totalScrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const scrolled = Math.max(0, Math.min(totalScrollable, -rect.top));
      const p = Math.max(0, Math.min(1, scrolled / totalScrollable));
      setProgress(p);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [containerRef]);

  return progress;
}

const STEPS = [
  {
    num: '01',
    title: 'Tap Deploy Kdroid',
    body: 'Audience or presenter starts an autodrive pass. Robot heartbeat locks LIVE and wheels engage.',
  },
  {
    num: '02',
    title: 'Navigate the row autonomously',
    body: 'Kdroid rolls smoothly along the tomato bed edge, tracking distance and run sequence.',
  },
  {
    num: '03',
    title: 'Stop and scan for a crop',
    body: 'At each interval the UGV pauses and sweeps its camera across the canopy height.',
  },
  {
    num: '04',
    title: 'No crop in view → turn and continue',
    body: 'Empty gap or bare soil? Kdroid pivots around the bed marker and resumes scouting without wasted uploads.',
  },
  {
    num: '05',
    title: 'Crop detected → capture in HUD frame',
    body: 'Tomato leaves or fruit detected. High-res frame snaps directly into a timestamped HUD box.',
  },
  {
    num: '06',
    title: 'Vision-language diagnosis arrives',
    body: 'Status, probable disease, ripeness, confidence score, and field note stream straight to the screen.',
  },
  {
    num: '07',
    title: 'Flagged in Needs Attention & exportable',
    body: 'Diseased plants queue for action with IPM guidance and a one-click field PDF report.',
  },
];

function InlineTomatoCaptureSvg() {
  return (
    <svg viewBox="0 0 240 160" className="w-full h-full bg-[#E8F5EC]" aria-label="Tomato plant capture">
      <rect width="240" height="160" fill="#EDF7F0" />
      <path d="M120 148 L120 52" stroke="#0B5D33" strokeWidth="5" strokeLinecap="round" />
      <path d="M120 96 C92 78 66 86 72 108 C78 126 106 120 120 108 Z" fill="#16A34A" opacity="0.88" />
      <path d="M120 74 C148 56 176 66 168 90 C162 108 134 100 120 88 Z" fill="#15803D" opacity="0.92" />
      <circle cx="96" cy="70" r="17" fill="#DC2626" />
      <circle cx="91" cy="64" r="4" fill="#FCA5A5" opacity="0.7" />
      <circle cx="144" cy="112" r="19" fill="#EA580C" />
      <circle cx="139" cy="105" r="4.5" fill="#FDBA74" opacity="0.7" />
      {/* Early blight visual spot marker */}
      <circle cx="150" cy="80" r="5" fill="#78350F" stroke="#F59E0B" strokeWidth="1.5" />
    </svg>
  );
}

function PhoneScreen({
  stepIndex,
  progress,
  sampleCapture,
}: {
  stepIndex: number;
  progress: number;
  sampleCapture: ScoutRecord | null;
}) {
  const pathRef = useRef<SVGPathElement | null>(null);
  const [dotPos, setDotPos] = useState<{ x: number; y: number }>({ x: 24, y: 112 });

  useEffect(() => {
    const pathEl = pathRef.current;
    if (!pathEl) return;
    const len = pathEl.getTotalLength();
    // Travel along path primarily across steps 2-4
    const pathP = Math.max(0, Math.min(1, (progress - 0.12) / 0.55));
    const pt = pathEl.getPointAtLength(pathP * len);
    setDotPos({ x: pt.x, y: pt.y });
  }, [progress]);

  const isLive = stepIndex >= 0;
  const showPath = stepIndex >= 1;
  const showScan = stepIndex === 2;
  const showTurnBadge = stepIndex === 3;
  const showCapture = stepIndex >= 4;
  const showDiagnosis = stepIndex >= 5;
  const showNeedsAttention = stepIndex >= 6;

  return (
    <div className="w-[290px] sm:w-[310px] rounded-[36px] border-[6px] border-[#0B1A10] bg-white shadow-xl overflow-hidden mx-auto">
      {/* Generic speaker notch */}
      <div className="bg-[#0B1A10] h-6 flex items-center justify-center">
        <div className="w-16 h-1.5 rounded-full bg-white/25" />
      </div>

      {/* Mini App Header */}
      <div className="px-4 py-2.5 border-b border-[#DCE8E0] flex items-center justify-between bg-[#F4FAF6]">
        <span className="font-display font-bold text-sm text-[#0B5D33]">Kdroid Live</span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
            isLive ? 'bg-[#0B1A10] text-white' : 'bg-[#E2E8F0] text-[#475569]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isLive ? 'bg-[#84CC16] animate-live-dot' : 'bg-[#94A3B8]'
            }`}
          />
          {isLive ? 'LIVE' : 'OFFLINE'}
        </span>
      </div>

      {/* Phone Body */}
      <div className="p-3.5 space-y-3 min-h-[385px] bg-white flex flex-col justify-between">
        {/* Step 1 button */}
        <div className="flex items-center justify-between gap-2">
          <div
            className={`flex-1 rounded-xl px-3 py-2 font-display text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              stepIndex === 0
                ? 'bg-[#16A34A] text-white ring-2 ring-[#84CC16]'
                : 'bg-[#F4FAF6] text-[#0B5D33] border border-[#DCE8E0]'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
            {stepIndex === 0 ? 'Deploying Kdroid…' : 'Deploy Kdroid'}
          </div>
          <span className="font-mono text-[10px] uppercase px-2 py-1 rounded bg-[#F4FAF6] border border-[#DCE8E0] text-[#0B5D33]">
            {stepIndex === 1
              ? 'DRIVING'
              : stepIndex === 2
                ? 'CHECKING'
                : stepIndex === 3
                  ? 'TURNING'
                  : stepIndex === 4
                    ? 'CAPTURING'
                    : stepIndex >= 5
                      ? 'ANALYSING'
                      : 'IDLE'}
          </span>
        </div>

        {/* SVG Field Path & Scan Sweep */}
        {showPath && (
          <div className="relative rounded-xl border border-[#DCE8E0] bg-[#F4FAF6] p-2 overflow-hidden">
            <svg viewBox="0 0 240 128" className="w-full h-24">
              {/* Row lines */}
              <line x1="16" y1="26" x2="224" y2="26" stroke="#DCE8E0" strokeWidth="6" strokeLinecap="round" />
              <line x1="16" y1="64" x2="224" y2="64" stroke="#DCE8E0" strokeWidth="6" strokeLinecap="round" />
              <line x1="16" y1="102" x2="224" y2="102" stroke="#DCE8E0" strokeWidth="6" strokeLinecap="round" />

              <path
                ref={pathRef}
                d="M 24 108 L 200 108 Q 222 108 222 86 L 222 64 Q 222 42 200 42 L 42 42"
                fill="none"
                stroke="#16A34A"
                strokeWidth="2.5"
                strokeDasharray="5 4"
              />
              {/* Robot marker */}
              <circle cx={dotPos.x} cy={dotPos.y} r="7" fill="#0B1A10" stroke="#84CC16" strokeWidth="2.5" />
            </svg>

            {showScan && (
              <div className="absolute inset-0 bg-[#16A34A]/10 flex items-center justify-center pointer-events-none">
                <div className="absolute inset-x-0 h-5 bg-gradient-to-b from-transparent via-[#84CC16]/40 to-transparent animate-scan-sweep" />
                <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 font-mono text-[10px] font-bold text-[#0B5D33] border border-[#DCE8E0]">
                  <Radar className="w-3 h-3 text-[#16A34A]" aria-hidden="true" />
                  Checking canopy…
                </span>
              </div>
            )}

            {showTurnBadge && (
              <div className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] px-2.5 py-0.5 font-mono text-[10px] font-bold">
                <RotateCw className="w-3 h-3" aria-hidden="true" />
                No crop → Turning
              </div>
            )}
          </div>
        )}

        {/* Capture + Diagnosis Card */}
        {showCapture && (
          <div className="rounded-xl border border-[#DCE8E0] overflow-hidden bg-white">
            <div className="hud-corners relative h-28 bg-[#F4FAF6]">
              {sampleCapture?.image_url ? (
                <img
                  src={sampleCapture.image_url}
                  alt="Real Kdroid tomato capture"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <InlineTomatoCaptureSvg />
              )}
              <div className="absolute inset-x-0 bottom-0 bg-[#0B1A10]/80 text-white px-2.5 py-1 flex justify-between font-mono text-[10px]">
                <span>{sampleCapture?.capture_id || 'kd-run-04'}</span>
                <span className="text-[#84CC16]">
                  {sampleCapture?.confidence != null
                    ? `${Math.round(sampleCapture.confidence * 100)}%`
                    : '89%'}
                </span>
              </div>
            </div>

            {showDiagnosis && (
              <div className="p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                    <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                    {sampleCapture?.status === 'healthy' ? 'Healthy' : 'Diseased'}
                  </span>
                  <span className="font-mono text-[10px] text-[#55665B]">
                    Ripeness: {sampleCapture?.ripeness || 'turning'}
                  </span>
                </div>
                <p className="text-xs font-bold text-[#0B1A10]">
                  {sampleCapture?.disease_guess || 'Early Blight'}
                </p>
                <p className="text-[11px] text-[#55665B] leading-snug line-clamp-2">
                  {sampleCapture?.note || 'Concentric brown target spots spotted on lower leaflet.'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Step 7: Needs attention + Download Report */}
        {showNeedsAttention ? (
          <div className="rounded-xl bg-[#F4FAF6] border border-[#16A34A]/40 p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0B5D33]">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
              <span>Queued in Needs Attention</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] text-white px-2.5 py-1.5 font-mono text-[10px] font-bold animate-live-dot whitespace-nowrap">
              <FileDown className="w-3 h-3" aria-hidden="true" />
              Report
            </span>
          </div>
        ) : (
          <p className="text-center font-mono text-[10px] text-[#55665B]">
            Step {stepIndex + 1} of 7 · Scroll to advance
          </p>
        )}
      </div>
    </div>
  );
}

export function StickyPhoneStory({ sampleCapture }: { sampleCapture: ScoutRecord | null }) {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const progress = useScrollProgress(sectionRef);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const stepIndex = Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));

  if (reducedMotion) {
    return (
      <section className="py-16 bg-[#F4FAF6] border-y border-[#DCE8E0]" id="how-autodrive-works">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="max-w-2xl">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#0B5D33]">
              Watch an autonomous scouting pass step by step
            </h2>
            <p className="mt-2 text-[#55665B]">
              Simulated walkthrough using a real Kdroid capture.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STEPS.map((s) => (
              <div key={s.num} className="kd-card p-5 space-y-2">
                <span className="font-mono text-xs font-bold text-[#15803D]">{s.num}</span>
                <h3 className="text-lg font-bold text-[#0B1A10]">{s.title}</h3>
                <p className="text-sm text-[#55665B]">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      id="live-demo"
      className="relative bg-[#F4FAF6] border-y border-[#DCE8E0] min-h-[400vh] lg:min-h-[480vh]"
    >
      <div className="sticky top-16 min-h-[calc(100vh-4rem)] flex items-center py-6 lg:py-10">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Phone on top on mobile (sticky top 55% feel), right on desktop */}
          <div className="lg:col-span-6 lg:order-2 flex flex-col items-center">
            <PhoneScreen
              stepIndex={stepIndex}
              progress={progress}
              sampleCapture={sampleCapture}
            />
            <p className="mt-3 text-center font-mono text-xs text-[#55665B]">
              Simulated walkthrough using a real Kdroid capture
            </p>
          </div>

          {/* Captions on left on desktop, below on mobile */}
          <div className="lg:col-span-6 lg:order-1 space-y-4">
            <div className="space-y-1">
              <p className="font-mono text-xs uppercase tracking-wider text-[#15803D] font-semibold">
                Autodrive Sequence · Step {stepIndex + 1} / {STEPS.length}
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold text-[#0B5D33]">
                From field row to actionable diagnosis
              </h2>
            </div>

            {/* Active step card + step list */}
            <div className="space-y-2.5">
              {STEPS.map((step, idx) => {
                const active = idx === stepIndex;
                return (
                  <div
                    key={step.num}
                    className={`rounded-2xl border p-3.5 sm:p-4 transition-all duration-150 ${
                      active
                        ? 'bg-white border-[#16A34A] shadow-sm'
                        : 'bg-white/55 border-[#DCE8E0] opacity-65'
                    } ${!active ? 'hidden lg:block' : 'block'}`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                          active
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-[#DCE8E0] text-[#55665B]'
                        }`}
                      >
                        {step.num}
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-[#0B1A10]">{step.title}</h3>
                        <p className="text-sm text-[#55665B] mt-0.5">{step.body}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
