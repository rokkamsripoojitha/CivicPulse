import React, { useMemo, useState } from 'react';
import { Flame, Layers, MapPin, Search } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { scopeComplaintsForAuthority } from '@/services/dataStore';
import { computeComplaintSla, isWithinDateRange } from '@/lib/sla';
import { CATEGORIES, HYDERABAD_LOCALITIES, SEVERITY_META } from '@/lib/constants';
import { InteractiveMap, SeverityMapLegend } from '@/components/map/InteractiveMap';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { PriorityBadge, SeverityBadge, SlaBadge, StatusBadge } from '@/components/common/Badges';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import type { Complaint, IssueCategory, IssueSeverity } from '@/types/database';

export const LiveIssueMapPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints: allComplaints, departments: allDepartments, statusHistory } = useData();
  const { t, categoryLabel, severityLabel } = useLanguage();
  const deptMap = useMemo(() => new Map(allDepartments.map((d) => [d.id, d])), [allDepartments]);
  const complaints = useMemo(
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
  const [locality, setLocality] = useState('all');
  const [category, setCategory] = useState<'all' | IssueCategory>('all');
  const [severity, setSeverity] = useState<'all' | IssueSeverity>('all');
  const [departmentId, setDepartmentId] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('open');
  const [dateRange, setDateRange] = useState<'all' | '7d' | '30d' | '90d'>('all');
  const [slaFilter, setSlaFilter] = useState<'all' | 'overdue' | 'at_risk' | 'escalated'>('all');
  const [search, setSearch] = useState('');
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showClusters, setShowClusters] = useState(true);
  const [colorMode, setColorMode] = useState<'category' | 'severity'>('severity');
  const [selected, setSelected] = useState<Complaint | null>(null);

  const filtered = useMemo(() => {
    return complaints.filter((c) => {
      if (c.status === 'withdrawn') return false;
      if (locality !== 'all' && c.locality !== locality) return false;
      if (category !== 'all' && c.category !== category) return false;
      if (severity !== 'all' && c.severity !== severity) return false;
      if (departmentId !== 'all' && c.department_id !== departmentId) return false;
      if (statusFilter === 'open' && c.status === 'resolved') return false;
      if (statusFilter === 'resolved' && c.status !== 'resolved') return false;
      if (!isWithinDateRange(c.created_at, dateRange)) return false;
      if (slaFilter !== 'all') {
        const sla = computeComplaintSla(
          c,
          statusHistory,
          c.department_id ? deptMap.get(c.department_id) : undefined
        );
        if (slaFilter === 'overdue' && (!sla.isOverdue || ['resolved', 'withdrawn', 'rejected'].includes(c.status))) return false;
        if (slaFilter === 'at_risk' && sla.status !== 'at_risk') return false;
        if (slaFilter === 'escalated' && !sla.isEscalated) return false;
      }
      if (
        search.trim() &&
        !`${c.title} ${c.complaint_number} ${c.locality} ${c.address}`
          .toLowerCase()
          .includes(search.toLowerCase())
      )
        return false;
      return true;
    });
  }, [complaints, locality, category, severity, departmentId, statusFilter, dateRange, slaFilter, search, statusHistory, deptMap]);

  const mapCenter: [number, number] = useMemo(() => {
    if (locality !== 'all') {
      const found = HYDERABAD_LOCALITIES.find((l) => l.name === locality);
      if (found) return [found.lat, found.lng];
    }
    return [17.4401, 78.415];
  }, [locality]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('map.title')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('map.subtitle', { count: filtered.length })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={showClusters ? 'secondary' : 'outline'}
            onClick={() => setShowClusters((v) => !v)}
          >
            <Layers className="w-3.5 h-3.5" /> {t('map.clusters')}
          </Button>
          <Button
            size="sm"
            variant={showHeatmap ? 'danger' : 'outline'}
            onClick={() => setShowHeatmap((v) => !v)}
          >
            <Flame className="w-3.5 h-3.5" /> {t('ov.heatmap')}
          </Button>
          <Select
            value={colorMode}
            onChange={(e) => setColorMode(e.target.value as 'category' | 'severity')}
            className="w-auto h-8 text-xs"
            aria-label={t('map.colorModeAria')}
          >
            <option value="severity">{t('map.colorSeverity')}</option>
            <option value="category">{t('map.colorCategory')}</option>
          </Select>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3.5 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5">
        <div className="relative col-span-2 md:col-span-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder={t('map.searchPlaceholder')}
            className="h-9 pl-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select className="h-9 text-xs" value={locality} onChange={(e) => setLocality(e.target.value)}>
          <option value="all">{t('map.allLocalities')}</option>
          {HYDERABAD_LOCALITIES.map((l) => (
            <option key={l.name} value={l.name}>{l.name}</option>
          ))}
        </Select>
        <Select className="h-9 text-xs" value={category} onChange={(e) => setCategory(e.target.value as any)}>
          <option value="all">{t('map.allCategories')}</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{categoryLabel(c.id, true)}</option>
          ))}
        </Select>
        <Select className="h-9 text-xs" value={severity} onChange={(e) => setSeverity(e.target.value as any)}>
          <option value="all">{t('map.allSeverities')}</option>
          {(Object.keys(SEVERITY_META) as IssueSeverity[]).map((sv) => (
            <option key={sv} value={sv}>{severityLabel(sv)}</option>
          ))}
        </Select>
        <Select className="h-9 text-xs" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
          <option value="all">{t('map.allDepartments')}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </Select>
        <Select className="h-9 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}>
          <option value="open">{t('map.statusOpen')}</option>
          <option value="all">{t('map.statusAll')}</option>
          <option value="resolved">{t('map.statusResolved')}</option>
        </Select>
        <Select className="h-9 text-xs" aria-label={t('sla.filterAria')} value={slaFilter} onChange={(e) => setSlaFilter(e.target.value as any)}>
          <option value="all">{t('sla.filterAllShort')}</option>
          <option value="overdue">{t('sla.overdue')}</option>
          <option value="at_risk">{t('sla.atRisk')}</option>
          <option value="escalated">{t('sla.escalated')}</option>
        </Select>
        <Select className="h-9 text-xs" aria-label={t('date.rangeAria')} value={dateRange} onChange={(e) => setDateRange(e.target.value as any)}>
          <option value="all">{t('date.all')}</option>
          <option value="7d">{t('date.7dShort')}</option>
          <option value="30d">{t('date.30dShort')}</option>
          <option value="90d">{t('date.90dShort')}</option>
        </Select>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <InteractiveMap
            complaints={filtered}
            center={mapCenter}
            zoom={locality === 'all' ? 12 : 14}
            height="560px"
            showClusters={showClusters}
            showHeatmap={showHeatmap}
            colorMode={colorMode}
            selectedId={selected?.id}
            onSelectComplaint={setSelected}
          />
          <div className="mt-2 px-1">
            {colorMode === 'severity' ? (
              <SeverityMapLegend showOverdueRing />
            ) : (
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                {CATEGORIES.map((c) => (
                  <span key={c.id} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                    {categoryLabel(c.id, true)}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full ring-2 ring-rose-500/70 bg-slate-300 dark:bg-slate-600" />
                  {t('sla.overdueRingLegend')}
                </span>
              </div>
            )}
          </div>
        </div>

        <Card className="xl:col-span-4 flex flex-col max-h-[590px]">
          <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t('map.filteredQueue', { count: filtered.length })}
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((c) => {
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
                  className="w-full p-3.5 text-left hover:bg-indigo-50/40 dark:hover:bg-slate-800/60 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-indigo-600">{c.complaint_number}</span>
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">{c.title}</p>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <MapPin className="w-3 h-3" /> {c.locality}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} />
                    <SeverityBadge severity={c.severity} />
                    <StatusBadge status={c.status} />
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
