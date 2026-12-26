import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Filter,
  Flame,
  Info,
  MapPin,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useChartTheme } from '@/components/charts/chartTheme';
import { scopeComplaintsForAuthority } from '@/services/dataStore';
import {
  computeAreaIntelligence,
  computeComplaintSla,
  isWithinDateRange,
} from '@/lib/sla';
import { CATEGORIES, SEVERITY_META } from '@/lib/constants';
import { InteractiveMap } from '@/components/map/InteractiveMap';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import {
  CategoryBadge,
  PriorityBadge,
  SeverityBadge,
  SlaBadge,
  StatusBadge,
} from '@/components/common/Badges';
import { OdometerCounter } from '@/components/motion/MotionPrimitives';
import { Button, Card, Select } from '@/components/ui/primitives';
import { cn, formatHoursToReadable } from '@/lib/utils';
import type { Complaint, IssueCategory, IssueSeverity } from '@/types/database';

export const WardIntelligencePage: React.FC = () => {
  const { user } = useAuth();
  const { gridStroke, tickColor, tooltipStyle } = useChartTheme();
  const { t, categoryLabel, severityLabel } = useLanguage();
  const { complaints: allComplaints, departments: allDepartments, statusHistory, ready, error } = useData();

  const scopedComplaints = useMemo(
    () => (user ? scopeComplaintsForAuthority(user, allComplaints) : []),
    [user, allComplaints]
  );
  const departments = useMemo(
    () =>
      user?.role === 'department_manager' && user.department_id
        ? allDepartments.filter((d) => d.id === user.department_id)
        : allDepartments,
    [user, allDepartments]
  );
  const deptMap = useMemo(() => new Map(allDepartments.map((d) => [d.id, d])), [allDepartments]);

  const [dateRange, setDateRange] = useState<'all' | '7d' | '30d' | '90d'>('all');
  const [selectedArea, setSelectedArea] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | IssueCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);

  const availableAreas = useMemo(() => {
    const set = new Set<string>();
    scopedComplaints.forEach((c) => {
      if (c.status !== 'withdrawn' && c.locality) set.add(c.locality.trim());
    });
    return Array.from(set).sort();
  }, [scopedComplaints]);

  // Base filtered set (for area comparison charts — excludes area drill-down so bars remain clickable)
  const baseFiltered = useMemo(
    () =>
      scopedComplaints.filter((c) => {
        if (c.status === 'withdrawn' || c.status === 'rejected') return false;
        if (!isWithinDateRange(c.created_at, dateRange)) return false;
        if (severityFilter !== 'all' && c.severity !== severityFilter) return false;
        if (deptFilter !== 'all' && c.department_id !== deptFilter) return false;
        return true;
      }),
    [scopedComplaints, dateRange, severityFilter, deptFilter]
  );

  // Full filtered set (includes interactive area & category drill-downs)
  const drilledComplaints = useMemo(
    () =>
      baseFiltered.filter((c) => {
        if (selectedArea !== 'all' && c.locality.trim() !== selectedArea) return false;
        if (selectedCategory !== 'all' && c.category !== selectedCategory) return false;
        return true;
      }),
    [baseFiltered, selectedArea, selectedCategory]
  );

  const areaRows = useMemo(
    () => computeAreaIntelligence(baseFiltered, statusHistory, allDepartments),
    [baseFiltered, statusHistory, allDepartments]
  );

  const categoryChart = useMemo(
    () =>
      CATEGORIES.map((cat) => {
        const subset = baseFiltered.filter(
          (c) =>
            c.category === cat.id &&
            (selectedArea === 'all' || c.locality.trim() === selectedArea)
        );
        return {
          id: cat.id,
          name: categoryLabel(cat.id, true),
          count: subset.length,
          open: subset.filter((c) => c.status !== 'resolved').length,
          color: cat.color,
        };
      }).filter((d) => d.count > 0),
    [baseFiltered, selectedArea, categoryLabel]
  );

  const summary = useMemo(() => {
    const resolved = drilledComplaints.filter((c) => c.status === 'resolved');
    let overdue = 0;
    let escalated = 0;
    for (const c of drilledComplaints) {
      if (c.status === 'resolved') continue;
      const sla = computeComplaintSla(
        c,
        statusHistory,
        c.department_id ? deptMap.get(c.department_id) : undefined
      );
      if (sla.isOverdue) overdue += 1;
      if (sla.isEscalated) escalated += 1;
    }
    const avgHours = resolved.length
      ? resolved.reduce(
          (s, r) =>
            s +
            Math.max(
              0.5,
              (new Date(r.resolved_at || r.updated_at).getTime() - new Date(r.created_at).getTime()) /
                3_600_000
            ),
          0
        ) / resolved.length
      : null;
    const rate = drilledComplaints.length
      ? Math.round((resolved.length / drilledComplaints.length) * 100)
      : null;
    return {
      areas: new Set(drilledComplaints.map((c) => c.locality)).size,
      total: drilledComplaints.length,
      resolved: resolved.length,
      overdue,
      escalated,
      avgHours,
      rate,
    };
  }, [drilledComplaints, statusHistory, deptMap]);

  const mapCenter: [number, number] = useMemo(() => {
    if (selectedArea !== 'all') {
      const match = areaRows.find((r) => r.area === selectedArea);
      if (match) return [match.centerLat, match.centerLng];
    }
    if (drilledComplaints.length > 0) {
      return [
        drilledComplaints.reduce((s, c) => s + c.latitude, 0) / drilledComplaints.length,
        drilledComplaints.reduce((s, c) => s + c.longitude, 0) / drilledComplaints.length,
      ];
    }
    return [17.4401, 78.415];
  }, [selectedArea, areaRows, drilledComplaints]);

  const hasFilters =
    dateRange !== 'all' ||
    selectedArea !== 'all' ||
    selectedCategory !== 'all' ||
    severityFilter !== 'all' ||
    deptFilter !== 'all';

  if (!ready) {
    return (
      <div role="status" aria-live="polite" className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
          ))}
        </div>
        <p className="text-xs text-slate-500">{t('ward.loading')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {t('ward.loadError', { error })}
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <MapPin className="w-6 h-6 text-indigo-600" /> {t('ward.title')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('ward.subtitle')}
          </p>
        </div>
        {hasFilters && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDateRange('all');
              setSelectedArea('all');
              setSelectedCategory('all');
              setSeverityFilter('all');
              setDeptFilter('all');
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" /> {t('ward.resetFilters')}
          </Button>
        )}
      </div>

      {/* Transparent Missing-Data Disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
        <span>
          <strong className="text-slate-900 dark:text-white">{t('ward.dataNoticeTitle')}</strong> {t('ward.dataNoticeBody')}
        </span>
      </div>

      {/* Filters Bar */}
      <Card className="p-3.5 grid grid-cols-2 md:grid-cols-5 gap-2.5">
        <Select
          aria-label={t('date.rangeAria')}
          className="h-9 text-xs"
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value as 'all' | '7d' | '30d' | '90d')}
        >
          <option value="all">{t('date.all')}</option>
          <option value="7d">{t('date.7d')}</option>
          <option value="30d">{t('date.30d')}</option>
          <option value="90d">{t('date.90d')}</option>
        </Select>
        <Select
          aria-label={t('ward.filterAreaAria')}
          className="h-9 text-xs"
          value={selectedArea}
          onChange={(e) => setSelectedArea(e.target.value)}
        >
          <option value="all">{t('ward.allAreas', { count: availableAreas.length })}</option>
          {availableAreas.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </Select>
        <Select
          aria-label={t('ward.filterSeverityAria')}
          className="h-9 text-xs"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as 'all' | IssueSeverity)}
        >
          <option value="all">{t('ward.allSeverities')}</option>
          {(Object.keys(SEVERITY_META) as IssueSeverity[]).map((sv) => (
            <option key={sv} value={sv}>{severityLabel(sv)}</option>
          ))}
        </Select>
        <Select
          aria-label={t('ward.filterDeptAria')}
          className="h-9 text-xs"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
        >
          <option value="all">{t('ward.allDepartments')}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </Select>
        <Select
          aria-label={t('ward.filterCatAria')}
          className="h-9 text-xs col-span-2 md:col-span-1"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value as 'all' | IssueCategory)}
        >
          <option value="all">{t('ward.allCategories')}</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{categoryLabel(c.id, true)}</option>
          ))}
        </Select>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          { label: t('ward.kpiAreas'), value: summary.areas, icon: MapPin, color: 'text-indigo-600' },
          { label: t('ward.kpiComplaints'), value: summary.total, icon: Filter, color: 'text-slate-700 dark:text-slate-200' },
          { label: t('ward.kpiOverdue'), value: summary.overdue, icon: AlertTriangle, color: 'text-rose-600' },
          { label: t('ward.kpiEscalated'), value: summary.escalated, icon: Flame, color: 'text-purple-600' },
          {
            label: t('ward.kpiRate'),
            text: summary.rate !== null ? `${summary.rate}%` : '—',
            sub: summary.avgHours !== null ? t('ward.kpiAvgSub', { time: formatHoursToReadable(summary.avgHours) }) : t('ward.kpiNoResolved'),
            icon: CheckCircle2,
            color: 'text-emerald-600',
          },
        ].map((k) => (
          <Card key={k.label} className="p-4 cp-card-hover">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{k.label}</span>
              <k.icon className={cn('w-4 h-4', k.color)} />
            </div>
            <p className={cn('mt-2 text-2xl font-extrabold tabular-nums', k.color)}>
              {'text' in k ? k.text : <OdometerCounter value={k.value!} />}
            </p>
            {'sub' in k && <p className="mt-0.5 text-[10px] text-slate-400">{k.sub}</p>}
          </Card>
        ))}
      </div>

      {/* Interactive Drill-Down Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('ward.areaChartTitle')}
            </h2>
            {selectedArea !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedArea('all')}
                className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                {t('ward.showAllAreas')}
              </button>
            )}
          </div>
          {areaRows.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">{t('ward.noMatch')}</p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={areaRows.slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="area" tick={{ fontSize: 10, fill: tickColor }} interval={0} angle={-18} textAnchor="end" height={54} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11, color: tickColor }} />
                  <Bar
                    dataKey="open"
                    name={t('ward.seriesOpen')}
                    fill="#4F46E5"
                    radius={[5, 5, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const area = data?.area;
                      if (area) setSelectedArea((prev) => (prev === area ? 'all' : area));
                    }}
                  />
                  <Bar
                    dataKey="overdue"
                    name={t('ward.seriesOverdue')}
                    fill="#E11D48"
                    radius={[5, 5, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const area = data?.area;
                      if (area) setSelectedArea((prev) => (prev === area ? 'all' : area));
                    }}
                  />
                  <Bar
                    dataKey="resolved"
                    name={t('ward.seriesResolved')}
                    fill="#10B981"
                    radius={[5, 5, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const area = data?.area;
                      if (area) setSelectedArea((prev) => (prev === area ? 'all' : area));
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {selectedArea !== 'all' ? t('ward.catChartInArea', { area: selectedArea }) : t('ward.catChartTitle')}
            </h2>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                {t('ward.allCatsLink')}
              </button>
            )}
          </div>
          {categoryChart.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">{t('ward.noCatData')}</p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChart} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar
                    dataKey="count"
                    name={t('ward.seriesReports')}
                    radius={[0, 6, 6, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const id = data?.id as IssueCategory | undefined;
                      if (id) setSelectedCategory((prev) => (prev === id ? 'all' : id));
                    }}
                  >
                    {categoryChart.map((entry) => (
                      <Cell
                        key={entry.id}
                        fill={entry.color}
                        fillOpacity={selectedCategory === 'all' || selectedCategory === entry.id ? 1 : 0.3}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Synced Map + Area Ranking Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-6 p-4 space-y-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-indigo-600" /> {t('ward.mapTitle', { count: drilledComplaints.length })}
          </h2>
          <InteractiveMap
            complaints={drilledComplaints}
            center={mapCenter}
            zoom={selectedArea === 'all' ? 12 : 14}
            height="360px"
            showClusters={true}
            colorMode="severity"
            selectedId={selectedComplaint?.id}
            onSelectComplaint={setSelectedComplaint}
          />
        </Card>

        <Card className="xl:col-span-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('ward.rankingTitle')}
            </h2>
            <p className="text-[11px] text-slate-500">{t('ward.rankingSub')}</p>
          </div>
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">{t('ward.colArea')}</th>
                  <th className="px-3 py-2.5 text-right">{t('ward.colOpen')}</th>
                  <th className="px-3 py-2.5 text-right">{t('ward.colOverdue')}</th>
                  <th className="px-3 py-2.5 text-right">{t('ward.colRate')}</th>
                  <th className="px-3 py-2.5 text-right">{t('ward.colAvgTime')}</th>
                  <th className="px-4 py-2.5">{t('ward.colTopIssue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {areaRows.map((row) => (
                  <tr
                    key={row.area}
                    onClick={() => setSelectedArea((prev) => (prev === row.area ? 'all' : row.area))}
                    className={cn(
                      'cursor-pointer transition-colors hover:bg-indigo-50/50 dark:hover:bg-slate-800/60',
                      selectedArea === row.area && 'bg-indigo-50 dark:bg-indigo-950/40'
                    )}
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.area}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{row.open}</td>
                    <td className={cn('px-3 py-2.5 text-right tabular-nums font-bold', row.overdue > 0 ? 'text-rose-600' : 'text-slate-400')}>
                      {row.overdue}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {row.resolutionRate !== null ? `${row.resolutionRate}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {row.avgResolutionHours !== null ? formatHoursToReadable(row.avgResolutionHours) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.topCategory ? <CategoryBadge category={row.topCategory} compact /> : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Matching Complaints Drill-Down */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {t('ward.matchingTitle', { count: drilledComplaints.length })}
          </h2>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {selectedArea !== 'all' && (
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {t('ward.chipArea', { area: selectedArea })}
              </span>
            )}
            {selectedCategory !== 'all' && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {t('ward.chipCategory', { category: categoryLabel(selectedCategory, true) })}
              </span>
            )}
          </div>
        </div>
        {drilledComplaints.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">{t('ward.noDrillMatch')}</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
            {drilledComplaints
              .slice()
              .sort((a, b) => b.priority_score - a.priority_score)
              .map((c) => {
                const sla = computeComplaintSla(
                  c,
                  statusHistory,
                  c.department_id ? deptMap.get(c.department_id) : undefined
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedComplaint(c)}
                    className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          {c.complaint_number}
                        </span>
                        <span className="text-[11px] text-slate-500">{c.locality}</span>
                        <CategoryBadge category={c.category} compact />
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {c.title}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} />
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

      <ComplaintDetailDrawer complaint={selectedComplaint} onClose={() => setSelectedComplaint(null)} />
    </div>
  );
};
