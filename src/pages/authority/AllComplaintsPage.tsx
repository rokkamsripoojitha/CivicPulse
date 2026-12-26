import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowUpDown, Download, Eye, Search, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  bulkAssignComplaints,
  bulkUpdateComplaintStatus,
  scopeComplaintsForAuthority,
} from '@/services/dataStore';
import { CATEGORIES, SEVERITY_META, STATUS_META } from '@/lib/constants';
import { exportToCsv, formatDate } from '@/lib/utils';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { CategoryBadge, PriorityBadge, SeverityBadge, SlaBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { computeComplaintSla } from '@/lib/sla';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import type { Complaint, ComplaintStatus, IssueCategory, IssueSeverity } from '@/types/database';

export const AllComplaintsPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints: allComplaints, departments, statusHistory } = useData();
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const { t, categoryLabel, severityLabel, statusLabel } = useLanguage();
  const [params, setParams] = useSearchParams();

  const complaints = useMemo(
    () => (user ? scopeComplaintsForAuthority(user, allComplaints) : []),
    [user, allComplaints]
  );
  const availableDepts = useMemo(
    () =>
      user?.role === 'department_manager' && user.department_id
        ? departments.filter((d) => d.id === user.department_id)
        : departments,
    [user, departments]
  );

  const [query, setQuery] = useState(params.get('q') || '');
  const [category, setCategory] = useState<'all' | IssueCategory>('all');
  const [severity, setSeverity] = useState<'all' | IssueSeverity>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ComplaintStatus>('all');
  const [slaFilter, setSlaFilter] = useState<'all' | 'on_track' | 'at_risk' | 'overdue' | 'escalated'>(
    (params.get('sla') as any) || 'all'
  );
  const [sortBy, setSortBy] = useState<'priority' | 'date' | 'confirmations'>('priority');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDept, setBulkDept] = useState('');
  const [selected, setSelected] = useState<Complaint | null>(null);

  // Open ticket drawer automatically when navigated from notification bell (?open=id)
  useEffect(() => {
    const openId = params.get('open');
    if (openId) {
      const target = complaints.find((c) => c.id === openId);
      if (target) setSelected(target);
      const next = new URLSearchParams(params);
      next.delete('open');
      setParams(next, { replace: true });
    }
  }, [params, complaints, setParams]);

  const filtered = useMemo(() => {
    const list = complaints.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (severity !== 'all' && c.severity !== severity) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (slaFilter !== 'all') {
        const sla = computeComplaintSla(
          c,
          statusHistory,
          c.department_id ? deptMap.get(c.department_id) : undefined
        );
        if (slaFilter === 'overdue' && (!sla.isOverdue || ['resolved', 'withdrawn', 'rejected'].includes(c.status))) return false;
        if (slaFilter === 'escalated' && !sla.isEscalated) return false;
        if (slaFilter === 'at_risk' && sla.status !== 'at_risk') return false;
        if (slaFilter === 'on_track' && sla.status !== 'on_track') return false;
      }
      if (
        query.trim() &&
        !`${c.complaint_number} ${c.title} ${c.locality} ${c.description}`
          .toLowerCase()
          .includes(query.toLowerCase())
      )
        return false;
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === 'priority') return b.priority_score - a.priority_score;
      if (sortBy === 'confirmations') return b.confirmation_count - a.confirmation_count;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [complaints, query, category, severity, statusFilter, slaFilter, sortBy, statusHistory, deptMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleBulkAssign = async () => {
    if (!user || !bulkDept || selectedIds.length === 0) return;
    try {
      const res = await bulkAssignComplaints(user, selectedIds, {
        departmentId: bulkDept,
        notes: 'Bulk assignment (existing compatible workers preserved)',
      });
      toast.success(`Assigned ${res.updated} complaint(s) successfully.`);
      setSelectedIds([]);
      setBulkDept('');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleBulkReview = async () => {
    if (!user || selectedIds.length === 0) return;
    try {
      const res = await bulkUpdateComplaintStatus(
        user,
        selectedIds,
        'under_review',
        'Batch marked under review.'
      );
      toast.success(`Updated ${res.updated} complaint(s) to Under Review.`);
      setSelectedIds([]);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleExport = () => {
    exportToCsv(
      'civicpulse-complaints.csv',
      filtered.map((c) => ({
        ID: c.complaint_number,
        Title: c.title,
        Category: c.category,
        Locality: c.locality,
        Severity: c.severity,
        PriorityScore: c.priority_score,
        Status: c.status,
        Confirmations: c.confirmation_count,
        Department: departments.find((d) => d.id === c.department_id)?.name || '',
        CreatedAt: c.created_at,
      }))
    );
    toast.success('Exported CSV report.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('authority.allComplaintsTitle')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('authority.allComplaintsSubtitle')} ({filtered.length})
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExport}>
          <Download className="w-3.5 h-3.5" /> {t('common.exportCsv')}
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder={t('complaints.searchPlaceholder')}
            className="pl-9 h-9 text-xs"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
          />
        </div>
        <Select className="h-9 text-xs" value={category} onChange={(e) => { setCategory(e.target.value as any); setPage(1); }}>
          <option value="all">{t('common.all')} · {t('common.category')}</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{categoryLabel(c.id)}</option>)}
        </Select>
        <Select className="h-9 text-xs" value={severity} onChange={(e) => { setSeverity(e.target.value as any); setPage(1); }}>
          <option value="all">{t('common.all')} · {t('common.severity')}</option>
          {(Object.keys(SEVERITY_META) as IssueSeverity[]).map((s) => (
            <option key={s} value={s}>{severityLabel(s)}</option>
          ))}
        </Select>
        <Select className="h-9 text-xs" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as any); setPage(1); }}>
          <option value="all">{t('common.all')} · {t('common.status')}</option>
          {(Object.keys(STATUS_META) as ComplaintStatus[]).map((st) => (
            <option key={st} value={st}>{statusLabel(st)}</option>
          ))}
        </Select>
        <Select
          className="h-9 text-xs"
          aria-label={t('sla.filterAria')}
          value={slaFilter}
          onChange={(e) => { setSlaFilter(e.target.value as any); setPage(1); }}
        >
          <option value="all">{t('sla.filterAll')}</option>
          <option value="overdue">{t('sla.filterOverdue')}</option>
          <option value="escalated">{t('sla.filterEscalated')}</option>
          <option value="at_risk">{t('sla.filterAtRisk')}</option>
          <option value="on_track">{t('sla.filterOnTrack')}</option>
        </Select>
        <Select className="h-9 text-xs" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)}>
          <option value="priority">Sort: AI Priority Score</option>
          <option value="date">Sort: Most Recent</option>
          <option value="confirmations">Sort: Most Confirmed</option>
        </Select>
      </Card>

      {/* Bulk action bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 dark:border-indigo-900 dark:bg-indigo-950/40">
          <span className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
            {selectedIds.length} complaint{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Select className="h-8 text-xs w-auto" value={bulkDept} onChange={(e) => setBulkDept(e.target.value)}>
              <option value="">Assign to department…</option>
              {availableDepts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Button size="sm" disabled={!bulkDept} onClick={handleBulkAssign}>Bulk Assign</Button>
            <Button size="sm" variant="outline" onClick={handleBulkReview}>Mark Under Review</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>Clear</Button>
          </div>
        </div>
      )}

      {/* Desktop Table */}
      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="p-3 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all visible complaints"
                    checked={paginated.length > 0 && paginated.every((c) => selectedIds.includes(c.id))}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? paginated.map((c) => c.id) : [])
                    }
                  />
                </th>
                <th className="p-3">ID & Issue</th>
                <th className="p-3">Category</th>
                <th className="p-3">Locality</th>
                <th className="p-3">Severity</th>
                <th className="p-3">
                  <span className="inline-flex items-center gap-1">
                    Priority <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th className="p-3 text-center">Confirms</th>
                <th className="p-3">Department</th>
                <th className="p-3">{t('sla.colHeader')}</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginated.map((c) => {
                const dept = departments.find((d) => d.id === c.department_id);
                const sla = computeComplaintSla(c, statusHistory, dept);
                return (
                  <tr
                    key={c.id}
                    className="hover:bg-indigo-50/35 transition-colors dark:hover:bg-slate-800/40"
                  >
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        aria-label={`Select ${c.complaint_number}`}
                      />
                    </td>
                    <td className="p-3 max-w-[260px]">
                      <div className="flex items-center gap-2.5">
                        <SafeImage
                          src={c.image_url}
                          alt={c.title}
                          compactFallback
                          className="h-9 w-11 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                              {c.complaint_number}
                            </span>
                            {c.is_duplicate_flagged && (
                              <span className="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">
                                DUP
                              </span>
                            )}
                          </div>
                          <p className="font-medium text-slate-900 dark:text-white truncate">{c.title}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3"><CategoryBadge category={c.category} compact /></td>
                    <td className="p-3 text-slate-600 dark:text-slate-300">
                      <p>{c.locality}</p>
                      <p className="text-[10px] text-slate-400">{formatDate(c.created_at)}</p>
                    </td>
                    <td className="p-3"><SeverityBadge severity={c.severity} /></td>
                    <td className="p-3"><PriorityBadge score={c.priority_score} level={c.priority_level} /></td>
                    <td className="p-3 text-center tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-slate-400" /> {c.confirmation_count}
                      </span>
                    </td>
                    <td className="p-3 text-slate-600 dark:text-slate-300">{dept?.code || '—'}</td>
                    <td className="p-3"><SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} compact /></td>
                    <td className="p-3"><StatusBadge status={c.status} /></td>
                    <td className="p-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setSelected(c)}>
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {paginated.map((c) => {
          const dept = departments.find((d) => d.id === c.department_id);
          const sla = computeComplaintSla(c, statusHistory, dept);
          return (
            <Card key={c.id} className="p-3.5 space-y-2.5 cp-card-hover cursor-pointer" onClick={() => setSelected(c)}>
              <div className="flex gap-3">
                <SafeImage
                  src={c.image_url}
                  alt={c.title}
                  compactFallback
                  className="h-16 w-20 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-[#1E2B4A]"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#5145F5] dark:text-[#818CF8]">{c.complaint_number}</span>
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">{c.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-[#A1AFC5]">{c.locality} · {formatDate(c.created_at)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <CategoryBadge category={c.category} compact />
                <SeverityBadge severity={c.severity} />
                <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} compact />
                <StatusBadge status={c.status} />
              </div>
            </Card>
          );
        })}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          Page {page} of {totalPages} ({filtered.length} total)
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      </div>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
