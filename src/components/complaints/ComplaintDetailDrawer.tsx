import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  Flame,
  HelpCircle,
  XCircle,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  addComplaintComment,
  assignComplaint,
  canManageDepartment,
  escalateComplaint,
  overridePriority,
  reviewResolutionEvidence,
  toggleCommunityConfirmation,
  updateComplaintStatus,
} from '@/services/dataStore';
import { computeComplaintSla, isEscalationEntry } from '@/lib/sla';
import { STATUS_META, TIMELINE_STEPS } from '@/lib/constants';
import { drawerSlide } from '@/lib/animations';
import { cn, formatDateTime, getInitials, maskAddressForPublic } from '@/lib/utils';
import type { Complaint, ComplaintStatus } from '@/types/database';
import { CategoryBadge, PriorityBadge, SeverityBadge, SlaBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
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
  const { complaints, departments, workers, assignments, statusHistory, confirmations, comments, resolutionEvidence, resolutionReviews } =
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
  const [escalateReason, setEscalateReason] = useState('');
  const [reviewCommentsById, setReviewCommentsById] = useState<Record<string, string>>({});
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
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
    setEscalateReason('');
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
    ? resolutionEvidence
        .filter((e) => e.complaint_id === complaint.id)
        .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime())
    : [];

  const latestAssignment = complaint
    ? assignments
        .filter((a) => a.complaint_id === complaint.id)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
    : undefined;

  const dept = complaint ? departments.find((d) => d.id === complaint.department_id) : undefined;
  const assignedWorker = complaint
    ? workers.find((w) => w.id === complaint.assigned_worker_id)
    : undefined;
  const assignedDateIso =
    latestAssignment?.created_at ||
    history.find((h) => h.status === 'assigned')?.created_at ||
    null;
  const latestEv = evidenceList[0];
  const latestReview = latestEv
    ? resolutionReviews.find((r) => r.evidence_id === latestEv.id)
    : undefined;
  const slaInfo = complaint ? computeComplaintSla(complaint, statusHistory, dept) : null;

  const handleConfirm = async () => {
    if (!user || !complaint || confirmBusy) return;
    setConfirmBusy(true);
    try {
      const res = await toggleCommunityConfirmation(user, complaint.id);
      toast.success(res.confirmed ? t('drw.confirmAddedToast') : t('drw.confirmRemovedToast'));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleReviewDecision = async (evidenceId: string, decision: 'approved' | 'rejected') => {
    if (!user) return;
    const comment = reviewCommentsById[evidenceId]?.trim() || '';
    if (decision === 'rejected' && comment.length < 5) {
      toast.error('Please add a brief explanation when rejecting repair proof.');
      return;
    }
    setReviewBusyId(evidenceId);
    try {
      await reviewResolutionEvidence(
        user,
        evidenceId,
        decision,
        comment || (decision === 'approved' ? 'Verified and approved after visual inspection.' : '')
      );
      toast.success(
        decision === 'approved'
          ? 'Resolution approved! Complaint marked resolved & citizen notified.'
          : 'Evidence rejected and returned to field crew.'
      );
      setReviewCommentsById((prev) => ({ ...prev, [evidenceId]: '' }));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setReviewBusyId(null);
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

  const handleEscalate = async () => {
    if (!user || !complaint || escalateReason.trim().length < 5) {
      toast.error(t('sla.escalateMinErr'));
      return;
    }
    setBusy(true);
    try {
      await escalateComplaint(user, complaint.id, escalateReason);
      setEscalateReason('');
      toast.success(t('sla.escalateSuccess'));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Map actual recorded history entries by status (never fabricate unrecorded milestones)
  const recordedByStatus = new Map<ComplaintStatus, (typeof history)[number]>();
  for (const h of history) {
    if (!recordedByStatus.has(h.status)) {
      recordedByStatus.set(h.status, h);
    }
  }

  const workerDisplayLabel = assignedWorker?.full_name
    ? assignedWorker.full_name
    : complaint?.assigned_worker_id
      ? 'Assigned field team'
      : complaint?.is_demo && complaint.status === 'resolved'
        ? 'No worker record'
        : t('drw.unassigned');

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
            className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-[#080D20] border-l border-slate-200 dark:border-[#1E2B4A]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-[#1E2B4A] dark:bg-[#111A30]">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md px-2 py-0.5 dark:bg-indigo-950 dark:text-indigo-300 dark:border-indigo-800">
                    {complaint.complaint_number}
                  </span>
                  <StatusBadge status={complaint.status} />
                  <SeverityBadge severity={complaint.severity} />
                  <PriorityBadge score={complaint.priority_score} level={complaint.priority_level} />
                  {slaInfo && slaInfo.status !== 'closed' && (
                    <SlaBadge status={slaInfo.status} countdownLabel={slaInfo.countdownLabel} />
                  )}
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
                <div className="sm:col-span-2 overflow-hidden rounded-xl border border-slate-200 dark:border-[#1E2B4A] bg-slate-100 dark:bg-[#0D152B] h-44 sm:h-auto min-h-[160px]">
                  <SafeImage
                    src={complaint.image_url}
                    alt={complaint.title}
                    expandable
                    fallbackLabel={complaint.is_demo ? 'No demo photo uploaded' : 'Private or unavailable image'}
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
                    <span className="flex items-center gap-1.5" title={complaint.assigned_worker_id && !assignedWorker ? 'Assigned to a field team (individual identity restricted by privacy policy)' : undefined}>
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {workerDisplayLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Smart SLA & Countdown Bar */}
              {slaInfo && slaInfo.status !== 'closed' && (
                <div
                  className={cn(
                    'rounded-2xl border p-4 space-y-2.5',
                    slaInfo.status === 'escalated'
                      ? 'border-purple-200 bg-purple-50/60 dark:border-purple-900 dark:bg-purple-950/25'
                      : slaInfo.status === 'overdue'
                        ? 'border-rose-200 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/25'
                        : slaInfo.status === 'at_risk'
                          ? 'border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/25'
                          : 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                      <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span>{t('sla.targetHeading', { hours: slaInfo.targetHours })}</span>
                    </div>
                    <SlaBadge status={slaInfo.status} countdownLabel={slaInfo.countdownLabel} />
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/80 dark:bg-slate-900 overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        slaInfo.status === 'escalated'
                          ? 'bg-purple-600'
                          : slaInfo.status === 'overdue'
                            ? 'bg-rose-600'
                            : slaInfo.status === 'at_risk'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                      )}
                      style={{ width: `${slaInfo.elapsedPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <span>
                      {t('sla.deadlineLabel')} <strong className="text-slate-800 dark:text-slate-200">{formatDateTime(slaInfo.deadlineIso)}</strong>
                      {' '}({slaInfo.deadlineSource === 'assigned' ? t('sla.sourceAssigned') : t('sla.sourcePolicy', { severity: complaint.severity })})
                    </span>
                    {slaInfo.escalationEvents.length > 0 && (
                      <span className="inline-flex items-center gap-1 font-semibold text-purple-700 dark:text-purple-300">
                        <Flame className="w-3 h-3" /> {t('sla.escalationCount', { count: slaInfo.escalationEvents.length })}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Assigned Worker Card & Resolution Summary */}
              {(isAuthority || complaint.assigned_worker_id || ['verified', 'resolved', 'resolution_submitted'].includes(complaint.status)) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Assigned Field Worker Card */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#1E2B4A] dark:bg-[#111A30] space-y-2.5">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#A1AFC5]">
                      Assigned Field Worker
                    </h3>
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold',
                          assignedWorker || complaint.assigned_worker_id
                            ? 'bg-[#5145F5]/15 text-[#5145F5] dark:bg-[#5145F5]/25 dark:text-[#A5B4FC]'
                            : 'bg-slate-100 text-slate-500 dark:bg-[#16213D] dark:text-[#8495B6]'
                        )}
                      >
                        {assignedWorker
                          ? getInitials(assignedWorker.full_name)
                          : complaint.assigned_worker_id
                            ? 'FT'
                            : '—'}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {workerDisplayLabel}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-[#A1AFC5] truncate">
                          {assignedWorker
                            ? `${assignedWorker.designation} · ${dept?.code || 'DEPT'}`
                            : dept?.name || t('drw.pendingAssign')}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600 dark:text-[#A1AFC5]">
                      {isAuthority && assignedWorker && (
                        <div className="truncate">
                          <span className="block text-[10px] text-slate-400">Worker ID</span>
                          <span className="font-mono text-slate-800 dark:text-slate-200">
                            {assignedWorker.id.slice(0, 12)}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="block text-[10px] text-slate-400">Assigned Date</span>
                        <span className="text-slate-800 dark:text-slate-200">
                          {assignedDateIso ? formatDateTime(assignedDateIso) : 'Not recorded'}
                        </span>
                      </div>
                      {complaint.resolved_at && (
                        <div className="col-span-2">
                          <span className="block text-[10px] text-slate-400">Completed Date</span>
                          <span className="text-emerald-700 dark:text-[#34D399] font-medium">
                            {formatDateTime(complaint.resolved_at)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Resolution Summary Card */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#1E2B4A] dark:bg-[#111A30] space-y-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#A1AFC5]">
                      Resolution Summary
                    </h3>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      <div>
                        <dt className="text-slate-400 text-[10px]">Evidence</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {latestEv
                            ? complaint.image_url && latestEv.after_image_url
                              ? 'Before & After'
                              : 'After photo'
                            : 'None submitted'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400 text-[10px]">Verification</dt>
                        <dd className="font-medium capitalize text-slate-800 dark:text-slate-200">
                          {latestReview
                            ? latestReview.decision
                            : latestEv
                              ? latestEv.review_status
                              : 'Not submitted'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400 text-[10px]">SLA Status</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {slaInfo ? slaInfo.status.replace('_', ' ') : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400 text-[10px]">Resolution Date</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {complaint.resolved_at ? formatDateTime(complaint.resolved_at) : 'Open'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              )}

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
                    loading={confirmBusy}
                    disabled={confirmBusy}
                    aria-pressed={myConfirmed}
                    variant={myConfirmed ? 'success' : 'outline'}
                    onClick={handleConfirm}
                  >
                    {myConfirmed ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <ThumbsUp className="w-3.5 h-3.5" />
                    )}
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
                    const recorded = recordedByStatus.get(st);
                    const isCurrent = complaint.status === st;
                    return (
                      <div
                        key={st}
                        className="flex flex-col items-center text-center gap-1"
                        title={
                          recorded
                            ? `${statusLabel(st)} — ${formatDateTime(recorded.created_at)}`
                            : isCurrent
                              ? `${statusLabel(st)} (current status — no separate log entry)`
                              : `${statusLabel(st)} — not recorded`
                        }
                      >
                        <div
                          className={cn(
                            'flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-bold transition-colors',
                            recorded
                              ? st === 'resolved'
                                ? 'border-[#10B981] bg-[#10B981] text-white'
                                : 'border-[#5145F5] bg-[#5145F5] text-white'
                              : isCurrent
                                ? 'border-[#5145F5] bg-indigo-50 text-[#5145F5] ring-2 ring-[#5145F5]/25 dark:bg-[#5145F5]/20 dark:text-[#A5B4FC]'
                                : 'border-dashed border-slate-300 bg-transparent text-slate-400 dark:border-[#2A3A61] dark:text-[#6E7FA0]'
                          )}
                        >
                          {recorded ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>
                        <span
                          className={cn(
                            'text-[11px] sm:text-[10px] leading-tight',
                            recorded || isCurrent
                              ? 'text-slate-700 font-medium dark:text-slate-200'
                              : 'text-slate-400 dark:text-[#6E7FA0]'
                          )}
                        >
                          {statusLabel(st)}
                        </span>
                        {!recorded && (
                          <span className="text-[9px] text-slate-400 dark:text-[#6E7FA0] leading-none">
                            {isCurrent ? 'Current' : 'Not logged'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-2 border-l-2 border-slate-200 pl-4 ml-2 dark:border-slate-800">
                  {history.map((h) => {
                    const escalated = isEscalationEntry(h);
                    const isRejected = h.status === 'rejected';
                    const isReopened = /reopen/i.test(h.note || '');
                    return (
                      <div
                        key={h.id}
                        className={cn(
                          'relative text-xs',
                          escalated &&
                            'rounded-xl border border-purple-200 bg-purple-50/60 p-2.5 dark:border-purple-500/30 dark:bg-purple-500/10',
                          isRejected && !escalated &&
                            'rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10',
                          isReopened && !escalated && !isRejected &&
                            'rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10'
                        )}
                      >
                        <span
                          className={cn(
                            'absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#080D20]',
                            escalated
                              ? 'bg-purple-500'
                              : isRejected
                                ? 'bg-[#E5484D]'
                                : isReopened
                                  ? 'bg-[#F59E0B]'
                                  : STATUS_META[h.status]?.dot || 'bg-slate-400'
                          )}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            {escalated && <Flame className="w-3.5 h-3.5 text-purple-500" />}
                            {isRejected && !escalated && <XCircle className="w-3.5 h-3.5 text-[#E5484D]" />}
                            {escalated ? t('sla.escalationHeading') : isReopened ? 'Reopened' : statusLabel(h.status)}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">{formatDateTime(h.created_at)}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{h.note}</p>
                        <span className="text-[10px] text-slate-400">{t('drw.byAuthor', { name: h.changed_by_name })}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Resolution Evidence & Verification Workflow */}
              {(evidenceList.length > 0 || ['resolution_submitted', 'verified', 'resolved'].includes(complaint.status)) && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#A1AFC5]">
                      {t('drw.evidenceTitle')}
                    </h3>
                    {isAuthority && evidenceList.length > 0 && (
                      <Link
                        to="/authority/verification"
                        onClick={onClose}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5145F5] dark:text-[#818CF8] hover:underline"
                      >
                        Open Verification Queue <ArrowRight className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                  {evidenceList.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600 dark:border-[#1E2B4A] dark:bg-[#0B1228] dark:text-[#A1AFC5] space-y-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        No repair evidence submitted
                      </p>
                      <p>
                        {complaint.is_demo && complaint.status === 'resolved'
                          ? 'Historical worker assignment, repair photograph, AI check, and authority review records are unavailable for this seeded demo complaint.'
                          : 'No after-repair photograph, worker notes, or verification record has been logged for this complaint yet.'}
                      </p>
                    </div>
                  ) : null}
                  {evidenceList.map((ev) => {
                    const review = resolutionReviews.find((r) => r.evidence_id === ev.id);
                    return (
                      <div
                        key={ev.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#1E2B4A] dark:bg-[#111A30] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-[#A1AFC5]">
                            Submitted by <strong className="text-slate-800 dark:text-slate-200">{ev.worker_name}</strong> · {formatDateTime(ev.submitted_at)}
                          </span>
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase',
                              ev.review_status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-[#10B981]/20 dark:text-[#34D399]'
                                : ev.review_status === 'rejected'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-[#E5484D]/20 dark:text-[#FCA5A5]'
                                  : 'bg-sky-100 text-sky-800 dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]'
                            )}
                          >
                            {ev.review_status}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-[#16213D] dark:text-[#A1AFC5]">
                                {t('drw.before')}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {formatDateTime(complaint.created_at)}
                              </span>
                            </div>
                            <SafeImage
                              src={ev.before_image_url || complaint.image_url}
                              alt="Before repair"
                              expandable
                              fallbackLabel="Original photo unavailable"
                              className="aspect-[16/10] w-full rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
                            />
                            <p className="text-[10px] text-slate-500 dark:text-[#A1AFC5] capitalize">
                              Category: {complaint.category.replace('_', ' ')}
                            </p>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#10B981] dark:bg-[#10B981]/15 dark:text-[#34D399]">
                                {t('drw.afterStatus', { status: ev.review_status })}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {formatDateTime(ev.submitted_at)}
                              </span>
                            </div>
                            <SafeImage
                              src={ev.after_image_url}
                              alt="After repair"
                              expandable
                              fallbackLabel="After-repair photo unavailable"
                              className="aspect-[16/10] w-full rounded-xl object-cover border-2 border-emerald-300/80 dark:border-[#10B981]/50"
                            />
                            <p className="text-[10px] text-slate-500 dark:text-[#A1AFC5]">
                              Uploaded by {ev.worker_name}
                            </p>
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 rounded-xl bg-slate-50 p-2.5 dark:bg-[#0B1228]">
                          {t('drw.workerNotes', { notes: ev.worker_notes || 'No notes provided.' })}
                        </p>

                        {/* AI Assessment summary + provider + checks */}
                        <div
                          className={cn(
                            'rounded-xl border p-3 text-xs space-y-2',
                            ev.ai_assessment_status === 'likely_improved'
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-[#10B981]/30 dark:bg-[#10B981]/10 dark:text-emerald-200'
                              : ev.ai_assessment_status === 'uncertain_manual_review'
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-amber-200'
                                : 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-rose-200'
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                              <Sparkles className="w-3.5 h-3.5" />
                              {t('drw.aiAssessment')} {ev.ai_assessment_status.replace(/_/g, ' ')}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full border border-current/25 px-2 py-0.5 text-[10px] font-semibold">
                                {ev.ai_provider === 'gemini_edge' ? t('common.geminiEdge') : t('common.localFallback')}
                              </span>
                              <span className="font-mono font-bold tabular-nums">
                                {Math.round(ev.ai_confidence * 100)}%
                              </span>
                            </div>
                          </div>
                          {ev.ai_summary && <p className="leading-relaxed">{ev.ai_summary}</p>}
                        </div>

                        {ev.ai_checks.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {ev.ai_checks.map((chk) => (
                              <div
                                key={chk.label}
                                className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px] dark:border-[#1E2B4A] dark:bg-[#0B1228]"
                              >
                                {chk.passed === true ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                                ) : chk.passed === false ? (
                                  <XCircle className="w-3.5 h-3.5 text-[#E5484D] shrink-0 mt-0.5" />
                                ) : (
                                  <HelpCircle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                                )}
                                <div>
                                  <p className="font-semibold text-slate-800 dark:text-slate-200">{chk.label}</p>
                                  <p className="text-slate-500 dark:text-[#A1AFC5]">{chk.detail}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Previous authority review comments */}
                        {review && (
                          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-[#0B1228] dark:text-slate-300">
                            <strong>{review.reviewer_name} ({review.decision}):</strong>{' '}
                            {review.comments || 'No comments added.'}
                            <span className="block text-[10px] text-slate-400 dark:text-[#8495B6] mt-0.5">
                              {formatDateTime(review.reviewed_at)}
                            </span>
                          </div>
                        )}

                        {/* Inline Resolution Verification workflow for authorized authority users */}
                        {isAuthority && canManageThisComplaint && ev.review_status === 'pending' && (
                          <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-[#1E2B4A]">
                            <Textarea
                              rows={2}
                              placeholder={t('authority.reviewPlaceholder')}
                              value={reviewCommentsById[ev.id] || ''}
                              onChange={(e) =>
                                setReviewCommentsById((p) => ({ ...p, [ev.id]: e.target.value }))
                              }
                            />
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                size="sm"
                                variant="danger"
                                loading={reviewBusyId === ev.id}
                                onClick={() => handleReviewDecision(ev.id, 'rejected')}
                              >
                                <AlertTriangle className="w-3.5 h-3.5" /> {t('ver.rejectRework')}
                              </Button>
                              <Button
                                size="sm"
                                variant="success"
                                loading={reviewBusyId === ev.id}
                                onClick={() => handleReviewDecision(ev.id, 'approved')}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> {t('ver.approveResolve')}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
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

                  {/* SLA Escalation Workflow */}
                  {!['resolved', 'withdrawn', 'rejected'].includes(complaint.status) && (
                    <div className="border-t border-slate-200 pt-3 dark:border-slate-800 space-y-2">
                      <p className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5" /> {t('sla.escalateTitle')}
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Input
                          placeholder={t('sla.escalatePlaceholder')}
                          value={escalateReason}
                          onChange={(e) => setEscalateReason(e.target.value)}
                        />
                        <Button
                          variant="danger"
                          disabled={escalateReason.trim().length < 5}
                          loading={busy}
                          onClick={handleEscalate}
                        >
                          {t('sla.escalateBtn')}
                        </Button>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {t('sla.escalateHelp')}
                      </p>
                    </div>
                  )}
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
