import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  BarChart3,
  Globe,
  Camera,
  Flame,
  Building2,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_HOME_ROUTE } from '@/lib/constants';
import { BrandLogo } from '@/components/common/BrandLogo';
import { LanguageSwitcher, ThemeToggle } from '@/components/common/Controls';
import { MagneticButton, OdometerCounter, ScrollReveal, SpotlightCard } from '@/components/motion/MotionPrimitives';
import { Button } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const primaryCta = () => {
    if (user) navigate(user.role === 'citizen' ? '/citizen/report' : ROLE_HOME_ROUTE[user.role]);
    else navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sticky Navbar with shrink effect */}
      <header
        className={cn(
          'sticky top-0 z-30 transition-all duration-200',
          scrolled
            ? 'h-14 border-b border-slate-200/90 bg-white/90 backdrop-blur-md shadow-sm dark:border-slate-800 dark:bg-slate-950/90'
            : 'h-18 bg-transparent'
        )}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="CivicPulse Home">
            <BrandLogo />
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#how-it-works" className="hover:text-indigo-600 transition-colors">How it works</a>
            <a href="#ai-engine" className="hover:text-indigo-600 transition-colors">AI Engine</a>
            <a href="#portals" className="hover:text-indigo-600 transition-colors">Portals</a>
            <a href="#impact" className="hover:text-indigo-600 transition-colors">Demo Impact</a>
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <ThemeToggle />
            {user ? (
              <Button size="sm" onClick={() => navigate(ROLE_HOME_ROUTE[user.role])}>
                Open Portal <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center px-3 py-1.5 text-sm font-medium text-slate-700 hover:text-indigo-600 dark:text-slate-300"
                >
                  Sign in
                </Link>
                <Button size="sm" onClick={() => navigate('/register')}>
                  Get Started
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-10 pb-20 sm:pt-14 sm:pb-24">
        {/* Subtle architectural dot grid background */}
        <div
          className="pointer-events-none absolute inset-0 opacity-45 dark:opacity-20"
          style={{
            backgroundImage: 'radial-gradient(#c7d2fe 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-500/15"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3.5 py-1 text-xs font-semibold text-indigo-700 shadow-sm dark:border-indigo-900 dark:bg-slate-900 dark:text-indigo-300"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                AI-Powered Municipal Civic Intelligence · Hyderabad Pilot
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 }}
                className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
              >
                Smarter Cities.{' '}
                <span className="text-indigo-600 dark:text-indigo-400">Faster Solutions.</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14 }}
                className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl"
              >
                CivicPulse connects citizens and municipal corporations through AI issue detection,
                duplicate clustering, explainable priority scoring, live geospatial heatmaps, and
                verified before-and-after repair proof.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="flex flex-wrap items-center gap-3 pt-1"
              >
                <MagneticButton
                  onClick={primaryCta}
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Report an Issue
                  <ArrowRight className="w-4 h-4" />
                </MagneticButton>
                <Link
                  to="/login"
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Authority Console Demo
                </Link>
              </motion.div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> EN / HI / TE Multilingual
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Supabase + RLS Ready
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Verified Before/After Proof
                </span>
              </div>
            </div>

            {/* Crisp Product Preview Card */}
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 0.16, duration: 0.5 }}
              className="lg:col-span-6"
            >
              <div className="relative rounded-3xl border border-slate-200/90 bg-white p-3 shadow-2xl shadow-slate-900/10 dark:border-slate-800 dark:bg-slate-900">
                {/* Mini top chrome */}
                <div className="flex items-center justify-between rounded-2xl bg-[#0F2547] px-4 py-2.5 text-white mb-3">
                  <BrandLogo variant="light" className="scale-90 origin-left" />
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    18 Demo Cases Live
                  </span>
                </div>

                {/* KPI row */}
                <div className="grid grid-cols-3 gap-2.5 mb-3">
                  <div className="rounded-xl border border-red-100 bg-red-50/70 p-2.5 dark:border-red-900/40 dark:bg-red-950/30">
                    <p className="text-[10px] font-medium text-red-700 dark:text-red-300">Critical</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">3</p>
                  </div>
                  <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-2.5 dark:border-amber-900/40 dark:bg-amber-950/30">
                    <p className="text-[10px] font-medium text-amber-800 dark:text-amber-300">In Progress</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">4</p>
                  </div>
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/30">
                    <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">Verified</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">4</p>
                  </div>
                </div>

                {/* Real photo preview strip */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                    <img
                      src="/images/pothole.jpg"
                      alt="Sample reported pothole in Hyderabad"
                      className="h-44 w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-3 text-white">
                      <span className="inline-block rounded bg-red-500 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                        Before · Score 91
                      </span>
                      <p className="text-xs font-semibold mt-1">Gachibowli Pothole</p>
                    </div>
                  </div>
                  <div className="relative overflow-hidden rounded-2xl border border-emerald-200 dark:border-emerald-800">
                    <img
                      src="/images/repaired_road.jpg"
                      alt="Sample repaired asphalt patch"
                      className="h-44 w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-3 text-white">
                      <span className="inline-block rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                        After · Verified
                      </span>
                      <p className="text-xs font-semibold mt-1">Smooth Asphalt Inlay</p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-900 dark:bg-indigo-950/40">
                  <span className="flex items-center gap-2 font-medium text-indigo-800 dark:text-indigo-200">
                    <Brain className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    AI Check: Likely Improved · 81% confidence
                  </span>
                  <span className="text-[10px] font-semibold uppercase text-indigo-600 dark:text-indigo-300">
                    Human Reviewed
                  </span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              End-to-End Lifecycle
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              From photograph to verified resolution in four transparent steps
            </h2>
          </ScrollReveal>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                icon: Camera,
                title: 'Capture & Pin',
                desc: 'Citizens upload or capture a photo in English, Hindi, or Telugu with GPS or manual map pin.',
              },
              {
                step: '02',
                icon: Brain,
                title: 'AI Triage & Dedupe',
                desc: 'Detects likely category & severity, checks nearby duplicates, and computes an explainable priority score.',
              },
              {
                step: '03',
                icon: MapPin,
                title: 'Route & Dispatch',
                desc: 'Authorities inspect live maps, assign departments & field crews with SLA deadlines and audit logs.',
              },
              {
                step: '04',
                icon: ClipboardCheck,
                title: 'Proof & Feedback',
                desc: 'Workers upload after-repair photos for AI-assisted human approval, then citizens rate the fix.',
              },
            ].map((item, idx) => (
              <ScrollReveal key={item.step} delay={idx * 0.06}>
                <SpotlightCard className="p-6 h-full">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                      <item.icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-300 dark:text-slate-600">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.desc}
                  </p>
                </SpotlightCard>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* AI Intelligence Engine */}
      <section id="ai-engine" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              AI Intelligence Engine
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Meaningful, transparent AI built into every workflow
            </h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              Secure Gemini Edge Functions when configured, with an honest local fallback engine so
              every feature works seamlessly without exposing API keys.
            </p>
          </ScrollReveal>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: Sparkles, title: 'Image & Text Recognition', desc: 'Suggests category, severity, summary, and next action while allowing citizens to review or correct before submitting.' },
              { icon: Users, title: 'Duplicate Detection', desc: 'Compares Haversine distance, category, text similarity, and recency so neighbors confirm existing issues instead of duplicating them.' },
              { icon: ShieldCheck, title: 'Explainable Priority Score', desc: 'Transparent 0–100 breakdown factoring severity, safety, proximity to schools/hospitals, confirmations, age, and recurrence.' },
              { icon: ClipboardCheck, title: 'Resolution Verification', desc: 'Compares before & after repair photographs, flags uncertain or mismatched submissions, and requires human authority sign-off.' },
              { icon: Flame, title: 'Predictive Hotspots', desc: 'Clusters historical complaints to surface recurring problem corridors and recommend preventive maintenance schedules.' },
              { icon: Globe, title: 'Multilingual Reporting', desc: 'Report comfortably in English, हिन्दी (Hindi), or తెలుగు (Telugu) with automatic English summary cues for staff.' },
            ].map((f, i) => (
              <ScrollReveal key={f.title} delay={i * 0.05}>
                <SpotlightCard className="p-6 h-full">
                  <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
                    <f.icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
                </SpotlightCard>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Two Distinct Portals */}
      <section id="portals" className="border-y border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal className="max-w-2xl mb-12">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Role-Separated Experiences
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Two purpose-built portals, enforced by RBAC & Row Level Security
            </h2>
          </ScrollReveal>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Citizen Portal Card */}
            <ScrollReveal>
              <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-white p-8 h-full dark:border-indigo-900/60 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white">
                  <Smartphone className="w-3.5 h-3.5" /> Citizen Portal
                </span>
                <h3 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">
                  Friendly, accessible & mobile-first
                </h3>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                  {[
                    'Guided photo reporting with live AI analysis preview',
                    'Real-time 8-stage complaint tracking timeline',
                    'Nearby issues map with community confirmation voting',
                    'Editable & withdrawable reports with Undo toast',
                    'Post-resolution ratings & incomplete-repair reopening',
                  ].map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-7">
                  <Link to="/register">
                    <Button>
                      Create Citizen Account <ArrowRight className="w-4 h-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            </ScrollReveal>

            {/* Authority Portal Card */}
            <ScrollReveal delay={0.08}>
              <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-[#0F2547] to-slate-900 p-8 h-full text-white">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 px-3 py-1 text-xs font-semibold text-indigo-100">
                  <BarChart3 className="w-3.5 h-3.5" /> Municipal Authority Portal
                </span>
                <h3 className="mt-4 text-2xl font-bold">
                  Executive operations & intelligence console
                </h3>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                  {[
                    'Live clustered & heatmap city issue explorer',
                    'Bulk triage table with explainable priority overrides',
                    'Department routing, SLA deadlines & field worker roster',
                    'Side-by-side before/after resolution verification queue',
                    'Predictive hotspots, analytics suite & audit logs',
                  ].map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-7">
                  <Link to="/login">
                    <Button variant="outline" className="bg-white text-slate-900 hover:bg-indigo-50 border-white">
                      Explore Demo Accounts <ArrowRight className="w-4 h-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Demo Impact Statistics */}
      <section id="impact" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-indigo-200/80 bg-indigo-600 px-6 py-12 sm:px-12 text-white shadow-xl shadow-indigo-600/20">
            <div className="text-center mb-10">
              <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-100">
                Simulated Pilot Metrics — Demo Data
              </span>
              <h2 className="mt-3 text-3xl font-bold">Built for measurable civic accountability</h2>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 text-center">
              {[
                { label: 'Demo Issues Seeded', value: 18, suffix: '' },
                { label: 'Hyderabad Localities', value: 8, suffix: '' },
                { label: 'Municipal Departments', value: 6, suffix: '' },
                { label: 'Target SLA Adherence*', value: 94.2, decimals: 1, suffix: '%' },
              ].map((stat) => (
                <div key={stat.label}>
                  <p className="text-3xl sm:text-4xl font-extrabold tabular-nums">
                    <OdometerCounter
                      value={stat.value}
                      decimals={stat.decimals || 0}
                      suffix={stat.suffix}
                    />
                  </p>
                  <p className="mt-1.5 text-xs sm:text-sm text-indigo-100">{stat.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-8 text-center text-[11px] text-indigo-200">
              *Illustrative demo dataset metrics only; not official government performance statistics.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-10 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <BrandLogo />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Smarter Cities. Faster Solutions. Better Communities.
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/login" className="hover:text-indigo-600">Sign in</Link>
            <Link to="/register" className="hover:text-indigo-600">Register</Link>
            <span>Hyderabad Demo Pilot</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
