import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isDemoModeActive } from '@/lib/supabase';
import { submitResolutionEvidence, updateComplaintStatus } from '@/services/dataStore';
import { computeComplaintSla } from '@/lib/sla';
import { CATEGORIES, SEVERITY_META } from '@/lib/constants';
import { cn, formatDate, validateAndCompressImage } from '@/lib/utils';
import { CategoryBadge, PriorityBadge, SeverityBadge, SlaBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { AccessibleModal } from '@/components/common/AccessibleModal';
import { DemoBanner, EmptyState } from '@/components/common/Controls';
import { OdometerCounter, TabPillGroup } from '@/components/motion/MotionPrimitives';
import { WorkerTaskDetailModal } from '@/components/worker/WorkerTaskDetailModal';
import { Button, Card, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import type { Complaint, IssueCategory, IssueSeverity } from '@/types/database';

type WorkerTab = 'all' | 'assigned' | 'in_progress' | 'submitted' | 'rework' | 'completed';

export const WorkerPortal: React.FC = () => {
  const { user } = useAuth();
  const {
    complaints,
    workers,
    departments,
    assignments,
    statusHistory,
    resolutionEvidence,
    resolutionReviews,
  } = useData();
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const { t, categoryLabel, severityLabel } = useLanguage();
  const fileRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<WorkerTab>('all');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [uploadTarget, setUploadTarget] = useState<Complaint | null>(null);
  const [afterImage, setAfterImage] = useState('');
  const [afterMeta, setAfterMeta] = useState<{ name: string; sizeLabel: string } | null>(null);
  const [workerNotes, setWorkerNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState('');

  const myWorkerRecord = workers.find((w) => w.profile_id === user?.id);

  // Strict worker isolation: ONLY tasks explicitly assigned to this worker
  // (keeps verified & resolved tasks visible for complete task history).
  const assigned = useMemo(
    () =>
      myWorkerRecord
        ? complaints
            .filter(
              (c) =>
                c.status !== 'withdrawn' &&
                c.status !== 'rejected' &&
                c.assigned_worker_id === myWorkerRecord.id
            )
            .sort((a, b) => b.priority_score - a.priority_score)
        : [],
    [complaints, myWorkerRecord]
  );

  // Pre-compute latest evidence & rejection status per task
  const latestEvidenceByComplaint = useMemo(() => {
    const map = new Map<string, (typeof resolutionEvidence)[number]>();
    for (const ev of resolutionEvidence) {
      const existing = map.get(ev.complaint_id);
      if (!existing || new Date(ev.submitted_at).getTime() > new Date(existing.submitted_at).getTime()) {
        map.set(ev.complaint_id, ev);
      }
    }
    return map;
  }, [resolutionEvidence]);

  const latestAssignmentByComplaint = useMemo(() => {
    const map = new Map<string, (typeof assignments)[number]>();
    for (const a of assignments) {
      const existing = map.get(a.complaint_id);
      if (!existing || new Date(a.created_at).getTime() > new Date(existing.created_at).getTime()) {
        map.set(a.complaint_id, a);
      }
    }
    return map;
  }, [assignments]);

  const isNeedsRework = (c: Complaint) => {
    const ev = latestEvidenceByComplaint.get(c.id);
    return (
      ['assigned', 'in_progress'].includes(c.status) &&
      ev?.review_status === 'rejected'
    );
  };

  // Dynamic statistics calculated strictly from logged-in worker's real records
  const stats = useMemo(
    () => ({
      total: assigned.length,
      newTasks: assigned.filter((c) => c.status === 'assigned').length,
      inProgress: assigned.filter((c) => c.status === 'in_progress').length,
      awaitingVerify: assigned.filter((c) => c.status === 'resolution_submitted').length,
      completed: assigned.filter((c) => ['verified', 'resolved'].includes(c.status)).length,
      rework: assigned.filter(isNeedsRework).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assigned, latestEvidenceByComplaint]
  );

  const filtered = useMemo(() => {
    return assigned.filter((c) => {
      if (tab === 'assigned' && c.status !== 'assigned') return false;
      if (tab === 'in_progress' && c.status !== 'in_progress') return false;
      if (tab === 'submitted' && c.status !== 'resolution_submitted') return false;
      if (tab === 'rework' && !isNeedsRework(c)) return false;
      if (tab === 'completed' && !['verified', 'resolved'].includes(c.status)) return false;
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && c.severity !== severityFilter) return false;
      if (
        query.trim() &&
        !`${c.complaint_number} ${c.title} ${c.locality} ${c.address} ${c.description}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assigned, tab, categoryFilter, severityFilter, query, latestEvidenceByComplaint]);

  const selectedTask = selectedTaskId
    ? assigned.find((c) => c.id === selectedTaskId) ?? null
    : null;

  const handleStartWork = async (c: Complaint) => {
    if (!user) return;
    if (c.status !== 'assigned') {
      toast.error('Only newly assigned tasks can be started.');
      return;
    }
    try {
      await updateComplaintStatus(
        user,
        c.id,
        'in_progress',
        `Field crew ${user.full_name} reached site and started repair.`
      );
      toast.success(t('wp.startedToast', { id: c.complaint_number }));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await validateAndCompressImage(file, 5, 1000);
      setAfterImage(processed.dataUrl);
      setAfterMeta({
        name: file.name,
        sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const closeUploadModal = () => {
    if (submitting) return;
    setUploadTarget(null);
    setAfterImage('');
    setAfterMeta(null);
    setWorkerNotes('');
    setSubmitPhase('');
  };

  const handleSubmitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !uploadTarget || submitting) return;
    if (!['assigned', 'in_progress'].includes(uploadTarget.status)) {
      toast.error('Repair evidence cannot be submitted for this task in its current status.');
      return;
    }
    if (!afterImage) {
      toast.error(t('wp.needPhotoToast'));
      return;
    }
    if (workerNotes.trim().length < 5) {
      toast.error('Please enter brief work completion notes (at least 5 characters).');
      return;
    }
    setSubmitting(true);
    setSubmitPhase('Uploading photo & running verification check…');
    try {
      const ev = await submitResolutionEvidence(user, uploadTarget.id, afterImage, workerNotes);
      const assessmentLabel =
        typeof ev?.ai_assessment_status === 'string' && ev.ai_assessment_status
          ? ev.ai_assessment_status.replace(/_/g, ' ')
          : 'uncertain manual review';
      const confidencePct =
        typeof ev?.ai_confidence === 'number' && Number.isFinite(ev.ai_confidence)
          ? Math.round(ev.ai_confidence * 100)
          : 0;
      toast.success(
        t('wp.submittedToast', {
          status: assessmentLabel,
          pct: confidencePct,
        })
      );
      setUploadTarget(null);
      setAfterImage('');
      setAfterMeta(null);
      setWorkerNotes('');
      setSubmitPhase('');
    } catch (err: any) {
      toast.error(err.message);
      setSubmitPhase('');
    } finally {
      setSubmitting(false);
    }
  };

  const statCards = [
    {
      label: 'Total Assigned',
      value: stats.total,
      icon: ClipboardList,
      tint: 'bg-indigo-50 text-[#5145F5] dark:bg-[#5145F5]/15 dark:text-[#818CF8]',
      targetTab: 'all' as WorkerTab,
    },
    {
      label: 'New Tasks',
      value: stats.newTasks,
      icon: Clock,
      tint: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
      targetTab: 'assigned' as WorkerTab,
    },
    {
      label: 'In Progress',
      value: stats.inProgress,
      icon: Wrench,
      tint: 'bg-amber-50 text-[#F59E0B] dark:bg-[#F59E0B]/15 dark:text-[#FBBF24]',
      targetTab: 'in_progress' as WorkerTab,
    },
    {
      label: 'Awaiting Verify',
      value: stats.awaitingVerify,
      icon: Sparkles,
      tint: 'bg-sky-50 text-sky-600 dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]',
      targetTab: 'submitted' as WorkerTab,
    },
    {
      label: 'Completed',
      value: stats.completed,
      icon: CheckCircle2,
      tint: 'bg-emerald-50 text-[#10B981] dark:bg-[#10B981]/15 dark:text-[#34D399]',
      targetTab: 'completed' as WorkerTab,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('worker.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-[#A1AFC5]">
          {myWorkerRecord
            ? `${myWorkerRecord.designation} · ${myWorkerRecord.zone} · ${myWorkerRecord.completed_count} total completed`
            : t('worker.subtitle')}
        </p>
      </div>

      <DemoBanner />

      {/* 5 Dynamic Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {statCards.map((st) => (
          <Card
            key={st.label}
            role="button"
            tabIndex={0}
            onClick={() => setTab(st.targetTab)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setTab(st.targetTab);
              }
            }}
            className={cn(
              'p-4 cursor-pointer cp-card-hover transition-colors',
              tab === st.targetTab && 'border-[#5145F5] dark:border-[#5145F5]'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A1AFC5]">
                {st.label}
              </p>
              <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', st.tint)}>
                <st.icon className="w-4 h-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              <OdometerCounter value={st.value} />
            </p>
          </Card>
        ))}
      </div>

      {/* Category Tabs */}
      <div className="overflow-x-auto pb-1">
        <TabPillGroup
          layoutId="worker-task-tabs"
          activeId={tab}
          onChange={(id) => setTab(id as WorkerTab)}
          tabs={[
            { id: 'all', label: t('common.all'), count: stats.total },
            { id: 'assigned', label: 'New Assignments', count: stats.newTasks },
            { id: 'in_progress', label: 'In Progress', count: stats.inProgress },
            { id: 'submitted', label: 'Submitted', count: stats.awaitingVerify },
            ...(stats.rework > 0
              ? [{ id: 'rework', label: 'Needs Rework', count: stats.rework }]
              : []),
            { id: 'completed', label: 'Completed', count: stats.completed },
          ]}
        />
      </div>

      {/* Search & Filters */}
      <Card className="p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            placeholder="Search ID, title, locality…"
            className="pl-9 h-9 text-xs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Select
          className="h-9 text-xs"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | IssueCategory)}
          aria-label="Filter tasks by category"
        >
          <option value="all">{t('common.all')} · {t('common.category')}</option>
          {CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>{categoryLabel(cat.id)}</option>
          ))}
        </Select>
        <Select
          className="h-9 text-xs"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as 'all' | IssueSeverity)}
          aria-label="Filter tasks by severity"
        >
          <option value="all">{t('common.all')} · {t('common.severity')}</option>
          {(Object.keys(SEVERITY_META) as IssueSeverity[]).map((sv) => (
            <option key={sv} value={sv}>{severityLabel(sv)}</option>
          ))}
        </Select>
      </Card>

      {/* Task Cards */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="w-6 h-6" />}
          title={assigned.length === 0 ? t('worker.allCompleted') : 'No tasks match this filter'}
          description={
            assigned.length === 0
              ? t('worker.allCompletedDesc')
              : 'Try switching tabs or clearing your search filters.'
          }
        />
      ) : (
        <div
          className={cn(
            'grid gap-5',
            filtered.length === 1 ? 'grid-cols-1 max-w-2xl' : 'grid-cols-1 lg:grid-cols-2'
          )}
        >
          {filtered.map((c) => {
            const latestEv = latestEvidenceByComplaint.get(c.id);
            const latestAssignment = latestAssignmentByComplaint.get(c.id);
            const assignedDateIso = latestAssignment?.created_at || null;
            const latestRejection =
              latestEv && latestEv.review_status === 'rejected'
                ? resolutionReviews.find((r) => r.evidence_id === latestEv.id && r.decision === 'rejected')
                : undefined;
            const needsRework = isNeedsRework(c);
            const sla = computeComplaintSla(
              c,
              statusHistory,
              c.department_id ? deptMap.get(c.department_id) : undefined
            );
            const progressPct =
              c.status === 'resolved'
                ? 100
                : c.status === 'verified'
                  ? 90
                  : c.status === 'resolution_submitted'
                    ? 75
                    : c.status === 'in_progress'
                      ? 50
                      : 25;
            const isClosed = c.status === 'resolved' || c.status === 'verified';

            return (
              <Card
                key={c.id}
                role="button"
                tabIndex={0}
                aria-label={`View task details for ${c.complaint_number}: ${c.title}`}
                onClick={() => setSelectedTaskId(c.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTaskId(c.id);
                  }
                }}
                className={cn(
                  'group overflow-hidden flex flex-col cp-card-hover cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5145F5] hover:border-[#5145F5]/50 dark:hover:border-[#5145F5]/60',
                  sla.isOverdue && !isClosed && 'border-l-4 border-l-[#E5484D]',
                  needsRework && !sla.isOverdue && 'border-l-4 border-l-[#F59E0B]'
                )}
              >
                <div className="relative aspect-[16/9] max-h-56 w-full bg-slate-100 dark:bg-[#0D152B] overflow-hidden">
                  <SafeImage
                    src={c.image_url}
                    alt={c.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <div className="absolute top-3 left-3 flex gap-1.5">
                    <SeverityBadge severity={c.severity} />
                    {needsRework && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50/95 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900 dark:border-[#F59E0B]/50 dark:bg-[#451A03]/90 dark:text-[#FCD34D]">
                        <AlertTriangle className="w-3 h-3" /> Rework
                      </span>
                    )}
                  </div>
                  <div className="absolute top-3 right-3">
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#5145F5] dark:text-[#818CF8]">
                        {c.complaint_number}
                      </span>
                      <StatusBadge status={c.status} />
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white group-hover:text-[#5145F5] dark:group-hover:text-[#818CF8] transition-colors">
                      {c.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-[#A1AFC5] line-clamp-2 leading-relaxed">
                      {c.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-[#A1AFC5] pt-1">
                      <span className="inline-flex items-center gap-1.5 truncate max-w-full">
                        <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                        <span className="truncate">{c.address}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {assignedDateIso
                          ? `Assigned ${formatDate(assignedDateIso)}`
                          : t('wp.reportedAt', { date: formatDate(c.created_at) })}
                      </span>
                    </div>
                    <div className="pt-0.5">
                      <CategoryBadge category={c.category} compact />
                    </div>
                    <div className="pt-2 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} />
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-[#A1AFC5] tabular-nums">
                          {progressPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1E2B4A] overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-500',
                            isClosed
                              ? 'bg-[#10B981]'
                              : sla.isOverdue
                                ? 'bg-[#E5484D]'
                                : c.status === 'resolution_submitted'
                                  ? 'bg-[#38BDF8]'
                                  : c.status === 'in_progress'
                                    ? 'bg-[#F59E0B]'
                                    : 'bg-[#5145F5]'
                          )}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {needsRework && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-[11px] text-rose-800 dark:bg-[#E5484D]/10 dark:border-[#E5484D]/30 dark:text-rose-200 space-y-0.5">
                      <p className="font-semibold">
                        {t('worker.prevRejected')} {latestRejection ? `(${latestRejection.reviewer_name})` : ''}
                      </p>
                      <p>{latestRejection?.comments || t('wp.defaultRework')}</p>
                    </div>
                  )}

                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-[#1E2B4A]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {c.status === 'assigned' && (
                        <Button size="sm" variant="secondary" onClick={() => handleStartWork(c)}>
                          <Wrench className="w-3.5 h-3.5" /> {t('wp.startWork')}
                        </Button>
                      )}
                      {['assigned', 'in_progress'].includes(c.status) && (
                        <Button size="sm" onClick={() => setUploadTarget(c)}>
                          <Camera className="w-3.5 h-3.5" />{' '}
                          {needsRework ? 'Resubmit Proof' : t('wp.uploadProof')}
                        </Button>
                      )}
                      {c.status === 'resolution_submitted' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-[#38BDF8]">
                          <Sparkles className="w-3.5 h-3.5" /> {t('wp.awaitingVerify')}
                        </span>
                      )}
                      {c.status === 'verified' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                          <ShieldCheck className="w-4 h-4" /> Verified
                        </span>
                      )}
                      {c.status === 'resolved' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#34D399]">
                          <CheckCircle2 className="w-4 h-4" /> {t('wp.approvedClosed')}
                        </span>
                      )}
                    </div>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedTaskId(c.id)}
                      className="text-[#5145F5] dark:text-[#818CF8]"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Details
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Read-only/Interactive Task Detail View */}
      <WorkerTaskDetailModal
        complaint={selectedTask}
        department={selectedTask?.department_id ? deptMap.get(selectedTask.department_id) : undefined}
        assignedAt={selectedTask ? latestAssignmentByComplaint.get(selectedTask.id)?.created_at : undefined}
        statusHistory={statusHistory}
        resolutionEvidence={resolutionEvidence}
        resolutionReviews={resolutionReviews}
        onClose={() => setSelectedTaskId(null)}
        onStartWork={handleStartWork}
        onOpenUploadProof={(c) => setUploadTarget(c)}
      />

      {/* Accessible Upload Proof Modal */}
      <AccessibleModal
        open={Boolean(uploadTarget)}
        onClose={closeUploadModal}
        title={uploadTarget ? t('wp.modalTitle', { id: uploadTarget.complaint_number }) : t('wp.modalTitleFallback')}
        subtitle={uploadTarget?.title}
        maxWidthClass="max-w-xl"
      >
        {uploadTarget && (
          <form onSubmit={handleSubmitEvidence} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>{t('wp.beforeTitle')}</Label>
                <SafeImage
                  src={uploadTarget.image_url}
                  alt="Before repair"
                  expandable
                  className="aspect-[16/10] w-full rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t('wp.afterTitle')}</Label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                {afterImage ? (
                  <div className="space-y-2">
                    <img
                      src={afterImage}
                      alt="After repair preview"
                      className="aspect-[16/10] w-full rounded-xl object-cover border-2 border-[#10B981]"
                    />
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 dark:text-[#A1AFC5] truncate">
                        {afterMeta ? `${afterMeta.name} (${afterMeta.sizeLabel})` : 'Photo ready'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={submitting}
                          onClick={() => fileRef.current?.click()}
                        >
                          <RefreshCw className="w-3 h-3" /> Replace
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={submitting}
                          className="text-[#E5484D] hover:bg-rose-50 dark:hover:bg-[#E5484D]/15"
                          onClick={() => {
                            setAfterImage('');
                            setAfterMeta(null);
                          }}
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-xs text-slate-600 hover:border-[#5145F5] cursor-pointer dark:border-[#2A3A61] dark:bg-[#0B1228] dark:text-[#A1AFC5] transition-colors"
                  >
                    <Upload className="w-5 h-5" />
                    <span className="font-medium">{t('wp.uploadBox')}</span>
                    <span className="text-[10px] opacity-75">JPG, PNG, WebP · max 5 MB</span>
                  </button>
                )}
              </div>
            </div>

            {isDemoModeActive && (
              <button
                type="button"
                onClick={() => {
                  const sample =
                    uploadTarget.category === 'streetlight'
                      ? '/images/repaired_streetlight.jpg'
                      : '/images/repaired_road.jpg';
                  setAfterImage(sample);
                  setAfterMeta({ name: 'Demo sample fixture', sizeLabel: 'local' });
                }}
                className="text-[11px] font-medium text-[#5145F5] dark:text-[#818CF8] hover:underline cursor-pointer"
              >
                {t('wp.useDemoSample')}
              </button>
            )}

            <div>
              <Label htmlFor="worker-notes">{t('wp.notesLabel')}</Label>
              <Textarea
                id="worker-notes"
                rows={3}
                required
                minLength={5}
                placeholder={t('wp.notesPlaceholder')}
                value={workerNotes}
                onChange={(e) => setWorkerNotes(e.target.value)}
              />
            </div>

            {submitPhase && (
              <p
                role="status"
                aria-live="polite"
                className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-800 dark:border-[#5145F5]/40 dark:bg-[#5145F5]/10 dark:text-[#A5B4FC]"
              >
                {submitPhase}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" disabled={submitting} onClick={closeUploadModal}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={submitting} variant="success">
                {t('wp.submitBtn')}
              </Button>
            </div>
          </form>
        )}
      </AccessibleModal>
    </div>
  );
};
