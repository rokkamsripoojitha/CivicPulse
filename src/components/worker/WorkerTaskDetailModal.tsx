import React from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  HelpCircle,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
  Camera,
} from 'lucide-react';
import { AccessibleModal } from '@/components/common/AccessibleModal';
import {
  CategoryBadge,
  PriorityBadge,
  SeverityBadge,
  SlaBadge,
  StatusBadge,
} from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { Button } from '@/components/ui/primitives';
import { useLanguage } from '@/contexts/LanguageContext';
import { computeComplaintSla, isEscalationEntry } from '@/lib/sla';
import { STATUS_META } from '@/lib/constants';
import { cn, formatDateTime } from '@/lib/utils';
import type {
  Complaint,
  ComplaintStatusHistory,
  Department,
  ResolutionEvidence,
  ResolutionReview,
} from '@/types/database';

interface WorkerTaskDetailModalProps {
  complaint: Complaint | null;
  department?: Department;
  assignedAt?: string | null;
  statusHistory: ComplaintStatusHistory[];
  resolutionEvidence: ResolutionEvidence[];
  resolutionReviews: ResolutionReview[];
  onClose: () => void;
  onStartWork: (complaint: Complaint) => void;
  onOpenUploadProof: (complaint: Complaint) => void;
}

export const WorkerTaskDetailModal: React.FC<WorkerTaskDetailModalProps> = ({
  complaint,
  department,
  assignedAt,
  statusHistory,
  resolutionEvidence,
  resolutionReviews,
  onClose,
  onStartWork,
  onOpenUploadProof,
}) => {
  const { t, statusLabel } = useLanguage();

  if (!complaint) return null;

  const isCompletedReadOnly = complaint.status === 'resolved' || complaint.status === 'verified';
  const canStart = complaint.status === 'assigned';
  const canUploadProof = complaint.status === 'assigned' || complaint.status === 'in_progress';

  const sla = computeComplaintSla(complaint, statusHistory, department);
  const evidenceList = resolutionEvidence
    .filter((ev) => ev.complaint_id === complaint.id)
    .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
  const latestEvidence = evidenceList[0];
  const latestReview = latestEvidence
    ? resolutionReviews.find((r) => r.evidence_id === latestEvidence.id)
    : undefined;

  const timeline = statusHistory
    .filter((h) => h.complaint_id === complaint.id)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const beforeSrc = latestEvidence?.before_image_url || complaint.image_url;
  const afterSrc = latestEvidence?.after_image_url || '';

  return (
    <AccessibleModal
      open={Boolean(complaint)}
      onClose={onClose}
      title={`${complaint.complaint_number} — Task Details`}
      subtitle={complaint.title}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-6">
        {/* Status summary & read-only banner */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={complaint.status} />
            <SeverityBadge severity={complaint.severity} />
            <PriorityBadge score={complaint.priority_score} level={complaint.priority_level} />
            <CategoryBadge category={complaint.category} compact />
            {sla.status !== 'closed' && (
              <SlaBadge status={sla.status} countdownLabel={sla.countdownLabel} />
            )}
          </div>
          {isCompletedReadOnly && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:border-[#10B981]/30 dark:bg-[#10B981]/15 dark:text-[#34D399]">
              <Lock className="w-3 h-3" /> Read-only completed task
            </span>
          )}
        </div>

        {/* 1. Original Complaint Details */}
        <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#1E2B4A] dark:bg-[#0B1228] space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#A1AFC5]">
            Original Complaint
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <SafeImage
                src={complaint.image_url}
                alt={`Original photo for ${complaint.complaint_number}`}
                expandable
                fallbackLabel="No original photo attached"
                className="aspect-[16/10] w-full rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
              />
            </div>
            <div className="md:col-span-7 space-y-2.5 text-xs">
              <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                {complaint.title}
              </p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {complaint.description}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600 dark:text-[#A1AFC5]">
                <span className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>
                    {complaint.address} ({complaint.locality})
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  Reported {formatDateTime(complaint.created_at)}
                </span>
              </div>
              {department && (
                <p className="text-[11px] text-slate-500 dark:text-[#A1AFC5]">
                  Department: <strong className="text-slate-800 dark:text-slate-200">{department.name} ({department.code})</strong>
                  {assignedAt && (
                    <> · Assigned {formatDateTime(assignedAt)}</>
                  )}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 2. Repair Information & Before/After Comparison */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#1E2B4A] dark:bg-[#111A30] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#A1AFC5] flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#5145F5] dark:text-[#818CF8]" />
              Repair Information
            </h3>
            {latestEvidence && (
              <span className="text-[11px] text-slate-500 dark:text-[#A1AFC5]">
                Uploaded {formatDateTime(latestEvidence.submitted_at)}
              </span>
            )}
          </div>

          {!latestEvidence ? (
            <div className="text-xs text-slate-500 dark:text-[#A1AFC5] rounded-xl border border-dashed border-slate-200 p-4 text-center dark:border-[#1E2B4A] space-y-1">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                No repair evidence submitted
              </p>
              <p>
                {complaint.is_demo && isCompletedReadOnly
                  ? 'Historical worker and repair evidence records are unavailable for this seeded demo complaint.'
                  : 'No repair proof photograph has been submitted for this task yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Side-by-side comparison when both photos exist */}
              <div className={cn('grid gap-3', beforeSrc && afterSrc ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                {beforeSrc && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#A1AFC5]">
                      Before Repair
                    </span>
                    <SafeImage
                      src={beforeSrc}
                      alt={`Before repair for ${complaint.complaint_number}`}
                      expandable
                      fallbackLabel="Original photo unavailable"
                      className="aspect-[16/10] w-full rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#10B981]">
                    After Repair
                  </span>
                  <SafeImage
                    src={afterSrc}
                    alt={`After repair for ${complaint.complaint_number}`}
                    expandable
                    fallbackLabel="After-repair photo unavailable"
                    className="aspect-[16/10] w-full rounded-xl object-cover border-2 border-emerald-300/80 dark:border-[#10B981]/50"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-[#0B1228] dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Work Notes ({latestEvidence.worker_name})
                </p>
                <p className="leading-relaxed">
                  {latestEvidence.worker_notes || 'No notes provided.'}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* 3. Verification Information */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#1E2B4A] dark:bg-[#111A30] space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#A1AFC5] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
            Verification Information
          </h3>

          {!latestEvidence ? (
            <p className="text-xs text-slate-500 dark:text-[#A1AFC5]">
              Verification results will appear after repair proof is submitted.
            </p>
          ) : (
            <div className="space-y-3">
              {/* AI Assessment */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 text-xs space-y-2',
                  latestEvidence.ai_assessment_status === 'likely_improved'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-[#10B981]/30 dark:bg-[#10B981]/10 dark:text-emerald-200'
                    : latestEvidence.ai_assessment_status === 'uncertain_manual_review'
                      ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-amber-200'
                      : 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-rose-200'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-[11px]">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Check: {latestEvidence.ai_assessment_status.replace(/_/g, ' ')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full border border-current/25 px-2 py-0.5 text-[10px] font-semibold">
                      {latestEvidence.ai_provider === 'gemini_edge'
                        ? t('common.geminiEdge')
                        : t('common.localFallback')}
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {Math.round(latestEvidence.ai_confidence * 100)}%
                    </span>
                  </div>
                </div>
                {latestEvidence.ai_summary && (
                  <p className="leading-relaxed">{latestEvidence.ai_summary}</p>
                )}
              </div>

              {latestEvidence.ai_checks.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {latestEvidence.ai_checks.map((chk) => (
                    <div
                      key={chk.label}
                      className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#1E2B4A] dark:bg-[#0B1228]"
                    >
                      {chk.passed === true ? (
                        <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                      ) : chk.passed === false ? (
                        <XCircle className="w-4 h-4 text-[#E5484D] shrink-0 mt-0.5" />
                      ) : (
                        <HelpCircle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{chk.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-[#A1AFC5]">{chk.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Authority Review Status */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1.5 dark:border-[#1E2B4A] dark:bg-[#0B1228]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Authority Verification Status
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase',
                      latestEvidence.review_status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-[#10B981]/20 dark:text-[#34D399]'
                        : latestEvidence.review_status === 'rejected'
                          ? 'bg-rose-100 text-rose-800 dark:bg-[#E5484D]/20 dark:text-[#FCA5A5]'
                          : 'bg-sky-100 text-sky-800 dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]'
                    )}
                  >
                    {latestEvidence.review_status}
                  </span>
                </div>
                {latestReview ? (
                  <>
                    <p className="text-slate-700 dark:text-slate-300">
                      <strong>{latestReview.reviewer_name}:</strong>{' '}
                      {latestReview.comments || 'No comments added.'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#A1AFC5]">
                      Reviewed {formatDateTime(latestReview.reviewed_at)}
                    </p>
                  </>
                ) : (
                  <p className="text-slate-500 dark:text-[#A1AFC5]">
                    {latestEvidence.review_status === 'pending'
                      ? 'Awaiting municipal authority inspection.'
                      : 'No reviewer comment recorded.'}
                  </p>
                )}
                {complaint.resolved_at && (
                  <p className="text-[11px] text-emerald-700 dark:text-[#34D399] pt-1">
                    Resolved on {formatDateTime(complaint.resolved_at)}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 4. Complete Status Timeline */}
        <section className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#A1AFC5] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> Status Timeline
          </h3>
          {timeline.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#A1AFC5]">
              No timeline events recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5 border-l-2 border-slate-200 pl-4 ml-2 dark:border-[#1E2B4A]">
              {timeline.map((h) => {
                const escalated = isEscalationEntry(h);
                return (
                  <div
                    key={h.id}
                    className={cn(
                      'relative text-xs',
                      escalated &&
                        'rounded-xl border border-purple-200 bg-purple-50/60 p-2.5 dark:border-purple-500/30 dark:bg-purple-500/10'
                    )}
                  >
                    <span
                      className={cn(
                        'absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#111A30]',
                        escalated ? 'bg-purple-500' : STATUS_META[h.status]?.dot || 'bg-slate-400'
                      )}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        {escalated && <Flame className="w-3.5 h-3.5 text-purple-500" />}
                        {escalated ? t('sla.escalationHeading') : statusLabel(h.status)}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-[#A1AFC5]">
                        {formatDateTime(h.created_at)}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{h.note}</p>
                    <span className="text-[10px] text-slate-400 dark:text-[#8495B6]">
                      {t('drw.byAuthor', { name: h.changed_by_name })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Footer actions (read-only for completed tasks) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-[#1E2B4A]">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
          {!isCompletedReadOnly && (
            <div className="flex flex-wrap gap-2">
              {canStart && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onStartWork(complaint);
                  }}
                >
                  <Wrench className="w-3.5 h-3.5" /> {t('wp.startWork')}
                </Button>
              )}
              {canUploadProof && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onOpenUploadProof(complaint);
                  }}
                >
                  <Camera className="w-3.5 h-3.5" /> {t('wp.uploadProof')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </AccessibleModal>
  );
};
