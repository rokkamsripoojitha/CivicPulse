import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Scale,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useChartTheme } from '@/components/charts/chartTheme';
import { isDemoModeActive } from '@/lib/supabase';
import { computeAreaIntelligence, computeComplaintSla } from '@/lib/sla';
import { formatDate, formatHoursToReadable } from '@/lib/utils';
import { CategoryBadge } from '@/components/common/Badges';
import { OdometerCounter } from '@/components/motion/MotionPrimitives';
import { Card } from '@/components/ui/primitives';

export const PublicAccountability: React.FC = () => {
  const { gridStroke, tickColor, tooltipStyle } = useChartTheme();
  const { departments, complaints, feedback, statusHistory, ready, error } = useData();
  const { t } = useLanguage();

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const publicComplaints = useMemo(
    () => complaints.filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected'),
    [complaints]
  );

  // City-wide privacy-safe summary derived strictly from actual stored records
  const overview = useMemo(() => {
    const resolved = publicComplaints.filter((c) => c.status === 'resolved');
    const pending = publicComplaints.filter((c) => c.status !== 'resolved');
    const overdue = pending.filter((c) => {
      const sla = computeComplaintSla(
        c,
        statusHistory,
        c.department_id ? deptMap.get(c.department_id) : undefined
      );
      return sla.isOverdue;
    });
    const avgHours = resolved.length
      ? resolved.reduce(
          (s, c) =>
            s +
            Math.max(
              0.5,
              (new Date(c.resolved_at || c.updated_at).getTime() -
                new Date(c.created_at).getTime()) /
                3_600_000
            ),
          0
        ) / resolved.length
      : null;
    const rate = publicComplaints.length
      ? Math.round((resolved.length / publicComplaints.length) * 100)
      : null;
    return {
      total: publicComplaints.length,
      resolved: resolved.length,
      pending: pending.length,
      overdue: overdue.length,
      avgHours,
      rate,
    };
  }, [publicComplaints, statusHistory, deptMap]);

  const cards = useMemo(() => {
    return departments.map((d) => {
      const list = publicComplaints.filter((c) => c.department_id === d.id);
      const resolved = list.filter((c) => c.status === 'resolved');
      const pending = list.filter((c) => c.status !== 'resolved');
      const overdue = pending.filter((c) =>
        computeComplaintSla(c, statusHistory, d).isOverdue
      );
      const avgHours = resolved.length
        ? resolved.reduce(
            (s, c) =>
              s +
              Math.max(
                0.5,
                (new Date(c.resolved_at || c.updated_at).getTime() -
                  new Date(c.created_at).getTime()) /
                  3_600_000
              ),
            0
          ) / resolved.length
        : 0;
      const dFeedback = feedback.filter((f) => list.some((c) => c.id === f.complaint_id));
      const satisfaction: number | null = dFeedback.length
        ? dFeedback.reduce((s, f) => s + f.rating, 0) / dFeedback.length
        : null;

      const rate: number | null = list.length ? resolved.length / list.length : null;

      let score: number | null = null;
      if (rate !== null) {
        const slaScore = pending.length > 0 ? 1 - overdue.length / pending.length : 1;
        if (satisfaction !== null) {
          score = Math.min(100, Math.round(rate * 45 + slaScore * 30 + (satisfaction / 5) * 25));
        } else {
          score = Math.min(100, Math.round(rate * 60 + slaScore * 40));
        }
      }

      return {
        dept: d,
        received: list.length,
        resolved: resolved.length,
        pending: pending.length,
        overdue: overdue.length,
        avgHours,
        satisfaction,
        score,
      };
    });
  }, [departments, publicComplaints, feedback, statusHistory]);

  const areaStats = useMemo(
    () => computeAreaIntelligence(publicComplaints, statusHistory, departments).slice(0, 10),
    [publicComplaints, statusHistory, departments]
  );

  // Strictly public-safe resolved showcase (NO citizen name/email/phone/internal notes/exact street address)
  const recentResolutions = useMemo(
    () =>
      publicComplaints
        .filter((c) => c.status === 'resolved')
        .sort(
          (a, b) =>
            new Date(b.resolved_at || b.updated_at).getTime() -
            new Date(a.resolved_at || a.updated_at).getTime()
        )
        .slice(0, 6)
        .map((c) => {
          const dept = c.department_id ? deptMap.get(c.department_id) : undefined;
          const resolutionHours = Math.max(
            0.5,
            (new Date(c.resolved_at || c.updated_at).getTime() -
              new Date(c.created_at).getTime()) /
              3_600_000
          );
          return {
            id: c.id,
            complaintNumber: c.complaint_number,
            title: c.title,
            category: c.category,
            locality: c.locality,
            deptName: dept?.name || t('pub.generalMaint'),
            deptColor: dept?.color || '#64748B',
            resolvedAt: c.resolved_at || c.updated_at,
            resolutionHours,
          };
        }),
    [publicComplaints, deptMap]
  );

  if (!ready) {
    return (
      <div role="status" aria-live="polite" className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
          ))}
        </div>
        <p className="text-xs text-slate-500">{t('pub.loading')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {t('pub.loadError', { error })}
        </div>
      )}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Scale className="w-6 h-6 text-indigo-600" /> {t('authority.accountabilityTitle')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('authority.accountabilitySubtitle')}
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
        <span>
          <strong className="text-slate-900 dark:text-white">{t('acct.disclaimerTitle')}</strong>{' '}
          {isDemoModeActive ? t('acct.disclaimerDemo') : t('acct.disclaimerLive')} {t('pub.privacyNote')}
        </span>
      </div>

      {/* City-wide Public Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <Card className="p-4 cp-card-hover">
          <p className="text-xs font-medium text-slate-500">{t('pub.kpiTotal')}</p>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            <OdometerCounter value={overview.total} />
          </p>
        </Card>
        <Card className="p-4 cp-card-hover">
          <p className="text-xs font-medium text-slate-500">{t('pub.kpiResolved')}</p>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-600 tabular-nums">
            <OdometerCounter value={overview.resolved} />
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {overview.rate !== null ? t('pub.rateSub', { pct: overview.rate }) : t('pub.noDataYet')}
          </p>
        </Card>
        <Card className="p-4 cp-card-hover">
          <p className="text-xs font-medium text-slate-500">{t('pub.kpiPending')}</p>
          <p className="mt-1.5 text-2xl font-extrabold text-amber-600 tabular-nums">
            <OdometerCounter value={overview.pending} />
          </p>
        </Card>
        <Card className="p-4 cp-card-hover">
          <p className="text-xs font-medium text-slate-500">{t('pub.kpiOverdue')}</p>
          <p className="mt-1.5 text-2xl font-extrabold text-rose-600 tabular-nums">
            <OdometerCounter value={overview.overdue} />
          </p>
        </Card>
        <Card className="p-4 cp-card-hover col-span-2 md:col-span-1">
          <p className="text-xs font-medium text-slate-500">{t('pub.kpiAvgTime')}</p>
          <p className="mt-1.5 text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {overview.avgHours !== null ? formatHoursToReadable(overview.avgHours) : '—'}
          </p>
        </Card>
      </div>

      {/* Department Performance Scorecards */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {t('pub.deptHeading')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((item) => (
            <Card key={item.dept.id} className="p-5 space-y-4 cp-card-hover">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className="inline-block rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                    style={{ backgroundColor: item.dept.color }}
                  >
                    {item.dept.code}
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                    {item.dept.name}
                  </h3>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {item.score !== null ? item.score : '—'}
                  </p>
                  <p className="text-[10px] uppercase font-semibold text-slate-400">
                    {item.score !== null
                      ? isDemoModeActive
                        ? t('authority.demoIndex')
                        : t('authority.serviceIndex')
                      : t('common.noData')}
                  </p>
                </div>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${item.score ?? 0}%`, backgroundColor: item.dept.color }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                  <p className="text-[10px] text-slate-500">{t('authority.receivedResolved')}</p>
                  <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    {item.received} / {item.resolved}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                  <p className="text-[10px] text-slate-500">{t('authority.avgResolution')}</p>
                  <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-indigo-500" />
                    {item.resolved > 0 ? formatHoursToReadable(item.avgHours) : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                  <p className="text-[10px] text-slate-500">{t('authority.pendingOverdue')}</p>
                  <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    {item.pending} /{' '}
                    <span className={item.overdue > 0 ? 'text-rose-600' : ''}>{item.overdue}</span>
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                  <p className="text-[10px] text-slate-500">{t('authority.citizenSatisfaction')}</p>
                  <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {item.satisfaction !== null
                      ? `${item.satisfaction.toFixed(1)} / 5.0`
                      : t('authority.noRatings')}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Area-Wise Breakdown Chart + Recent Verified Resolutions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6 p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-indigo-600" /> {t('pub.areaChartHeading')}
          </h2>
          {areaStats.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">{t('pub.noAreaRecords')}</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={areaStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="area" tick={{ fontSize: 10, fill: tickColor }} interval={0} angle={-18} textAnchor="end" height={52} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11, color: tickColor }} />
                  <Bar dataKey="resolved" stackId="a" fill="#10B981" name={t('ward.seriesResolved')} />
                  <Bar dataKey="open" stackId="a" fill="#4F46E5" name={t('ward.seriesOpen')} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> {t('pub.recentHeading')}
          </h2>
          {recentResolutions.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              {t('pub.noRecent')}
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {recentResolutions.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {r.complaintNumber}
                      </span>
                      <CategoryBadge category={r.category} compact />
                    </div>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {t('pub.resolvedOn', { date: formatDate(r.resolvedAt), duration: formatHoursToReadable(r.resolutionHours) })}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mt-1 line-clamp-1">
                    {r.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {r.locality}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[9px] font-bold text-white"
                      style={{ backgroundColor: r.deptColor }}
                    >
                      {r.deptName}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
