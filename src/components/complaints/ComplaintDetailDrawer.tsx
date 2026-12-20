import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import {
  X,
  MapPin,
  Calendar,
  Building2,
  User,
  Users,
  ThumbsUp,
  CheckCircle2,
  MessageSquare,
  Send,
  Sparkles,
  ShieldAlert,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  addComplaintComment,
  assignComplaint,
  canManageDepartment,
  overridePriority,
  toggleCommunityConfirmation,
  updateComplaintStatus,
} from '@/services/dataStore';
import { STATUS_META, TIMELINE_STEPS } from '@/lib/constants';
import { drawerSlide } from '@/lib/animations';
import { cn, formatDateTime, maskAddressForPublic } from '@/lib/utils';
import type { Complaint, ComplaintStatus } from '@/types/database';
import { CategoryBadge, PriorityBadge, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { Button, Input, Select, Textarea } from '@/components/ui/primitives';

interface ComplaintDetailDrawerProps {
  complaint: Complaint | null;
  onClose: () => void;
}

export const ComplaintDetailDrawer: React.FC<ComplaintDetailDrawerProps> = ({
  complaint: initialComplaint,
  onClose,
}) => {
  const { user } = useAuth();
  const { complaints, departments, workers, statusHistory, confirmations, comments, resolutionEvidence } =
    useData();
  const { t, statusLabel, roleLabel } = useLanguage();

  const [commentText, setCommentText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [assignDept, setAssignDept] = useState('');
  const [assignWorker, setAssignWorker] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [nextStatus, setNextStatus] = useState<ComplaintStatus | ''>('');
  const [statusNote, setStatusNote] = useState('');
  const [overrideScore, setOverrideScore] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [busy, setBusy] = useState(false);

  // Pull freshest complaint object from reactive store
  const complaint = initialComplaint
    ? complaints.find((c) => c.id === initialComplaint.id) || initialComplaint
    : null;

  // Reset form state whenever a different complaint is opened (prevents stale leaks!)
  useEffect(() => {
    setCommentText('');
    setIsInternal(false);
    setAssignDept(complaint?.department_id || '');
    setAssignWorker(complaint?.assigned_worker_id || '');
    setAssignNote('');
    setNextStatus('');
    setStatusNote('');
    setOverrideScore('');
    setOverrideReason('');
  }, [complaint?.id]);

  // Escape key closes drawer
  useEffect(() => {
    if (!complaint) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [complaint, onClose]);

  const isAuthority = user?.role === 'admin' || user?.role === 'department_manager';
  const canManageThisComplaint = user ? canManageDepartment(user, complaint?.department_id) : false;
  const isOwner = user?.id === complaint?.citizen_id;

  const targetDeptId = assignDept || complaint?.department_id || '';
  const deptWorkers = targetDeptId
    ? workers.filter((w) => w.department_id === targetDeptId)
    : workers;

  const history = complaint
    ? statusHistory
        .filter((h) => h.complaint_id === complaint.id)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    : [];

  const myConfirmed = complaint
    ? confirmations.some((cf) => cf.complaint_id === complaint.id && cf.user_id === user?.id)
    : false;

  const visibleComments = complaint
    ? comments.filter(
        (cm) => cm.complaint_id === complaint.id && (!cm.is_internal || isAuthority)
      )
    : [];

  const evidenceList = complaint
    ? resolutionEvidence.filter((e) => e.complaint_id === complaint.id)
    : [];

  const dept = complaint ? departments.find((d) => d.id === complaint.department_id) : undefined;
  const assignedWorker = complaint
    ? workers.find((w) => w.id === complaint.assigned_worker_id)
    : undefined;

  const handleConfirm = async () => {
    if (!user || !complaint) return;
    try {
      const res = await toggleCommunityConfirmation(user, complaint.id);
      toast.success(res.confirmed ? t('drw.confirmAddedToast') : t('drw.confirmRemovedToast'));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !complaint || !commentText.trim()) return;
    await addComplaintComment(user, complaint.id, commentText, isInternal);
    setCommentText('');
    toast.success(t('drw.commentPostedToast'));
  };

  const handleAssign = async () => {
    if (!user || !complaint) return;
    const targetDept = assignDept || complaint.department_id || departments[0]?.id;
    if (!targetDept) return;
    setBusy(true);
    try {
      await assignComplaint(user, complaint.id, {
        departmentId: targetDept,
        workerId: assignWorker || null,
        notes: assignNote,
      });
      setAssignNote('');
      toast.success(t('drw.assignedToast'));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async () => {
    if (!user || !complaint || !nextStatus) return;
    setBusy(true);
    try {
      await updateComplaintStatus(user, complaint.id, nextStatus, statusNote || `Moved to ${STATUS_META[nextStatus].label}`);
      setStatusNote('');
      setNextStatus('');
      toast.success(t('drw.statusUpdatedToast'));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleOverride = async () => {
    if (!user || !complaint || !overrideScore) return;
    setBusy(true);
    try {
      await overridePriority(user, complaint.id, Number(overrideScore), overrideReason);
      setOverrideScore('');
      setOverrideReason('');
      toast.success(t('drw.overrideToast'));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const currentStepIdx = complaint ? STATUS_META[complaint.status].step : 0;

  return (
    <AnimatePresence>
      {complaint && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('drw.detailsAria', { id: complaint.complaint_number })}
            variants={drawerSlide}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md px-2 py-0.5 dark:bg-indigo-950 dark:text-indigo-300 dark:border-indigo-800">
                    {complaint.complaint_number}
                  </span>
                  <StatusBadge status={complaint.status} />
                  <SeverityBadge severity={complaint.severity} />
                  <PriorityBadge score={complaint.priority_score} level={complaint.priority_level} />
                  {complaint.is_demo && (
                    <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {t('drw.demoTag')}
                    </span>
                  )}
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {complaint.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('drw.closeAria')}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Hero photo + metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                <div className="sm:col-span-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 h-44 sm:h-auto">
                  <img
                    src={complaint.image_url}
                    alt={complaint.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="sm:col-span-3 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <CategoryBadge category={complaint.category} />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {complaint.ai_provider === 'gemini_edge' ? t('drw.geminiEdge') : t('drw.localFallback')}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {complaint.description}
                  </p>
                  {complaint.translated_description_en && (
                    <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-2 text-[11px] text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                      <strong className="font-semibold">{t('drw.translationTitle', { lang: complaint.original_language.toUpperCase() })}</strong>{' '}
                      {complaint.translated_description_en}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {isAuthority || isOwner
                          ? complaint.address
                          : maskAddressForPublic(complaint.address, complaint.locality)}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {formatDateTime(complaint.created_at)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {dept?.name || t('drw.pendingAssign')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {assignedWorker?.full_name || t('drw.unassigned')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Community Confirmation strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    <strong className="tabular-nums font-bold">{complaint.confirmation_count}</strong>{' '}
                    {complaint.confirmation_count === 1 ? t('drw.confirmSingle') : t('drw.confirmPlural')}
                  </span>
                  {complaint.is_duplicate_flagged && (
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      {t('drw.dupFlagged')}
                    </span>
                  )}
                </div>
                {user?.role === 'citizen' && complaint.status !== 'resolved' && complaint.status !== 'withdrawn' && (
                  <Button
                    size="sm"
                    variant={myConfirmed ? 'success' : 'outline'}
                    onClick={handleConfirm}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    {myConfirmed ? t('drw.confirmed') : t('drw.iAlsoSee')}
                  </Button>
                )}
              </div>

              {/* Explainable AI Priority Breakdown */}
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                      {t('drw.priorityBreakdown')}
                    </h3>
                  </div>
                  <PriorityBadge score={complaint.priority_score} level={complaint.priority_level} />
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {complaint.priority_reason}
                </p>
                {complaint.priority_override_reason && (
                  <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>{t('drw.overrideBy', { by: complaint.priority_overridden_by || '' })}</strong>{' '}
                      {complaint.priority_override_reason}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {complaint.priority_factors.map((f) => (
                    <div key={f.label} className="rounded-xl bg-white/90 border border-slate-200/70 px-3 py-2 dark:bg-slate-900 dark:border-slate-800">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{f.label}</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {f.points}/{f.maxPoints}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                          style={{ width: `${Math.min(100, (f.points / f.maxPoints) * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{f.reason}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 8-Step Tracking Timeline */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> {t('drw.timelineTitle')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 mb-4">
                  {TIMELINE_STEPS.map((st, idx) => {
                    const completed = currentStepIdx >= idx;
                    return (
                      <div key={st} className="flex flex-col items-center text-center gap-1">
                        <div
                          className={cn(
                            'flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-bold transition-colors',
                            completed
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900'
                          )}
                        >
                          {completed ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>
                        <span className="text-[11px] sm:text-[10px] leading-tight text-slate-600 dark:text-slate-300">
                          {statusLabel(st)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-2 border-l-2 border-slate-200 pl-4 ml-2 dark:border-slate-800">
                  {history.map((h) => (
                    <div key={h.id} className="relative text-xs">
                      <span
                        className={cn(
                          'absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-950',
                          STATUS_META[h.status]?.dot || 'bg-slate-400'
                        )}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {statusLabel(h.status)}
                        </span>
                        <span className="text-[10px] text-slate-400">{formatDateTime(h.created_at)}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{h.note}</p>
                      <span className="text-[10px] text-slate-400">{t('drw.byAuthor', { name: h.changed_by_name })}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Resolution Evidence Preview if any */}
              {evidenceList.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('drw.evidenceTitle')}
                  </h3>
                  {evidenceList.map((ev) => (
                    <div key={ev.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 space-y-2">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <span className="text-[10px] font-semibold text-slate-500 uppercase">{t('drw.before')}</span>
                          <img
                            src={ev.before_image_url}
                            alt="Before repair"
                            className="mt-1 h-28 w-full rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-emerald-600 uppercase">{t('drw.afterStatus', { status: ev.review_status })}</span>
                          <img
                            src={ev.after_image_url}
                            alt="After repair"
                            className="mt-1 h-28 w-full rounded-lg object-cover border border-emerald-200 dark:border-emerald-800"
                          />
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>{t('drw.aiAssessment')}</strong> {ev.ai_summary}
                      </p>
                      <p className="text-[11px] text-slate-500">{t('drw.workerNotes', { notes: ev.worker_notes })}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Authority Management Controls (strictly scoped by department!) */}
              {isAuthority && canManageThisComplaint && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                    {t('drw.authorityOps')}
                  </h3>

                  {/* Assign department & worker (workers filtered by selected department!) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <Select
                      value={targetDeptId}
                      disabled={user?.role === 'department_manager'}
                      onChange={(e) => {
                        const newDept = e.target.value;
                        setAssignDept(newDept);
                        // Clear worker selection if incompatible with newly chosen department
                        const currentW = workers.find((w) => w.id === assignWorker);
                        if (currentW && currentW.department_id !== newDept) {
                          setAssignWorker('');
                        }
                      }}
                      aria-label={t('drw.assignDeptAria')}
                    >
                      <option value="">{t('drw.selectDept')}</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={
                        deptWorkers.some((w) => w.id === assignWorker) ? assignWorker : ''
                      }
                      onChange={(e) => setAssignWorker(e.target.value)}
                      aria-label={t('drw.assignWorkerAria')}
                    >
                      <option value="">{t('drw.unassignedWorker')}</option>
                      {deptWorkers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.full_name} ({w.status})
                        </option>
                      ))}
                    </Select>
                  </div>
                  {targetDeptId && deptWorkers.length === 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      {t('drw.noWorkersDept')}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <Input
                      placeholder={t('drw.assignNotePlaceholder')}
                      value={assignNote}
                      onChange={(e) => setAssignNote(e.target.value)}
                    />
                    <Button size="md" loading={busy} onClick={handleAssign}>
                      {t('drw.assignBtn')}
                    </Button>
                  </div>

                  {/* Status change */}
                  <div className="border-t border-slate-200 pt-3 dark:border-slate-800 space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
                        aria-label={t('drw.changeStatusAria')}
                      >
                        <option value="">{t('drw.updateStatusPlaceholder')}</option>
                        {['under_review', 'assigned', 'in_progress', 'resolved', 'rejected'].map((st) => (
                          <option key={st} value={st}>
                            {statusLabel(st as ComplaintStatus)}
                          </option>
                        ))}
                      </Select>
                      <Input
                        placeholder={t('drw.statusNotePlaceholder')}
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                      />
                      <Button variant="secondary" disabled={!nextStatus} loading={busy} onClick={handleStatusChange}>
                        {t('drw.updateBtn')}
                      </Button>
                    </div>
                  </div>

                  {/* Priority Override */}
                  <div className="border-t border-slate-200 pt-3 dark:border-slate-800 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {t('drw.overrideTitle')}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        placeholder={t('drw.overrideScorePlaceholder')}
                        className="sm:w-28"
                        value={overrideScore}
                        onChange={(e) => setOverrideScore(e.target.value)}
                      />
                      <Input
                        placeholder={t('drw.overrideReasonPlaceholder')}
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                      />
                      <Button
                        variant="outline"
                        disabled={!overrideScore || !overrideReason.trim()}
                        loading={busy}
                        onClick={handleOverride}
                      >
                        {t('drw.overrideBtn')}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Comments & Updates */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" /> {t('drw.commentsTitle', { count: visibleComments.length })}
                </h3>
                <div className="space-y-2 mb-3">
                  {visibleComments.length === 0 && (
                    <p className="text-xs text-slate-400 italic">{t('drw.noComments')}</p>
                  )}
                  {visibleComments.map((cm) => (
                    <div
                      key={cm.id}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-xs',
                        cm.is_internal
                          ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {cm.user_name}{' '}
                          <span className="text-[10px] font-normal text-slate-400">
                            ({roleLabel(cm.user_role)})
                          </span>
                          {cm.is_internal && (
                            <span className="ml-1.5 rounded bg-amber-200/80 px-1.5 py-0.2 text-[9px] font-bold uppercase text-amber-900">
                              {t('drw.internalBadge')}
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-slate-400">{formatDateTime(cm.created_at)}</span>
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">{cm.content}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddComment} className="space-y-2">
                  <Textarea
                    rows={2}
                    placeholder={t('drw.commentPlaceholder')}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                  />
                  <div className="flex items-center justify-between">
                    {isAuthority ? (
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isInternal}
                          onChange={(e) => setIsInternal(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        {t('drw.internalToggle')}
                      </label>
                    ) : (
                      <span />
                    )}
                    <Button type="submit" size="sm" disabled={!commentText.trim()}>
                      <Send className="w-3.5 h-3.5" /> {t('drw.postBtn')}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
