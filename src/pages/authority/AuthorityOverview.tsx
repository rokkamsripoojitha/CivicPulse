import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  HardHat,
  MapPin,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useChartTheme } from '@/components/charts/chartTheme';
import { scopeComplaintsForAuthority, scopeWorkersForAuthority } from '@/services/dataStore';
import { CATEGORIES, HYDERABAD_LOCALITIES, SEVERITY_META } from '@/lib/constants';
import { computePredictiveHotspots } from '@/services/aiEngine';
import { computeComplaintSla, computeSlaSummary } from '@/lib/sla';
import { InteractiveMap, SeverityMapLegend } from '@/components/map/InteractiveMap';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { DemoBanner } from '@/components/common/Controls';
import { SafeImage } from '@/components/common/SafeImage';
import { PriorityBadge, SeverityBadge, SlaBadge, StatusBadge } from '@/components/common/Badges';
import { OdometerCounter } from '@/components/motion/MotionPrimitives';
import { Button, Card } from '@/components/ui/primitives';
import { cn, formatHoursToReadable } from '@/lib/utils';
import type { Complaint } from '@/types/database';

type AnalyticsTab = 'trend' | 'workload' | 'breakdown';

export const AuthorityOverview: React.FC = () => {
  const { user } = useAuth();
  const { gridStroke, tickColor, tooltipStyle, legendStyle } = useChartTheme();
  const { t, categoryLabel, severityLabel } = useLanguage();
  const {
    complaints: allComplaints,
    departments,
    workers: allWorkers,
    statusHistory,
    refresh,
  } = useData();

  const [selected, setSelected] = useState<Complaint | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('trend');

  const complaints = useMemo(
    () => (user ? scopeComplaintsForAuthority(user, allComplaints) : []),
    [user, allComplaints]
  );
  const workers = useMemo(
    () => (user ? scopeWorkersForAuthority(user, allWorkers) : []),
    [user, allWorkers]
  );
  const scopedDepartments = useMemo(
    () =>
      user?.role === 'department_manager' && user.department_id
        ? departments.filter((d) => d.id === user.department_id)
        : departments,
    [user, departments]
  );
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const stats = useMemo(() => {
    const valid = complaints.filter((c) => c.status !== 'withdrawn');
    const open = valid.filter((c) => !['resolved', 'rejected'].includes(c.status));
    const inProg = valid.filter((c) =>
      ['assigned', 'in_progress', 'resolution_submitted', 'verified'].includes(c.status)
    );
    const resolved = valid.filter((c) => c.status === 'resolved');
    const critical = open.filter(
      (c) => c.severity === 'critical' || c.priority_level === 'critical'
    );
    const avgResHours = resolved.length
      ? resolved.reduce((acc, c) => {
          const diff =
            new Date(c.resolved_at || c.updated_at).getTime() - new Date(c.created_at).getTime();
          return acc + Math.max(0.5, diff / 3_600_000);
        }, 0) / resolved.length
      : 0;
    const rate = valid.length ? (resolved.length / valid.length) * 100 : 0;
    return {
      total: valid.length,
      open: open.length,
      inProg: inProg.length,
      resolved: resolved.length,
      critical: critical.length,
      avgResHours,
      rate,
    };
  }, [complaints]);

  const slaSummary = useMemo(
    () => computeSlaSummary(complaints, statusHistory, departments),
    [complaints, statusHistory, departments]
  );

  const categoryChart = useMemo(
    () =>
      CATEGORIES.map((cat) => ({
        name: categoryLabel(cat.id, true),
        count: complaints.filter((c) => c.category === cat.id && c.status !== 'withdrawn').length,
        color: cat.color,
      })).filter((d) => d.count > 0),
    [complaints, categoryLabel]
  );

  const severityChart = useMemo(
    () =>
      (['critical', 'high', 'medium', 'low'] as const).map((sv) => ({
        name: severityLabel(sv),
        count: complaints.filter((c) => c.severity === sv && c.status !== 'withdrawn').length,
        color: SEVERITY_META[sv].color,
      })),
    [complaints, severityLabel]
  );

  const trendData = useMemo(() => {
    const now = Date.now();
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    const buckets = [
      { label: t('ov.week3'), start: now - 4 * weekMs, end: now - 3 * weekMs },
      { label: t('ov.week2'), start: now - 3 * weekMs, end: now - 2 * weekMs },
      { label: t('ov.lastWk'), start: now - 2 * weekMs, end: now - weekMs },
      { label: t('ov.thisWk'), start: now - weekMs, end: now + 86_400_000 },
    ];
    return buckets.map((b) => ({
      day: b.label,
      received: complaints.filter((c) => {
        if (c.status === 'withdrawn') return false;
        const ts = new Date(c.created_at).getTime();
        return ts >= b.start && ts < b.end;
      }).length,
      resolved: complaints.filter((c) => {
        if (c.status !== 'resolved' || !c.resolved_at) return false;
        const ts = new Date(c.resolved_at).getTime();
        return ts >= b.start && ts < b.end;
      }).length,
    }));
  }, [complaints, t]);

  const deptWorkload = useMemo(
    () =>
      scopedDepartments.map((d) => ({
        name: d.code,
        full: d.name,
        open: complaints.filter(
          (c) =>
            c.department_id === d.id && !['resolved', 'withdrawn', 'rejected'].includes(c.status)
        ).length,
        resolved: complaints.filter((c) => c.department_id === d.id && c.status === 'resolved')
          .length,
      })),
    [scopedDepartments, complaints]
  );

  const criticalQueue = useMemo(
    () =>
      complaints
        .filter((c) => !['resolved', 'withdrawn', 'rejected'].includes(c.status))
        .sort((a, b) => b.priority_score - a.priority_score)
        .slice(0, 5),
    [complaints]
  );

  const hotspots = useMemo(() => computePredictiveHotspots(complaints).slice(0, 3), [complaints]);

  const kpis = [
    {
      label: t('ov.openIssues'),
      value: stats.open,
      sub: t('ov.criticalSub', { count: stats.critical }),
      icon: AlertTriangle,
      iconBg: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    },
    {
      label: t('ov.inProgress'),
      value: stats.inProg,
      sub: t('ov.activeCrewsSub', { count: workers.filter((w) => w.status === 'busy').length }),
      icon: Clock,
      iconBg: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      label: t('ov.resolvedIssues'),
      value: stats.resolved,
      sub: t('ov.rateSub', { pct: stats.rate.toFixed(0) }),
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    {
      label: t('ov.avgResolution'),
      valueText: stats.resolved > 0 ? formatHoursToReadable(stats.avgResHours) : '—',
      sub: t('ov.slaSub'),
      icon: TrendingUp,
      iconBg: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Heading & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('authority.overviewTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('authority.overviewSubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={() => refresh()}>
            <RefreshCw className="w-3.5 h-3.5" /> {t('ov.refresh')}
          </Button>
          <Link to="/authority/wards">
            <Button variant="outline" size="sm">
              <MapPin className="w-3.5 h-3.5 text-[#5145F5] dark:text-[#818CF8]" /> {t('nav.wardIntelligence')}
            </Button>
          </Link>
          <Link to="/authority/verification">
            <Button size="sm">{t('ov.verifyResolutions')}</Button>
          </Link>
        </div>
      </div>

      <DemoBanner />

      {/* 2. Calm Neutral Performance KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="p-5 cp-card-hover">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', kpi.iconBg)}>
                <kpi.icon className="w-4 h-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {'valueText' in kpi ? kpi.valueText : <OdometerCounter value={kpi.value!} />}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{kpi.sub}</p>
          </Card>
        ))}
      </div>

      {/* 3. Refined SLA Alert Summary Bar (clear overdue alert without washing the page in red) */}
      {(slaSummary.overdue > 0 || slaSummary.escalated > 0 || slaSummary.atRisk > 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 border-l-4 border-l-[#E5484D] bg-white px-5 py-3.5 shadow-2xs dark:border-[#1E2B4A] dark:border-l-[#E5484D] dark:bg-[#111A30]">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <AlertTriangle className="w-4 h-4 text-[#E5484D] shrink-0" />
              {t('sla.watchTitle')}
            </span>
            <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 dark:border-[#E5484D]/30 dark:bg-[#E5484D]/15 dark:text-[#FCA5A5] tabular-nums">
              {t('sla.overdueCount', { count: slaSummary.overdue })}
            </span>
            <span className="inline-flex items-center rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 font-semibold text-purple-700 dark:border-purple-400/30 dark:bg-purple-500/15 dark:text-purple-200 tabular-nums">
              {t('sla.escalatedCount', { count: slaSummary.escalated })}
            </span>
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#FCD34D] tabular-nums">
              {t('sla.atRiskCount', { count: slaSummary.atRisk })}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link to="/authority/wards">
              <Button size="sm" variant="outline">
                <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" /> {t('nav.wardIntelligence')}
              </Button>
            </Link>
            <Link to="/authority/complaints?sla=overdue">
              <Button size="sm" variant="danger">{t('sla.viewOverdue')}</Button>
            </Link>
          </div>
        </div>
      )}

      {/* 4. Interactive Issue Map & Operations Snapshot */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Card className="xl:col-span-8 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {t('ov.issuesMap')}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={showHeatmap ? 'danger' : 'outline'}
                onClick={() => setShowHeatmap((v) => !v)}
              >
                <Flame className="w-3.5 h-3.5" /> {showHeatmap ? t('ov.heatmapOn') : t('ov.heatmap')}
              </Button>
              <Link to="/authority/map">
                <Button size="sm" variant="ghost">
                  {t('ov.fullMap')} <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </div>

          <InteractiveMap
            complaints={complaints.filter((c) => c.status !== 'withdrawn')}
            height="380px"
            showClusters={!showHeatmap}
            showHeatmap={showHeatmap}
            colorMode="severity"
            selectedId={selected?.id}
            onSelectComplaint={setSelected}
          />

          <SeverityMapLegend className="pt-1" />
        </Card>

        <div className="xl:col-span-4 space-y-5">
          {/* Calm single-surface operations summary */}
          <Card className="p-5 divide-y divide-slate-100 dark:divide-slate-800 space-y-0">
            <div className="pb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('ov.activeOfficers')}
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  <OdometerCounter value={workers.length} />
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {t('ov.officersSub', {
                    avail: workers.filter((w) => w.status === 'available').length,
                    busy: workers.filter((w) => w.status === 'busy').length,
                  })}
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <HardHat className="w-4 h-4" />
              </span>
            </div>

            <div className="py-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('ov.coverageAreas')}
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  <OdometerCounter value={HYDERABAD_LOCALITIES.length} />
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {t('ov.coverageSub', { count: scopedDepartments.length })}
                </p>
              </div>
              <Link
                to="/authority/workers"
                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400 shrink-0"
              >
                {t('ov.manageRoster')}
              </Link>
            </div>

            <div className="pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-500" /> {t('ov.topHotspots')}
                </p>
                <Link
                  to="/authority/ai-insights"
                  className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {t('ov.openInsights')}
                </Link>
              </div>
              {hotspots.length === 0 ? (
                <p className="text-xs text-slate-400 py-1">—</p>
              ) : (
                <div className="space-y-2">
                  {hotspots.map((h) => (
                    <div key={h.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="text-slate-700 dark:text-slate-300 truncate">
                        {h.locality} · {categoryLabel(h.category, true)}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                        {h.complaintCount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* 5. Recent Priority Complaints Queue */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t('ov.priorityQueue')}
          </h2>
          <Link
            to="/authority/complaints"
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t('ov.viewAllComplaints')}
          </Link>
        </div>
        {criticalQueue.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs text-slate-400">
            {t('authority.queueClear')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {criticalQueue.map((c) => {
              const sla = computeComplaintSla(
                c,
                statusHistory,
                c.department_id ? deptMap.get(c.department_id) : undefined
              );
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected(c)}
                  className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50/80 transition-colors dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <SafeImage
                      src={c.image_url}
                      alt={c.title}
                      compactFallback
                      className="h-11 w-14 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                          {c.complaint_number}
                        </span>
                        <span className="text-[11px] text-slate-400">{c.locality}</span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate mt-0.5">
                        {c.title}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} compact />
                    <SeverityBadge severity={c.severity} />
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                    <StatusBadge status={c.status} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* 6. Tabbed Analytics Panel (keeps overview breathable!) */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80 w-fit">
            {(
              [
                { id: 'trend', label: t('ov.trendTitle') },
                { id: 'workload', label: t('ov.deptWorkload') },
                { id: 'breakdown', label: t('ov.byCategory') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAnalyticsTab(tab.id)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  analyticsTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <Link
            to="/authority/analytics"
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400 inline-flex items-center gap-1"
          >
            {t('nav.analyticsReports')} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {analyticsTab === 'trend' && (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis tick={{ fontSize: 11, fill: tickColor }} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={legendStyle} />
                <Area
                  type="monotone"
                  dataKey="received"
                  stroke="#4F46E5"
                  fill="#4F46E5"
                  fillOpacity={0.12}
                  strokeWidth={2}
                  name={t('ov.receivedSeries')}
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.12}
                  strokeWidth={2}
                  name={t('ov.resolvedSeries')}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {analyticsTab === 'workload' && (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptWorkload}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis tick={{ fontSize: 11, fill: tickColor }} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={legendStyle} />
                <Bar dataKey="open" fill="#4F46E5" radius={[6, 6, 0, 0]} name={t('ov.openSeries')} />
                <Bar dataKey="resolved" fill="#10B981" radius={[6, 6, 0, 0]} name={t('ov.resolvedSeries')} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {analyticsTab === 'breakdown' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryChart}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {categoryChart.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5">
              {severityChart.map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 text-xs dark:border-slate-800"
                >
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {s.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
