import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Flame, ThumbsUp, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toggleCommunityConfirmation } from '@/services/dataStore';
import { AvatarFanOut, OdometerCounter } from '@/components/motion/MotionPrimitives';
import { CategoryBadge, PriorityBadge, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { Button, Card } from '@/components/ui/primitives';
import type { Complaint } from '@/types/database';

export const CommunityPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints, confirmations, alerts } = useData();
  const { t } = useLanguage();
  const [selected, setSelected] = useState<Complaint | null>(null);

  const trending = useMemo(
    () =>
      [...complaints]
        .filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected')
        .sort((a, b) => b.confirmation_count - a.confirmation_count)
        .slice(0, 6),
    [complaints]
  );

  const totalConfirmations = complaints.reduce((s, c) => s + c.confirmation_count, 0);
  const resolvedCount = complaints.filter((c) => c.status === 'resolved').length;

  const handleConfirm = async (c: Complaint) => {
    if (!user) return;
    const res = await toggleCommunityConfirmation(user, c.id);
    toast.success(res.confirmed ? t('community.addedToast') : t('nearby.removedToast'));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('community.title')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('community.subtitle')}
        </p>
      </div>

      {/* Community Impact Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
            <Users className="w-6 h-6" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">{t('community.totalConfirmations')}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              <OdometerCounter value={totalConfirmations} />
            </p>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">{t('community.verifiedResolutions')}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              <OdometerCounter value={resolvedCount} />
            </p>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
            <Flame className="w-6 h-6" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">{t('community.activeAlerts')}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              <OdometerCounter value={alerts.filter((a) => a.active).length} />
            </p>
          </div>
        </Card>
      </div>

      {/* Trending Confirmed Issues */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Flame className="w-4 h-4 text-amber-500" /> {t('community.mostConfirmed')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trending.map((c) => {
            const confirmedByMe = confirmations.some(
              (cf) => cf.complaint_id === c.id && cf.user_id === user?.id
            );
            const realConfirmers = confirmations
              .filter((cf) => cf.complaint_id === c.id)
              .map((cf) => cf.user_name);
            const names = Array.from(new Set([c.citizen_name, ...realConfirmers]));
            const extraCount = Math.max(0, c.confirmation_count - realConfirmers.length);
            return (
              <Card key={c.id} className="overflow-hidden flex flex-col cp-card-hover">
                <div className="relative h-36 bg-slate-200 cursor-pointer" onClick={() => setSelected(c)}>
                  <img src={c.image_url} alt={c.title} className="h-full w-full object-cover" />
                  <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                    <SeverityBadge severity={c.severity} />
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">{c.locality} · {c.complaint_number}</p>
                    <h3
                      onClick={() => setSelected(c)}
                      className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 line-clamp-2 cursor-pointer hover:text-indigo-600"
                    >
                      {c.title}
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <CategoryBadge category={c.category} compact />
                      <StatusBadge status={c.status} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <AvatarFanOut
                        names={names}
                        extraCount={extraCount}
                      />
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                        {c.confirmation_count}
                      </span>
                    </div>
                    {c.status !== 'resolved' && (
                      <Button
                        size="sm"
                        variant={confirmedByMe ? 'success' : 'outline'}
                        onClick={() => handleConfirm(c)}
                      >
                        <ThumbsUp className="w-3 h-3" /> {confirmedByMe ? t('community.confirmed') : t('community.confirm')}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Local Alerts */}
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500" /> {t('community.activeAdvisories')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {alerts.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-bold uppercase text-indigo-600">{a.locality}</span>
                <SeverityBadge severity={a.severity} />
              </div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">{a.message}</p>
            </div>
          ))}
        </div>
      </Card>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
