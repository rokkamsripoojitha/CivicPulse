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
import { useTheme } from '@/contexts/ThemeContext';
import { scopeComplaintsForAuthority, scopeWorkersForAuthority } from '@/services/dataStore';
import { CATEGORIES, HYDERABAD_LOCALITIES, SEVERITY_META } from '@/lib/constants';
import { computePredictiveHotspots } from '@/services/aiEngine';
import { InteractiveMap } from '@/components/map/InteractiveMap';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { DemoBanner } from '@/components/common/Controls';
import { PriorityBadge, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { OdometerCounter } from '@/components/motion/MotionPrimitives';
import { Button, Card } from '@/components/ui/primitives';
import { cn, formatHoursToReadable } from '@/lib/utils';
import type { Complaint } from '@/types/database';

export const AuthorityOverview: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { t, categoryLabel, severityLabel } = useLanguage();
  const { complaints: allComplaints, departments, workers: allWorkers, refresh } = useData();
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);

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

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipStyle =
    theme === 'dark'
      ? { backgroundColor: '#0f172a', borderColor: '#334155', color: '#f1f5f9', borderRadius: 12, fontSize: 12 }
      : { backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#0f172a', borderRadius: 12, fontSize: 12 };

  const stats = useMemo(() => {
    const valid = complaints.filter((c) => c.status !== 'withdrawn');
    const open = valid.filter((c) => !['resolved', 'rejected'].includes(c.status));
    const inProg = valid.filter((c) => ['assigned', 'in_progress', 'resolution_submitted', 'verified'].includes(c.status));
    const resolved = valid.filter((c) => c.status === 'resolved');
    const critical = open.filter((c) => c.severity === 'critical' || c.priority_level === 'critical');
    const avgResHours = resolved.length
      ? resolved.reduce((acc, c) => {
          const diff = new Date(c.resolved_at || c.updated_at).getTime() - new Date(c.created_at).getTime();
          return acc + Math.max(2, diff / 3600000);
        }, 0) / resolved.length
      : 0;
    const rate = valid.length ? (resolved.length / valid.length) * 100 : 0;
    return { total: valid.length, open: open.length, inProg: inProg.length, resolved: resolved.length, critical: critical.length, avgResHours, rate };
  }, [complaints, t]);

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

  // Computed directly from actual complaint timestamps (zero hardcoded mock series!)
  const trendData = useMemo(() => {
    const now = Date.now();
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    const buckets = [
      { label: t('ov.week3'), start: now - 4 * weekMs, end: now - 3 * weekMs },
      { label: t('ov.week2'), start: now - 3 * weekMs, end: now - 2 * weekMs },
      { label: t('ov.lastWk'), start: now - 2 * weekMs, end: now - weekMs },
      { label: t('ov.thisWk'), start: now - weekMs, end: now + 86400000 },
    ];
    return buckets.map((b) => ({
      day: b.label,
      received: complaints.filter((c) => {
        if (c.status === 'withdrawn') return false;
        const t = new Date(c.created_at).getTime();
        return t >= b.start && t < b.end;
      }).length,
      resolved: complaints.filter((c) => {
        if (c.status !== 'resolved' || !c.resolved_at) return false;
        const t = new Date(c.resolved_at).getTime();
        return t >= b.start && t < b.end;
      }).length,
    }));
  }, [complaints, t]);

  const criticalQueue = useMemo(
    () =>
      complaints
        .filter((c) => !['resolved', 'withdrawn', 'rejected'].includes(c.status))
        .sort((a, b) => b.priority_score - a.priority_score)
        .slice(0, 5),
    [complaints]
  );

  const hotspots = useMemo(() => computePredictiveHotspots(complaints).slice(0, 3), [complaints]);

  const deptWorkload = useMemo(
    () =>
      scopedDepartments.map((d) => ({
        name: d.code,
        full: d.name,
        open: complaints.filter(
          (c) => c.department_id === d.id && !['resolved', 'withdrawn', 'rejected'].includes(c.status)
        ).length,
        resolved: complaints.filter((c) => c.department_id === d.id && c.status === 'resolved').length,
      })),
    [scopedDepartments, complaints]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('authority.overviewTitle')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('authority.overviewSubtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refresh()}>
            <RefreshCw className="w-3.5 h-3.5" /> {t('ov.refresh')}
          </Button>
          <Link to="/authority/verification">
            <Button size="sm">{t('ov.verifyResolutions')}</Button>
          </Link>
        </div>
      </div>

      <DemoBanner />

      {/* Pastel-Tinted KPI Cards (matching Authority Mockup #2!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: t('ov.openIssues'),
            value: stats.open,
            sub: t('ov.criticalSub', { count: stats.critical }),
            icon: AlertTriangle,
            cardClass: 'bg-rose-50/75 border-rose-200/80 dark:bg-rose-950/25 dark:border-rose-900/50',
            iconClass: 'text-rose-500',
            pillClass: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
          },
          {
            label: t('ov.inProgress'),
            value: stats.inProg,
            sub: t('ov.activeCrewsSub', { count: workers.filter((w) => w.status === 'busy').length }),
            icon: Clock,
            cardClass: 'bg-amber-50/75 border-amber-200/80 dark:bg-amber-950/25 dark:border-amber-900/50',
            iconClass: 'text-amber-500',
            pillClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
          },
          {
            label: t('ov.resolvedIssues'),
            value: stats.resolved,
            sub: t('ov.rateSub', { pct: stats.rate.toFixed(0) }),
            icon: CheckCircle2,
            cardClass: 'bg-emerald-50/75 border-emerald-200/80 dark:bg-emerald-950/25 dark:border-emerald-900/50',
            iconClass: 'text-emerald-600',
            pillClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
          },
          {
            label: t('ov.avgResolution'),
            valueText: formatHoursToReadable(stats.avgResHours),
            sub: t('ov.slaSub'),
            icon: TrendingUp,
            cardClass: 'bg-indigo-50/75 border-indigo-200/80 dark:bg-indigo-950/25 dark:border-indigo-900/50',
            iconClass: 'text-indigo-600',
            pillClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={cn('rounded-2xl border p-4 sm:p-5 cp-card cp-card-hover', kpi.cardClass)}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{kpi.label}</p>
              <kpi.icon className={cn('w-4.5 h-4.5 shrink-0', kpi.iconClass)} />
            </div>
            <p className="mt-2.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {'valueText' in kpi ? kpi.valueText : <OdometerCounter value={kpi.value!} />}
            </p>
            <span className={cn('mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold', kpi.pillClass)}>
              {kpi.sub}
            </span>
          </div>
        ))}
      </div>

      {/* Live Issues Map + Active Officers / Coverage Areas (Authority Mockup #2 core layout!) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-8 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-indigo-600" /> {t('ov.issuesMap')}
            </h2>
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
            height="340px"
            showClusters={!showHeatmap}
            showHeatmap={showHeatmap}
            colorMode="severity"
            selectedId={selected?.id}
            onSelectComplaint={setSelected}
          />
        </Card>

        <div className="xl:col-span-4 flex flex-col gap-4">
          <Card className="p-5 flex-1 flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">{t('ov.activeOfficers')}</p>
                <p className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                  <OdometerCounter value={workers.length} />
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                <HardHat className="w-5 h-5" />
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              {t('ov.officersSub', {
                avail: workers.filter((w) => w.status === 'available').length,
                busy: workers.filter((w) => w.status === 'busy').length,
              })}
            </p>
            <Link to="/authority/workers" className="mt-3 text-xs font-semibold text-indigo-600 hover:underline">
              {t('ov.manageRoster')}
            </Link>
          </Card>

          <Card className="p-5 flex-1 flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">{t('ov.coverageAreas')}</p>
                <p className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                  <OdometerCounter value={HYDERABAD_LOCALITIES.length} />
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
                <MapPin className="w-5 h-5" />
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              {t('ov.coverageSub', { count: scopedDepartments.length })}
            </p>
          </Card>

          <Card className="p-5 flex-1 flex flex-col justify-between">
            <p className="text-xs font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-500" /> {t('ov.topHotspots')}
            </p>
            <div className="space-y-1.5">
              {hotspots.map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                    {h.locality} ({categoryLabel(h.category, true)})
                  </span>
                  <span className="font-bold text-amber-600 tabular-nums">{h.complaintCount}</span>
                </div>
              ))}
            </div>
            <Link to="/authority/ai-insights" className="mt-3 text-xs font-semibold text-indigo-600 hover:underline">
              {t('ov.openInsights')}
            </Link>
          </Card>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5 p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            {t('ov.trendTitle')}
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis tick={{ fontSize: 11, fill: tickColor }} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="received" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.14} strokeWidth={2} name={t('ov.receivedSeries')} />
                <Area type="monotone" dataKey="resolved" stroke="#10B981" fill="#10B981" fillOpacity={0.14} strokeWidth={2} name={t('ov.resolvedSeries')} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-4 p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            {t('ov.deptWorkload')}
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptWorkload}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis tick={{ fontSize: 11, fill: tickColor }} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="open" fill="#4F46E5" radius={[6, 6, 0, 0]} name={t('ov.openSeries')} />
                <Bar dataKey="resolved" fill="#10B981" radius={[6, 6, 0, 0]} name={t('ov.resolvedSeries')} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-3 p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
            {t('ov.byCategory')}
          </h2>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={categoryChart} dataKey="count" nameKey="name" innerRadius={38} outerRadius={64} paddingAngle={3}>
                  {categoryChart.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600 dark:text-slate-400">
            {severityChart.map((s) => (
              <span key={s.name} className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                {s.name}: <strong>{s.count}</strong>
              </span>
            ))}
          </div>
        </Card>
      </div>

      {/* Recent Priority Queue */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {t('ov.priorityQueue')}
          </h2>
          <Link to="/authority/complaints" className="text-xs font-semibold text-indigo-600 hover:underline">
            {t('ov.viewAllComplaints')}
          </Link>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {criticalQueue.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelected(c)}
              className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50 transition-colors dark:hover:bg-slate-800/50 cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <img src={c.image_url} alt={c.title} className="h-10 w-12 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      {c.complaint_number}
                    </span>
                    <span className="text-[11px] text-slate-400">{c.locality}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{c.title}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <SeverityBadge severity={c.severity} />
                <PriorityBadge score={c.priority_score} level={c.priority_level} />
                <StatusBadge status={c.status} />
              </div>
            </button>
          ))}
        </div>
      </Card>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
