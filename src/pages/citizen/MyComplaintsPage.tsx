import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import {
  FileText,
  MapPin,
  Plus,
  Star,
  Trash2,
  Eye,
  Edit3,
  AlertCircle,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  restoreWithdrawnComplaint,
  submitCitizenFeedback,
  updateCitizenComplaintDetails,
  withdrawComplaint,
} from '@/services/dataStore';
import { CategoryBadge, PriorityBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { AccessibleModal } from '@/components/common/AccessibleModal';
import { EmptyState } from '@/components/common/Controls';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { TabPillGroup } from '@/components/motion/MotionPrimitives';
import { Button, Input, Label, Textarea } from '@/components/ui/primitives';
import { formatDate, validateAndCompressImage } from '@/lib/utils';
import type { Complaint } from '@/types/database';

export const MyComplaintsPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints, departments, feedback } = useData();
  const { t, statusLabel } = useLanguage();
  const [tab, setTab] = useState('all');
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [editing, setEditing] = useState<Complaint | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const [rateTarget, setRateTarget] = useState<Complaint | null>(null);
  const [rating, setRating] = useState(5);
  const [rateComment, setRateComment] = useState('');
  const [issuePersists, setIssuePersists] = useState(false);
  const [reopenImage, setReopenImage] = useState('');
  const reopenFileRef = useRef<HTMLInputElement>(null);

  const mine = useMemo(
    () => complaints.filter((c) => c.citizen_id === user?.id),
    [complaints, user?.id]
  );

  const counts = useMemo(() => {
    return {
      all: mine.filter((c) => c.status !== 'withdrawn').length,
      pending: mine.filter((c) => ['submitted', 'ai_analyzed', 'under_review'].includes(c.status)).length,
      progress: mine.filter((c) => ['assigned', 'in_progress', 'resolution_submitted', 'verified'].includes(c.status)).length,
      resolved: mine.filter((c) => c.status === 'resolved').length,
      rejected: mine.filter((c) => c.status === 'rejected').length,
    };
  }, [mine]);

  const filtered = useMemo(() => {
    return mine.filter((c) => {
      if (tab === 'all') return c.status !== 'withdrawn';
      if (tab === 'pending') return ['submitted', 'ai_analyzed', 'under_review'].includes(c.status);
      if (tab === 'progress')
        return ['assigned', 'in_progress', 'resolution_submitted', 'verified'].includes(c.status);
      if (tab === 'resolved') return c.status === 'resolved';
      if (tab === 'rejected') return c.status === 'rejected';
      return true;
    });
  }, [mine, tab]);

  const handleWithdraw = async (c: Complaint) => {
    if (!user) return;
    try {
      await withdrawComplaint(user, c.id);
      toast(t('mc.withdrawnToast', { id: c.complaint_number }), {
        action: {
          label: t('complaints.undoWithdraw'),
          onClick: async () => {
            await restoreWithdrawnComplaint(user, c.id);
            toast.success(t('mc.restoredToast', { id: c.complaint_number }));
          },
        },
        duration: 6000,
      });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editing) return;
    try {
      await updateCitizenComplaintDetails(user, editing.id, {
        title: editTitle,
        description: editDesc,
      });
      toast.success(t('mc.updatedToast'));
      setEditing(null);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleReopenFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await validateAndCompressImage(file, 5, 1000);
      setReopenImage(processed.dataUrl);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !rateTarget) return;
    try {
      await submitCitizenFeedback(user, rateTarget.id, {
        rating,
        comment: rateComment,
        issuePersists,
        evidenceImageUrl: issuePersists && reopenImage ? reopenImage : undefined,
      });
      toast.success(
        issuePersists
          ? t('mc.reopenedToast')
          : t('mc.ratedToast')
      );
      setRateTarget(null);
      setRateComment('');
      setIssuePersists(false);
      setReopenImage('');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('complaints.heading')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('complaints.subtitle')}
          </p>
        </div>
        <Link to="/citizen/report">
          <Button>
            <Plus className="w-4 h-4" /> {t('nav.reportIssue')}
          </Button>
        </Link>
      </div>

      <TabPillGroup
        layoutId="my-complaints-tabs"
        activeId={tab}
        onChange={setTab}
        tabs={[
          { id: 'all', label: t('common.all'), count: counts.all },
          { id: 'pending', label: t('complaints.tabPending'), count: counts.pending },
          { id: 'progress', label: statusLabel('in_progress'), count: counts.progress },
          { id: 'resolved', label: statusLabel('resolved'), count: counts.resolved },
          { id: 'rejected', label: statusLabel('rejected'), count: counts.rejected },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title={t('mc.emptyTitle')}
          description={t('mc.emptyDesc')}
          action={
            <Link to="/citizen/report">
              <Button size="sm">{t('nav.reportIssue')}</Button>
            </Link>
          }
        />
      ) : (
        <motion.div layout className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AnimatePresence>
            {filtered.map((c) => {
              const dept = departments.find((d) => d.id === c.department_id);
              const editable = ['submitted', 'ai_analyzed', 'under_review'].includes(c.status);
              const hasFeedback = feedback.some((f) => f.complaint_id === c.id && f.citizen_id === user?.id);

              return (
                <motion.div
                  layout
                  key={c.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, height: 0 }}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden cp-card hover:border-[#5145F5]/40 transition-colors dark:border-[#1E2B4A] dark:bg-[#111A30] dark:hover:border-[#5145F5]/50"
                >
                  <div className="flex gap-4 p-4">
                    <SafeImage
                      src={c.image_url}
                      alt={c.title}
                      className="h-24 w-28 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-[#1E2B4A]"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          {c.complaint_number}
                        </span>
                        <PriorityBadge score={c.priority_score} level={c.priority_level} />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                        {c.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CategoryBadge category={c.category} compact />
                        <StatusBadge status={c.status} />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{c.locality}</span>
                        <span>·</span>
                        <span>{formatDate(c.created_at)}</span>
                      </div>
                    </div>
                  </div>

                  {c.status === 'rejected' && c.rejection_reason && (
                    <div className="mx-4 mb-3 flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span><strong>{t('mc.reasonLabel')}</strong> {c.rejection_reason}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('mc.deptLabel')} <strong className="text-slate-700 dark:text-slate-300">{dept?.name || t('mc.pending')}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setSelected(c)}>
                        <Eye className="w-3.5 h-3.5" /> {t('mc.timelineBtn')}
                      </Button>
                      {editable && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditing(c);
                              setEditTitle(c.title);
                              setEditDesc(c.description);
                            }}
                          >
                            <Edit3 className="w-3.5 h-3.5" /> {t('common.edit')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => handleWithdraw(c)}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> {t('complaints.withdraw')}
                          </Button>
                        </>
                      )}
                      {c.status === 'resolved' && !hasFeedback && (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => setRateTarget(c)}
                        >
                          <Star className="w-3.5 h-3.5" /> {t('complaints.rateRepair')}
                        </Button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}

      {/* Accessible Edit Modal */}
      <AccessibleModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? t('mc.editTitle', { id: editing.complaint_number }) : t('mc.editTitleFallback')}
        subtitle={t('mc.editSubtitle')}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <Label htmlFor="edit-title">{t('common.title')}</Label>
            <Input id="edit-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="edit-desc">{t('common.description')}</Label>
            <Textarea id="edit-desc" rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('mc.saveChanges')}</Button>
          </div>
        </form>
      </AccessibleModal>

      {/* Accessible Feedback & Reopen Modal (with supporting evidence upload!) */}
      <AccessibleModal
        open={Boolean(rateTarget)}
        onClose={() => {
          setRateTarget(null);
          setReopenImage('');
        }}
        title={rateTarget ? t('mc.rateTitle', { id: rateTarget.complaint_number }) : t('mc.rateTitleFallback')}
        subtitle={rateTarget?.title}
      >
        <form onSubmit={handleFeedbackSubmit} className="space-y-4">
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label={t('mc.ratingAria')}>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={rating === star}
                onClick={() => setRating(star)}
                aria-label={star === 1 ? t('mc.rateStarAria', { star }) : t('mc.rateStarsAria', { star })}
                className="p-1 cursor-pointer"
              >
                <Star
                  className={
                    star <= rating
                      ? 'w-7 h-7 fill-amber-400 text-amber-400'
                      : 'w-7 h-7 text-slate-300 dark:text-slate-600'
                  }
                />
              </button>
            ))}
          </div>
          <div>
            <Label htmlFor="rate-comment">{t('mc.feedbackLabel')}</Label>
            <Textarea
              id="rate-comment"
              rows={3}
              required
              placeholder={t('mc.feedbackPlaceholder')}
              value={rateComment}
              onChange={(e) => setRateComment(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 cursor-pointer dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <input
              type="checkbox"
              checked={issuePersists}
              onChange={(e) => setIssuePersists(e.target.checked)}
            />
            <span>{t('mc.incompleteCheck')}</span>
          </label>
          {issuePersists && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <Label className="mb-0">{t('mc.evidenceLabel')}</Label>
              <input
                ref={reopenFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleReopenFile}
                className="hidden"
              />
              {reopenImage ? (
                <div className="relative">
                  <img
                    src={reopenImage}
                    alt="Supporting evidence preview"
                    className="h-32 w-full rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="absolute top-2 right-2"
                    onClick={() => setReopenImage('')}
                  >
                    {t('mc.removeBtn')}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => reopenFileRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" /> {t('mc.attachProof')}
                </Button>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRateTarget(null);
                setReopenImage('');
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant={issuePersists ? 'danger' : 'success'}>
              {issuePersists ? t('mc.reopenBtn') : t('mc.submitFeedback')}
            </Button>
          </div>
        </form>
      </AccessibleModal>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
