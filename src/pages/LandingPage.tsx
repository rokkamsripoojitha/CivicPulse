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
import { useLanguage } from '@/contexts/LanguageContext';
import { ROLE_HOME_ROUTE } from '@/lib/constants';
import { BrandLogo } from '@/components/common/BrandLogo';
import { LanguageSwitcher, ThemeToggle } from '@/components/common/Controls';
import { MagneticButton, OdometerCounter, ScrollReveal, SpotlightCard } from '@/components/motion/MotionPrimitives';
import { Button } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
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
      {/* Clean, balanced sticky header */}
      <header
        className={cn(
          'sticky top-0 z-30 border-b transition-all duration-200',
          scrolled
            ? 'h-16 border-slate-200/90 bg-white/95 backdrop-blur-md shadow-xs dark:border-slate-800 dark:bg-slate-950/95'
            : 'h-18 border-slate-200/60 bg-white/80 backdrop-blur-sm dark:border-slate-800/60 dark:bg-slate-950/80'
        )}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="CivicPulse Home" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav className="hidden lg:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#how-it-works" className="whitespace-nowrap hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              {t('landing.howItWorks')}
            </a>
            <a href="#ai-engine" className="whitespace-nowrap hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              {t('nav.aiInsights')}
            </a>
            <a href="#portals" className="whitespace-nowrap hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              {t('landing.ctaDemo')}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <ThemeToggle />
            {user ? (
              <Button size="sm" onClick={() => navigate(ROLE_HOME_ROUTE[user.role])} className="whitespace-nowrap">
                Open Portal <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {t('common.signIn')}
                </Link>
                <Button size="sm" onClick={() => navigate('/register')} className="h-9 px-4 whitespace-nowrap">
                  {t('common.createAccount')}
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
                {t('landing.heroBadge')}
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 }}
                className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
              >
                {t('landing.heroTitle')}{' '}
                <span className="text-indigo-600 dark:text-indigo-400">{t('landing.heroHighlight')}</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14 }}
                className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl"
              >
                {t('land.heroDesc')}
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
                  {t('landing.ctaReport')}
                  <ArrowRight className="w-4 h-4" />
                </MagneticButton>
                <Link
                  to="/login"
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  {t('common.signIn')}
                </Link>
              </motion.div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> {t('land.badgeMultilingual')}
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> {t('land.badgeRls')}
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> {t('land.badgeProof')}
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
                    {t('land.demoLive')}
                  </span>
                </div>

                {/* KPI row */}
                <div className="grid grid-cols-3 gap-2.5 mb-3">
                  <div className="rounded-xl border border-red-100 bg-red-50/70 p-2.5 dark:border-red-900/40 dark:bg-red-950/30">
                    <p className="text-[10px] font-medium text-red-700 dark:text-red-300">{t('land.kpiCritical')}</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">3</p>
                  </div>
                  <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-2.5 dark:border-amber-900/40 dark:bg-amber-950/30">
                    <p className="text-[10px] font-medium text-amber-800 dark:text-amber-300">{t('land.kpiProgress')}</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">4</p>
                  </div>
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/30">
                    <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">{t('land.kpiVerified')}</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">4</p>
                  </div>
                </div>

                {/* Real photo preview strip */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                    <img
                      src="/images/pothole.jpg"
                      alt={t('land.beforeTitle')}
                      className="h-44 w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-3 text-white">
                      <span className="inline-block rounded bg-red-500 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                        {t('land.beforeLabel')}
                      </span>
                      <p className="text-xs font-semibold mt-1">{t('land.beforeTitle')}</p>
                    </div>
                  </div>
                  <div className="relative overflow-hidden rounded-2xl border border-emerald-200 dark:border-emerald-800">
                    <img
                      src="/images/repaired_road.jpg"
                      alt={t('land.afterTitle')}
                      className="h-44 w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-3 text-white">
                      <span className="inline-block rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                        {t('land.afterLabel')}
                      </span>
                      <p className="text-xs font-semibold mt-1">{t('land.afterTitle')}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-900 dark:bg-indigo-950/40">
                  <span className="flex items-center gap-2 font-medium text-indigo-800 dark:text-indigo-200">
                    <Brain className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    {t('land.aiCheckBanner')}
                  </span>
                  <span className="text-[10px] font-semibold uppercase text-indigo-600 dark:text-indigo-300">
                    {t('land.humanReviewed')}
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
              {t('land.howEyebrow')}
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('land.howTitle')}
            </h2>
          </ScrollReveal>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { step: '01', icon: Camera, title: t('land.step1Title'), desc: t('land.step1Desc') },
              { step: '02', icon: Brain, title: t('land.step2Title'), desc: t('land.step2Desc') },
              { step: '03', icon: MapPin, title: t('land.step3Title'), desc: t('land.step3Desc') },
              { step: '04', icon: ClipboardCheck, title: t('land.step4Title'), desc: t('land.step4Desc') },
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
              {t('land.aiEyebrow')}
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('land.aiHeading')}
            </h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              {t('land.aiSub')}
            </p>
          </ScrollReveal>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: Sparkles, title: t('land.feat1Title'), desc: t('land.feat1Desc') },
              { icon: Users, title: t('land.feat2Title'), desc: t('land.feat2Desc') },
              { icon: ShieldCheck, title: t('land.feat3Title'), desc: t('land.feat3Desc') },
              { icon: ClipboardCheck, title: t('land.feat4Title'), desc: t('land.feat4Desc') },
              { icon: Flame, title: t('land.feat5Title'), desc: t('land.feat5Desc') },
              { icon: Globe, title: t('land.feat6Title'), desc: t('land.feat6Desc') },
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

      {/* Two Distinct Portals — balanced, calm neutral cards */}
      <section id="portals" className="border-y border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {t('land.portalsEyebrow')}
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('land.portalsTitle')}
            </h2>
          </ScrollReveal>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Citizen Portal Card */}
            <ScrollReveal className="h-full">
              <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <Smartphone className="w-3.5 h-3.5" /> {t('land.citizenBadge')}
                  </span>
                  <h3 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
                    {t('land.citizenTitle')}
                  </h3>
                  <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    {[
                      t('land.citizenPt1'),
                      t('land.citizenPt2'),
                      t('land.citizenPt3'),
                      t('land.citizenPt4'),
                      t('land.citizenPt5'),
                    ].map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
                  <Link to="/register">
                    <Button size="sm">
                      {t('auth.createCitizenAccount')} <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            </ScrollReveal>

            {/* Municipal Authority Portal Card */}
            <ScrollReveal delay={0.06} className="h-full">
              <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <BarChart3 className="w-3.5 h-3.5" /> {t('land.authorityBadge')}
                  </span>
                  <h3 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
                    {t('land.authorityTitle')}
                  </h3>
                  <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    {[
                      t('land.authorityPt1'),
                      t('land.authorityPt2'),
                      t('land.authorityPt3'),
                      t('land.authorityPt4'),
                      t('land.authorityPt5'),
                    ].map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
                  <Link to="/login">
                    <Button size="sm" variant="secondary">
                      {t('common.signIn')} <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Platform Impact Statistics — restrained neutral panel */}
      <section id="impact" className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 sm:px-10 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="text-center mb-8">
              <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {t('land.impactBadge')}
              </span>
              <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {t('land.impactTitle')}
              </h2>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 text-center">
              {[
                { label: t('land.impactIssues'), value: 18, suffix: '' },
                { label: t('land.impactLocalities'), value: 8, suffix: '' },
                { label: t('land.impactDepts'), value: 6, suffix: '' },
                { label: t('land.impactSla'), value: 94.2, decimals: 1, suffix: '%' },
              ].map((stat) => (
                <div key={stat.label}>
                  <p className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tabular-nums">
                    <OdometerCounter
                      value={stat.value}
                      decimals={stat.decimals || 0}
                      suffix={stat.suffix}
                    />
                  </p>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">{stat.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-7 text-center text-[11px] text-slate-400">
              {t('land.impactDisclaimer')}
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
              {t('land.footerTagline')}
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/login" className="hover:text-indigo-600">{t('common.signIn')}</Link>
            <Link to="/register" className="hover:text-indigo-600">{t('common.createAccount')}</Link>
            <span>{t('land.footerPilot')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
