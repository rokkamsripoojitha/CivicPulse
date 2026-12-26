import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Plus,
  Scale,
  Search,
  Sparkles,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { CATEGORIES, CATEGORY_MAP } from '@/lib/constants';
import { DemoBanner } from '@/components/common/Controls';
import { CategoryIcon, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { InteractiveMap, SeverityMapLegend } from '@/components/map/InteractiveMap';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { OdometerCounter, SpotlightCard } from '@/components/motion/MotionPrimitives';
import { Button, Card } from '@/components/ui/primitives';
import { staggerContainer, staggerItem } from '@/lib/animations';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import type { Complaint, IssueCategory } from '@/types/database';

export const CitizenDashboard: React.FC = () => {
  const { user } = useAuth();
  const { complaints, confirmations, alerts } = useData();
  const { t, categoryLabel } = useLanguage();
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [mapCategory, setMapCategory] = useState<'all' | IssueCategory>('all');
  const [feedSearch, setFeedSearch] = useState('');

  const myComplaints = useMemo(
    () => complaints.filter((c) => c.citizen_id === user?.id && c.status !== 'withdrawn'),
    [complaints, user?.id]
  );

  const publicIssues = useMemo(
    () =>
      complaints.filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected'),
    [complaints]
  );

  const filteredMapIssues = useMemo(() => {
    return publicIssues.filter((c) => {
      if (mapCategory !== 'all' && c.category !== mapCategory) return false;
      if (
        feedSearch.trim() &&
        !`${c.title} ${c.locality} ${c.complaint_number}`
          .toLowerCase()
          .includes(feedSearch.toLowerCase())
      )
        return false;
      return true;
    });
  }, [publicIssues, mapCategory, feedSearch]);

  const inProgressCount = myComplaints.filter((c) =>
    ['under_review', 'assigned', 'in_progress', 'resolution_submitted', 'verified'].includes(c.status)
  ).length;
  const resolvedCount = myComplaints.filter((c) => c.status === 'resolved').length;
  const myConfirmCount = confirmations.filter((cf) => cf.user_id === user?.id).length;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('citizen.welcome')}, {user?.full_name.split(' ')[0]} 👋
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t('citizen.dashboardSubtitle')}{' '}
            <strong className="font-medium text-slate-700 dark:text-slate-200">
              {user?.locality || 'Hyderabad'}
            </strong>
          </p>
        </div>
        <Link to="/citizen/report" className="shrink-0">
          <Button size="lg" className="w-full sm:w-auto shadow-md shadow-indigo-600/20">
            <Plus className="w-4 h-4" />
            {t('nav.reportIssue')}
          </Button>
        </Link>
      </div>

      <DemoBanner />

      {/* Animated KPI Summary Row */}
      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4"
      >
        {[
          {
            label: t('citizen.totalSubmitted'),
            value: myComplaints.length,
            icon: FileText,
            tint: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
          },
          {
            label: t('citizen.inProgress'),
            value: inProgressCount,
            icon: Clock,
            tint: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
          },
          {
            label: t('resolved'),
            value: resolvedCount,
            icon: CheckCircle2,
            tint: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
          },
          {
            label: t('dash.issuesConfirmed'),
            value: myConfirmCount,
            icon: ThumbsUp,
            tint: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
          },
        ].map((kpi) => (
          <motion.div key={kpi.label} variants={staggerItem}>
            <SpotlightCard className="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {kpi.label}
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                    <OdometerCounter value={kpi.value} />
                  </p>
                </div>
                <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', kpi.tint)}>
                  <kpi.icon className="w-4 h-4" />
                </span>
              </div>
            </SpotlightCard>
          </motion.div>
        ))}
      </motion.div>

      {/* Main Split Map + Service Requests Panel (matching Citizen Mockup #1!) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-8 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('dash.interactiveMap')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('dash.reportsAcrossHyd', { count: filteredMapIssues.length })}
              </p>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
              <button
                type="button"
                onClick={() => setMapCategory('all')}
                className={cn(
                  'rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  mapCategory === 'all'
                    ? 'bg-[#0F2547] text-white dark:bg-indigo-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {t('common.all')}
              </button>
              {CATEGORIES.slice(0, 5).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setMapCategory(cat.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    mapCategory === cat.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  {categoryLabel(cat.id, true)}
                </button>
              ))}
            </div>
          </div>

          <InteractiveMap
            complaints={filteredMapIssues}
            height="390px"
            showClusters={true}
            colorMode="severity"
            selectedId={selected?.id}
            onSelectComplaint={(c) => setSelected(c)}
          />
          <SeverityMapLegend className="pt-1 px-1" />
        </Card>

        {/* Right Service Requests Panel */}
        <Card className="xl:col-span-4 flex flex-col max-h-[488px]">
          <div className="border-b border-slate-100 p-4 space-y-2.5 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('dash.serviceNearby')}
              </h2>
              <Link
                to="/citizen/nearby"
                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                {t('common.viewAll')}
              </Link>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
                placeholder={t('dash.filterPlaceholder')}
                className="h-8.5 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredMapIssues.slice(0, 8).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelected(c)}
                className="w-full flex items-start gap-3 p-3.5 text-left hover:bg-indigo-50/50 transition-colors dark:hover:bg-slate-800/70 cursor-pointer"
              >
                <span
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                  style={{ backgroundColor: CATEGORY_MAP[c.category].color }}
                >
                  <CategoryIcon category={c.category} className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {c.title}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{c.locality}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5 tabular-nums">
                      <Users className="w-3 h-3" /> {c.confirmation_count}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-0.5">
                    <StatusBadge status={c.status} />
                    <span className="text-[10px] text-slate-400">{timeAgo(c.created_at)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Bottom grid: Recent My Complaints + Local Alerts + How Resolution Works */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* My Recent Complaints */}
        <Card className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('recentComplaints')}
            </h2>
            <Link
              to="/citizen/complaints"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {t('dash.manageAll')} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {myComplaints.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {t('dash.emptyMine')}
            </p>
          ) : (
            <div className="space-y-2.5">
              {myComplaints.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className="flex items-center gap-3.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:border-indigo-200 hover:bg-indigo-50/30 transition-all cursor-pointer dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-indigo-800"
                >
                  <SafeImage
                    src={c.image_url}
                    alt={c.title}
                    compactFallback
                    className="h-12 w-14 shrink-0 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                        {c.complaint_number}
                      </span>
                      <span className="text-[10px] text-slate-400">{formatDate(c.created_at)}</span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                      {c.title}
                    </p>
                  </div>
                  <StatusBadge status={c.status} className="hidden sm:inline-flex" />
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Local Civic Alerts + Resolution Process */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              {t('nearbyAlerts')}
            </h2>
            <div className="space-y-2.5">
              {alerts.filter((a) => a.active).map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {alert.title}
                    </span>
                    <SeverityBadge severity={alert.severity} />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {alert.message}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-2.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> {t('howItWorks')}
            </h2>
            <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li><strong className="text-slate-900 dark:text-white">{t('dash.step1Title')}</strong> {t('dash.step1Desc')}</li>
              <li><strong className="text-slate-900 dark:text-white">{t('dash.step2Title')}</strong> {t('dash.step2Desc')}</li>
              <li><strong className="text-slate-900 dark:text-white">{t('dash.step3Title')}</strong> {t('dash.step3Desc')}</li>
              <li><strong className="text-slate-900 dark:text-white">{t('dash.step4Title')}</strong> {t('dash.step4Desc')}</li>
            </ol>
          </Card>

          <Link to="/citizen/accountability" className="block">
            <Card className="p-4 cp-card-hover">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
                    <Scale className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t('pub.shortcutTitle')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('pub.shortcutDesc')}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
            </Card>
          </Link>
        </div>
      </div>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
