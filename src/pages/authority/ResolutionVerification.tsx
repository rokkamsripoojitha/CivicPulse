import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  HelpCircle,
  Info,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { reviewResolutionEvidence, scopeComplaintsForAuthority } from '@/services/dataStore';
import { EmptyState } from '@/components/common/Controls';
import { CategoryBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { Button, Card, Textarea } from '@/components/ui/primitives';
import { cn, formatDateTime } from '@/lib/utils';

export const ResolutionVerification: React.FC = () => {
  const { user } = useAuth();
  const { resolutionEvidence: allEvidence, complaints: allComplaints, resolutionReviews } = useData();
  const { t } = useLanguage();
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);

  const complaints = useMemo(
    () => (user ? scopeComplaintsForAuthority(user, allComplaints) : []),
    [user, allComplaints]
  );
  const scopedIds = useMemo(() => new Set(complaints.map((c) => c.id)), [complaints]);
  const resolutionEvidence = useMemo(
    () => allEvidence.filter((e) => scopedIds.has(e.complaint_id)),
    [allEvidence, scopedIds]
  );

  const items = resolutionEvidence.filter((e) =>
    filter === 'pending' ? e.review_status === 'pending' : true
  );

  const handleDecision = async (evidenceId: string, decision: 'approved' | 'rejected') => {
    if (!user) return;
    const comment = notesById[evidenceId]?.trim() || '';
    if (decision === 'rejected' && comment.length < 5) {
      toast.error('Please add a brief explanation when rejecting repair proof.');
      return;
    }
    setBusyId(evidenceId);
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
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <CheckSquare className="w-6 h-6 text-indigo-600" /> {t('authority.verificationTitle')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('authority.verificationSubtitle')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={filter === 'pending' ? 'secondary' : 'outline'}
            onClick={() => setFilter('pending')}
          >
            {t('authority.pendingTab', { count: resolutionEvidence.filter((e) => e.review_status === 'pending').length })}
          </Button>
          <Button
            size="sm"
            variant={filter === 'all' ? 'secondary' : 'outline'}
            onClick={() => setFilter('all')}
          >
            {t('authority.allHistoryTab', { count: resolutionEvidence.length })}
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{t('authority.humanInLoop')}</span>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="w-6 h-6" />}
          title={t('authority.queueClear')}
          description={t('authority.queueClearDesc')}
        />
      ) : (
        <div className="space-y-5">
          {items.map((ev) => {
            const cmp = complaints.find((c) => c.id === ev.complaint_id);
            const review = resolutionReviews.find((r) => r.evidence_id === ev.id);

            const statusBanner =
              ev.ai_assessment_status === 'likely_improved'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                : ev.ai_assessment_status === 'uncertain_manual_review'
                  ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                  : 'border-red-200 bg-red-50/70 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200';

            return (
              <Card key={ev.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-5 py-3.5 dark:border-[#1E2B4A] dark:bg-[#0B1228]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {cmp?.complaint_number || ev.complaint_id}
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {cmp?.title || 'Civic Issue'}
                    </span>
                    {cmp && <CategoryBadge category={cmp.category} compact />}
                  </div>
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase',
                      ev.review_status === 'approved'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-[#10B981]/20 dark:text-[#34D399]'
                        : ev.review_status === 'rejected'
                          ? 'bg-red-100 text-red-700 dark:bg-[#E5484D]/20 dark:text-[#FCA5A5]'
                          : 'bg-indigo-100 text-indigo-700 dark:bg-[#5145F5]/20 dark:text-[#A5B4FC]'
                    )}
                  >
                    {ev.review_status}
                  </span>
                </div>

                <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Side-by-side before/after images */}
                  <div className="lg:col-span-6 grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {t('ver.beforeLabel')}
                      </span>
                      <SafeImage
                        src={ev.before_image_url}
                        alt="Before repair"
                        expandable
                        className="mt-1.5 h-52 w-full rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-[#10B981]">
                        {t('ver.afterLabel')}
                      </span>
                      <SafeImage
                        src={ev.after_image_url}
                        alt="After repair"
                        expandable
                        className="mt-1.5 h-52 w-full rounded-xl object-cover border-2 border-emerald-300 dark:border-[#10B981]/60"
                      />
                    </div>
                    <div className="col-span-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                      <strong>{t('ver.workerLabel', { name: ev.worker_name })}</strong> {ev.worker_notes}
                      <span className="block text-[10px] text-slate-400 mt-0.5">
                        {t('ver.submittedAt', { date: formatDateTime(ev.submitted_at) })}
                      </span>
                    </div>
                  </div>

                  {/* AI Verification Breakdown & Actions */}
                  <div className="lg:col-span-6 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className={cn('rounded-xl border p-3.5 text-xs space-y-1', statusBanner)}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                            <Sparkles className="w-3.5 h-3.5" />
                            {t('ver.aiCheckPrefix')} {ev.ai_assessment_status.replace(/_/g, ' ')}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[10px] font-semibold border',
                                ev.ai_provider === 'gemini_edge'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300'
                                  : 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300'
                              )}
                            >
                              {ev.ai_provider === 'gemini_edge' ? t('common.geminiEdge') : t('common.localFallback')}
                            </span>
                            <span className="font-mono font-bold tabular-nums">
                              {t('ver.estPct', { pct: Math.round(ev.ai_confidence * 100) })}
                            </span>
                          </div>
                        </div>
                        <p className="leading-relaxed">{ev.ai_summary}</p>
                      </div>

                      <div className="space-y-2">
                        {ev.ai_checks.map((chk) => (
                          <div
                            key={chk.label}
                            className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                          >
                            {chk.passed === true ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            ) : chk.passed === false ? (
                              <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                            ) : (
                              <HelpCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            )}
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-slate-200">{chk.label}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{chk.detail}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {ev.review_status === 'pending' ? (
                      <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <Textarea
                          rows={2}
                          placeholder={t('authority.reviewPlaceholder')}
                          value={notesById[ev.id] || ''}
                          onChange={(e) =>
                            setNotesById((p) => ({ ...p, [ev.id]: e.target.value }))
                          }
                        />
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            loading={busyId === ev.id}
                            onClick={() => handleDecision(ev.id, 'rejected')}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" /> {t('ver.rejectRework')}
                          </Button>
                          <Button
                            variant="success"
                            size="sm"
                            loading={busyId === ev.id}
                            onClick={() => handleDecision(ev.id, 'approved')}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> {t('ver.approveResolve')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      review && (
                        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                          <strong>{t('ver.reviewedBy', { name: review.reviewer_name })}</strong> {review.comments}
                          <span className="block text-[10px] text-slate-400 mt-0.5">
                            {formatDateTime(review.reviewed_at)}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
