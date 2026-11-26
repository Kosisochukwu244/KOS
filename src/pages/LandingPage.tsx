import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  Compass,
  FileDown,
  MapPin,
  Navigation,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { api } from '../lib/api';
import { RobotLiveBadge } from '../components/StatusBadge';
import { StickyPhoneStory } from '../components/StickyPhoneStory';
import type { RobotWithStatus } from '../lib/api';
import type { ScoutRecord } from '../lib/types';

export function LandingPage() {
  const [robot, setRobot] = useState<(RobotWithStatus & { name: string }) | null>(null);
  const [results, setResults] = useState<{
    plantsScouted: number;
    captures: number;
    diseasedFound: number;
    runs: number;
    healthyRatePct: number;
  } | null>(null);
  const [sampleCapture, setSampleCapture] = useState<ScoutRecord | null>(null);

  useEffect(() => {
    api
      .getPublicSummary()
      .then((d) => {
        setRobot(d.robot);
        setResults(d.results);
        setSampleCapture(d.sampleCapture);
      })
      .catch(() => undefined);
  }, []);

  const features = [
    {
      title: 'Autodrive scouting',
      desc: 'Moves down tomato rows, stops to check foliage, turns when no crop is in view, and streams captures live.',
      icon: Navigation,
    },
    {
      title: 'Check my crop health',
      desc: 'Audience members or scouts snap a single plant on demand and receive a classified health card in seconds.',
      icon: Camera,
    },
    {
      title: 'AI recommendations',
      desc: 'Practical integrated pest management guidance with confidence notes and agronomist verification reminders.',
      icon: Sparkles,
    },
    {
      title: 'Field map',
      desc: 'Inspect row-by-row grid plots alongside continuous robot run timelines with distance markers.',
      icon: MapPin,
    },
    {
      title: 'One-click report',
      desc: 'Export clean CSV tables or printable PDF field summaries ready for agronomy review.',
      icon: FileDown,
    },
    {
      title: 'Works offline-first',
      desc: 'Local capture buffering on the Pi 5 syncs cleanly when field connectivity returns.',
      icon: WifiOff,
    },
  ];

  const steps = [
    { num: '01', label: 'Drive', desc: 'UGV Beast traverses bed rows at controlled speed.' },
    { num: '02', label: 'Check', desc: 'Stops at intervals to scan for tomato canopy.' },
    { num: '03', label: 'Classify', desc: 'Vision-language model assesses health, ripeness, and disease.' },
    { num: '04', label: 'Report', desc: 'Results sync to dashboard, stage view, and PDF report.' },
  ];

  return (
    <div className="min-h-screen bg-white text-[#0B1A10] flex flex-col">
      {/* (1) Utility Bar */}
      <div className="bg-[#0B1A10] text-white/90 text-xs font-mono">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-9 flex items-center justify-between gap-4">
          <span className="truncate">Autonomous Tomato Scouting · Waveshare UGV Beast + Pi 5</span>
          <div className="flex items-center gap-4 shrink-0">
            <Link to="/login" className="hover:text-[#84CC16] transition-colors whitespace-nowrap">
              Log in
            </Link>
            <span aria-hidden="true" className="text-white/30">·</span>
            <a
              href="https://github.com/Kosisochukwu244/Kdroid"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#84CC16] transition-colors whitespace-nowrap"
            >
              GitHub
            </a>
            <span aria-hidden="true" className="text-white/30">·</span>
            <a href="#about" className="hover:text-[#84CC16] transition-colors whitespace-nowrap">
              Contact
            </a>
          </div>
        </div>
      </div>

      {/* (2) Single-row 3-zone Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#DCE8E0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-xl font-bold tracking-tight text-[#0B5D33] whitespace-nowrap shrink-0"
          >
            Kdroid
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#0B1A10]" aria-label="Primary">
            <a href="#product" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Product
            </a>
            <a href="#how-it-works" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#live-demo" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Live demo
            </a>
            <a href="#results" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Results
            </a>
            <a href="#about" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              About
            </a>
          </nav>

          <div className="shrink-0">
            <Link
              to="/signup"
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Try Kdroid
            </Link>
          </div>
        </div>
      </header>

      {/* (3) Full-width Hero with Real Field Photo + Angled Hatch Bottom Edge */}
      <section className="relative overflow-hidden bg-[#0B1A10] text-white">
        <img
          src="/ugv_l3.jpg"
          alt="Kdroid autonomous ground robot scouting tomato crop rows in the field"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0B1A10]/90 via-[#0B5D33]/75 to-[#0B1A10]/45"
          aria-hidden="true"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-24 sm:pt-24 sm:pb-32">
          <div className="max-w-2xl space-y-6">
            {robot && (
              <div className="inline-flex items-center gap-3 rounded-full bg-white/10 backdrop-blur border border-white/20 px-3 py-1.5">
                <RobotLiveBadge status={robot.liveStatus} />
                <span className="font-mono text-xs text-white/90">
                  {robot.name} · {robot.state}
                </span>
              </div>
            )}

            <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-white leading-[1.08]">
              We give Farmers an Extra pair of eyes and hands on the farm. 
            </h1>

            <p className="text-base sm:text-xl text-white/85 max-w-xl">
              Kdroid drives the field, captures a tomato crop, and  classifies pest and disease with our computer vision algorithm, and streams findings straight to your screen - anywhere, anytime.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/signup"
                className="min-h-[48px] px-6 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                Try Kdroid
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/dashboard"
                className="min-h-[48px] px-6 rounded-xl bg-white/95 hover:bg-white text-[#0B1A10] font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Compass className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                See the dashboard
              </Link>
            </div>
          </div>
        </div>

        {/* Angled bottom edge with diagonal hatch stripe */}
        <div className="relative h-12 sm:h-16 bg-white" style={{ clipPath: 'polygon(0 65%, 100% 0, 100% 100%, 0% 100%)' }}>
          <div className="absolute inset-0 hatch-stripe" />
        </div>
      </section>

      {/* (4) Sticky Phone Scroll Story */}
      <StickyPhoneStory sampleCapture={sampleCapture} />

      {/* (5) Feature Grid */}
      <section id="product" className="py-16 sm:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#0B5D33]">
              Built for Smallholder and Commercial Farms. Every row has a story. We help you see it.
            </h2>
            <p className="text-[#55665B] text-base sm:text-lg">
              Every action on Kdroid is turn-gated, lease-protected, and backed by instant plant diagnostics.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="kd-card p-6 space-y-3">
                  <div className="w-11 h-11 rounded-xl bg-[#F4FAF6] border border-[#DCE8E0] flex items-center justify-center text-[#15803D]">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-xl font-bold text-[#0B1A10]">{f.title}</h3>
                  <p className="text-[#55665B] text-sm sm:text-base leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* (6) How It Works + Offset Green Border Robot Photo & Circular Gauge */}
      <section id="how-it-works" className="py-16 sm:py-24 bg-[#F4FAF6] border-y border-[#DCE8E0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h2 className="text-3xl sm:text-4xl font-bold text-[#0B5D33]">
                Four-stage autonomous inspection loop
              </h2>
              <p className="text-[#55665B]">
                Mounted on a rugged UGV Beast chassis with a Raspberry Pi 5 and pan-tilt camera, Kdroid operates safely in tight crop lanes and rugged terrains.
              </p>

              <div className="relative space-y-4">
                {steps.map((s) => (
                  <div
                    key={s.num}
                    className="flex items-start gap-4 kd-card p-4 bg-white"
                  >
                    <span className="font-mono text-sm font-bold text-white bg-[#16A34A] rounded-lg px-2.5 py-1 shrink-0">
                      {s.num}
                    </span>
                    <div>
                      <h3 className="font-bold text-[#0B1A10]">{s.label}</h3>
                      <p className="text-sm text-[#55665B]">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative max-w-lg mx-auto pr-3 pb-3">
                {/* Offset green border frame */}
                <div
                  className="absolute inset-0 translate-x-3 translate-y-3 rounded-2xl border-2 border-[#16A34A]/40 pointer-events-none"
                  aria-hidden="true"
                />
                <div className="relative rounded-2xl overflow-hidden border border-[#DCE8E0] bg-white">
                  <img
                    src="/ugv_l1_ed.jpg"
                    alt="Kdroid UGV Beast hardware close-up with pan-tilt scouting camera"
                    loading="lazy"
                    className="w-full aspect-[4/3] object-cover"
                  />
                  {/* Circular gauge overlay */}
                  <div className="absolute bottom-4 left-4 bg-white/95 backdrop-blur rounded-2xl border border-[#DCE8E0] p-3 flex items-center gap-3 shadow-sm">
                    <svg viewBox="0 0 44 44" className="w-11 h-11 -rotate-90" aria-hidden="true">
                      <circle cx="22" cy="22" r="18" fill="none" stroke="#DCE8E0" strokeWidth="4" />
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke="#16A34A"
                        strokeWidth="4"
                        strokeDasharray={`${((results?.healthyRatePct ?? 78) / 100) * 113} 113`}
                        strokeLinecap="round"
                      />
                    </svg>
                    <div>
                      <p className="font-mono text-sm font-bold text-[#0B1A10] tabular-nums">
                        {results ? `${results.healthyRatePct}%` : 'Live'}
                      </p>
                      <p className="text-xs text-[#55665B]">Canopy health score</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* (7) Results Band — Only rendered from real database counts */}
      {results && (
        <section id="results" className="py-16 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-bold text-[#0B5D33]">Live field telemetry summary</h2>
                <p className="text-[#55665B] mt-1">Aggregated directly from verified scouting records.</p>
              </div>
              <Link
                to="/dashboard/insights"
                className="text-sm font-semibold text-[#15803D] hover:underline inline-flex items-center gap-1"
              >
                Explore full analytics
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="kd-card p-6">
                <p className="text-sm text-[#55665B]">Plants scouted</p>
                <p className="mt-2 font-mono text-3xl sm:text-4xl font-bold text-[#0B5D33] tabular-nums">
                  {results.plantsScouted}
                </p>
              </div>
              <div className="kd-card p-6">
                <p className="text-sm text-[#55665B]">Total captures</p>
                <p className="mt-2 font-mono text-3xl sm:text-4xl font-bold text-[#0B1A10] tabular-nums">
                  {results.captures}
                </p>
              </div>
              <div className="kd-card p-6">
                <p className="text-sm text-[#55665B]">Diseased plants found</p>
                <p className="mt-2 font-mono text-3xl sm:text-4xl font-bold text-[#DC2626] tabular-nums">
                  {results.diseasedFound}
                </p>
              </div>
              <div className="kd-card p-6">
                <p className="text-sm text-[#55665B]">Scout runs</p>
                <p className="mt-2 font-mono text-3xl sm:text-4xl font-bold text-[#15803D] tabular-nums">
                  {results.runs}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* (8) Closing CTA */}
      <section className="py-16 sm:py-20 bg-[#0B5D33] text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6">
          <h2 className="text-3xl sm:text-5xl font-bold">Ready to take the controls?</h2>
          <p className="text-white/85 text-base sm:text-lg max-w-xl mx-auto">
            Create an account in seconds, join the live audience queue, and run a real crop health check with Kdroid.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              to="/signup"
              className="min-h-[48px] px-7 rounded-xl bg-[#16A34A] hover:bg-[#84CC16] hover:text-[#0B1A10] text-white font-semibold inline-flex items-center gap-2 transition-colors"
            >
              Join the live demo
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/login"
              className="min-h-[48px] px-7 rounded-xl border border-white/30 hover:bg-white/10 text-white font-semibold inline-flex items-center transition-colors"
            >
              Log in
            </Link>
          </div>
        </div>
      </section>

      {/* (9) Footer */}
      <footer id="about" className="bg-white border-t border-[#DCE8E0] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-lg font-bold text-[#0B5D33]">Kdroid</p>
            <p className="text-sm text-[#55665B]">
              Autonomous tomato scouting platform
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm text-[#55665B]">
            <Link to="/dashboard" className="hover:text-[#0B1A10]">
              Dashboard
            </Link>
            <Link to="/dashboard/live" className="hover:text-[#0B1A10]">
              Kdroid Live
            </Link>
            <a
              href="https://github.com/Kosisochukwu244/Kdroid"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0B1A10]"
            >
              GitHub Repository
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
