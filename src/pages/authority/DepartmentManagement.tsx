import React, { useMemo, useState } from 'react';
import { Building2, Clock, Mail, Users, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { CategoryBadge, PriorityBadge, SlaBadge, StatusBadge } from '@/components/common/Badges';
import { computeComplaintSla } from '@/lib/sla';
import { Card } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import type { Complaint } from '@/types/database';

export const DepartmentManagement: React.FC = () => {
  const { user } = useAuth();
  const { departments: allDepartments, complaints, workers, statusHistory } = useData();
  const { t } = useLanguage();
  const departments = useMemo(
    () =>
      user?.role === 'department_manager' && user.department_id
        ? allDepartments.filter((d) => d.id === user.department_id)
        : allDepartments,
    [user, allDepartments]
  );
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    departments[0]?.id || ''
  );
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);

  const effectiveDeptId = departments.some((d) => d.id === selectedDeptId)
    ? selectedDeptId
    : departments[0]?.id || '';
  const activeDept = departments.find((d) => d.id === effectiveDeptId);
  const deptComplaints = complaints
    .filter((c) => c.department_id === effectiveDeptId && c.status !== 'withdrawn')
    .sort((a, b) => b.priority_score - a.priority_score);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('dept.title')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('dept.subtitle', { count: departments.length })}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((d) => {
          const dComplaints = complaints.filter((c) => c.department_id === d.id && c.status !== 'withdrawn');
          const openList = dComplaints.filter((c) => !['resolved', 'rejected'].includes(c.status));
          const open = openList.length;
          const overdue = openList.filter((c) => computeComplaintSla(c, statusHistory, d).isOverdue).length;
          const resolved = dComplaints.filter((c) => c.status === 'resolved').length;
          const dWorkers = workers.filter((w) => w.department_id === d.id);
          const isSelected = d.id === selectedDeptId;

          return (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDeptId(d.id)}
              className={cn(
                'rounded-2xl border p-5 text-left transition-all cursor-pointer cp-card',
                isSelected
                  ? 'border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-500/20 dark:bg-indigo-950/30 dark:border-indigo-500'
                  : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900'
              )}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-white text-xs font-bold shadow-sm"
                    style={{ backgroundColor: d.color }}
                  >
                    {d.code}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{d.name}</h3>
                    <p className="text-[11px] text-slate-500">{t('dept.lead', { name: d.manager_name || t('dept.unassigned') })}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <Clock className="w-3 h-3" /> {t('dept.slaTag', { hours: d.sla_hours })}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mb-3">
                {d.description}
              </p>
              <div className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <p className="text-lg font-extrabold text-amber-600 tabular-nums">{open}</p>
                  <p className="text-[10px] text-slate-500">{t('dept.open')}</p>
                </div>
                <div>
                  <p className={cn('text-lg font-extrabold tabular-nums', overdue > 0 ? 'text-rose-600' : 'text-slate-400')}>{overdue}</p>
                  <p className="text-[10px] text-slate-500">{t('dept.overdue')}</p>
                </div>
                <div>
                  <p className="text-lg font-extrabold text-emerald-600 tabular-nums">{resolved}</p>
                  <p className="text-[10px] text-slate-500">{t('dept.resolved')}</p>
                </div>
                <div>
                  <p className="text-lg font-extrabold text-indigo-600 tabular-nums">{dWorkers.length}</p>
                  <p className="text-[10px] text-slate-500">{t('dept.crew')}</p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {activeDept && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-600" /> {t('dept.queueTitle', { name: activeDept.name, count: deptComplaints.length })}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> {activeDept.contact_email}</span>
                <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {t('dept.lead', { name: activeDept.manager_name || t('dept.unassigned') })}</span>
              </div>
            </div>
            <div className="flex gap-1.5">
              {activeDept.categories.map((cat) => <CategoryBadge key={cat} category={cat} compact />)}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {deptComplaints.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">{t('dept.emptyQueue', { name: activeDept.name })}</p>
            ) : (
              deptComplaints.map((c) => {
                const sla = computeComplaintSla(c, statusHistory, activeDept);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedComplaint(c)}
                    className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-600">{c.complaint_number}</span>
                        <span className="text-xs text-slate-400">{c.locality}</span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{c.title}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {c.status === 'resolved' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : c.severity === 'critical' ? (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      ) : null}
                      <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} />
                      <PriorityBadge score={c.priority_score} level={c.priority_level} />
                      <StatusBadge status={c.status} />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Card>
      )}

      <ComplaintDetailDrawer complaint={selectedComplaint} onClose={() => setSelectedComplaint(null)} />
    </div>
  );
};
