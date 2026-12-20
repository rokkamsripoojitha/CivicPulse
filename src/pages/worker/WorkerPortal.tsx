import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Upload,
  Wrench,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { submitResolutionEvidence, updateComplaintStatus } from '@/services/dataStore';
import { formatDate, validateAndCompressImage } from '@/lib/utils';
import { CategoryBadge, PriorityBadge, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { AccessibleModal } from '@/components/common/AccessibleModal';
import { DemoBanner, EmptyState } from '@/components/common/Controls';
import { Button, Card, Label, Textarea } from '@/components/ui/primitives';
import type { Complaint } from '@/types/database';

export const WorkerPortal: React.FC = () => {
  const { user } = useAuth();
  const { complaints, workers, resolutionEvidence, resolutionReviews } = useData();
  const fileRef = useRef<HTMLInputElement>(null);

  const [uploadTarget, setUploadTarget] = useState<Complaint | null>(null);
  const [afterImage, setAfterImage] = useState('');
  const [workerNotes, setWorkerNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const myWorkerRecord = workers.find((w) => w.profile_id === user?.id);

  // Strict worker isolation: show ONLY tasks explicitly assigned to this worker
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

  const handleStartWork = async (c: Complaint) => {
    if (!user) return;
    try {
      await updateComplaintStatus(user, c.id, 'in_progress', `Field crew ${user.full_name} reached site and started repair.`);
      toast.success(`${c.complaint_number} marked In Progress.`);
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
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSubmitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !uploadTarget) return;
    if (!afterImage) {
      toast.error('Please upload an after-repair photograph.');
      return;
    }
    setSubmitting(true);
    try {
      const ev = await submitResolutionEvidence(user, uploadTarget.id, afterImage, workerNotes);
      toast.success(
        `Proof submitted! AI pre-check: ${ev.ai_assessment_status.replace(/_/g, ' ')} (${Math.round(ev.ai_confidence * 100)}%).`
      );
      setUploadTarget(null);
      setAfterImage('');
      setWorkerNotes('');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          My Assigned Field Tasks
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {myWorkerRecord
            ? `${myWorkerRecord.designation} · ${myWorkerRecord.zone} · ${myWorkerRecord.completed_count} completed`
            : 'Update on-site progress and upload before/after repair proof.'}
        </p>
      </div>

      <DemoBanner />

      {assigned.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="w-6 h-6" />}
          title="All tasks completed"
          description="No pending repairs are currently assigned to you."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {assigned.map((c) => {
            const latestEv = resolutionEvidence.find((e) => e.complaint_id === c.id);
            const latestRejection = latestEv && latestEv.review_status === 'rejected'
              ? resolutionReviews.find((r) => r.evidence_id === latestEv.id && r.decision === 'rejected')
              : undefined;
            return (
              <Card key={c.id} className="overflow-hidden flex flex-col">
                <div className="relative h-40 bg-slate-200">
                  <img src={c.image_url} alt={c.title} className="h-full w-full object-cover" />
                  <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                    <SeverityBadge severity={c.severity} />
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-600">{c.complaint_number}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">{c.title}</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{c.description}</p>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{c.address}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <Clock className="w-3.5 h-3.5" />
                      Reported {formatDate(c.created_at)}
                    </div>
                    <CategoryBadge category={c.category} compact />
                  </div>

                  {latestEv && latestEv.review_status === 'rejected' && (
                    <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-[11px] text-red-700 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300 space-y-0.5">
                      <p className="font-semibold">
                        Previous proof rejected{latestRejection ? ` by ${latestRejection.reviewer_name}` : ''}:
                      </p>
                      <p>
                        {latestRejection?.comments ||
                          'Please rework and upload a clearer post-repair photograph.'}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {c.status === 'assigned' && (
                      <Button size="sm" variant="secondary" onClick={() => handleStartWork(c)}>
                        <Wrench className="w-3.5 h-3.5" /> Start Work
                      </Button>
                    )}
                    {['assigned', 'in_progress'].includes(c.status) && (
                      <Button size="sm" onClick={() => setUploadTarget(c)}>
                        <Camera className="w-3.5 h-3.5" /> Upload After-Repair Proof
                      </Button>
                    )}
                    {c.status === 'resolution_submitted' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-700 dark:text-cyan-300">
                        <Sparkles className="w-3.5 h-3.5" /> Awaiting authority verification
                      </span>
                    )}
                    {c.status === 'resolved' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                        <CheckCircle2 className="w-4 h-4" /> Approved & Closed
                      </span>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Accessible Upload Proof Modal */}
      <AccessibleModal
        open={Boolean(uploadTarget)}
        onClose={() => {
          setUploadTarget(null);
          setAfterImage('');
          setWorkerNotes('');
        }}
        title={uploadTarget ? `Submit Repair Proof · ${uploadTarget.complaint_number}` : 'Submit Repair Proof'}
        subtitle={uploadTarget?.title}
        maxWidthClass="max-w-lg"
      >
        {uploadTarget && (
          <form onSubmit={handleSubmitEvidence} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Original (Before)</Label>
                <img
                  src={uploadTarget.image_url}
                  alt="Before repair"
                  className="h-32 w-full rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <Label>Completed (After) *</Label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                {afterImage ? (
                  <img
                    src={afterImage}
                    alt="After repair preview"
                    onClick={() => fileRef.current?.click()}
                    className="h-32 w-full rounded-xl object-cover border-2 border-emerald-400 cursor-pointer"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex h-32 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500 hover:border-indigo-400 cursor-pointer dark:border-slate-700 dark:bg-slate-800"
                  >
                    <Upload className="w-5 h-5 mb-1" />
                    Upload photo
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setAfterImage(
                  uploadTarget.category === 'streetlight'
                    ? '/images/repaired_streetlight.jpg'
                    : '/images/repaired_road.jpg'
                )
              }
              className="text-[11px] font-medium text-indigo-600 hover:underline cursor-pointer"
            >
              Use matching sample repaired demo photo
            </button>

            <div>
              <Label htmlFor="worker-notes">Work Completed Notes *</Label>
              <Textarea
                id="worker-notes"
                rows={3}
                required
                placeholder="Describe materials used, repair action, and safety checks..."
                value={workerNotes}
                onChange={(e) => setWorkerNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUploadTarget(null);
                  setAfterImage('');
                  setWorkerNotes('');
                }}
              >
                Cancel
              </Button>
              <Button type="submit" loading={submitting} variant="success">
                Submit for AI & Authority Check
              </Button>
            </div>
          </form>
        )}
      </AccessibleModal>
    </div>
  );
};
