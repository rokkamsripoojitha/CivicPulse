import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Flame, ThumbsUp, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toggleCommunityConfirmation } from '@/services/dataStore';
import { AvatarFanOut, OdometerCounter } from '@/components/motion/MotionPrimitives';
import { CategoryBadge, PriorityBadge, SeverityBadge, StatusBadge } from '@/components/common/Badges';
import { SafeImage } from '@/components/common/SafeImage';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { Button, Card } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import type { Complaint } from '@/types/database';

export const CommunityPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints, confirmations, alerts } = useData();
  const { t } = useLanguage();
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [confirmedState, setConfirmedState] = useState<Record<string, { confirmed: boolean; count: number }>>({});

  // Clear local confirmation overrides whenever the fresh Supabase/store snapshot arrives
  useEffect(() => {
    setConfirmedState({});
  }, [complaints, confirmations]);

  const trending = useMemo(
    () =>
      [...complaints]
        .filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected')
        .sort((a, b) => b.confirmation_count - a.confirmation_count)
        .slice(0, 6),
    [complaints]
  );

  const totalConfirmations = complaints.reduce((s, c) => {
    const override = confirmedState[c.id];
    return s + (override ? override.count : c.confirmation_count);
  }, 0);
  const resolvedCount = complaints.filter((c) => c.status === 'resolved').length;

  const handleConfirm = async (c: Complaint) => {
    if (!user || busyIds[c.id]) return;
    setBusyIds((prev) => ({ ...prev, [c.id]: true }));
    try {
      const res = await toggleCommunityConfirmation(user, c.id);
      setConfirmedState((prev) => ({
        ...prev,
        [c.id]: { confirmed: res.confirmed, count: res.count },
      }));
      toast.success(
        res.confirmed
          ? t('nearby.confirmedToast', { id: c.complaint_number, count: res.count })
          : t('nearby.removedToast')
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update confirmation. Please try again.');
    } finally {
      setBusyIds((prev) => ({ ...prev, [c.id]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('community.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-[#A1AFC5]">
          {t('community.subtitle')}
        </p>
      </div>

      {/* Community Impact Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 flex items-center gap-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-[#5145F5] dark:bg-[#5145F5]/15 dark:text-[#818CF8]">
            <Users className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-[#A1AFC5]">{t('community.totalConfirmations')}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              <OdometerCounter value={totalConfirmations} />
            </p>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-[#10B981]/15 dark:text-[#34D399]">
            <CheckCircle2 className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-[#A1AFC5]">{t('community.verifiedResolutions')}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              <OdometerCounter value={resolvedCount} />
            </p>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-[#F59E0B] dark:bg-[#F59E0B]/15 dark:text-[#FBBF24]">
            <Flame className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-[#A1AFC5]">{t('community.activeAlerts')}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              <OdometerCounter value={alerts.filter((a) => a.active).length} />
            </p>
          </div>
        </Card>
      </div>

      {/* Trending Confirmed Issues */}
      <div className="space-y-3.5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#F59E0B]" /> {t('community.mostConfirmed')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {trending.map((c) => {
            const override = confirmedState[c.id];
            const confirmedByMe = override
              ? override.confirmed
              : confirmations.some((cf) => cf.complaint_id === c.id && cf.user_id === user?.id);
            const displayCount = override ? override.count : c.confirmation_count;
            const isBusy = Boolean(busyIds[c.id]);
            const realConfirmers = confirmations
              .filter((cf) => cf.complaint_id === c.id)
              .map((cf) => cf.user_name);
            const names = Array.from(new Set([c.citizen_name, ...realConfirmers]));
            const extraCount = Math.max(0, displayCount - realConfirmers.length);
            return (
              <Card key={c.id} className="overflow-hidden flex flex-col cp-card-hover">
                <button
                  type="button"
                  onClick={() => setSelected(c)}
                  className="relative aspect-[16/10] w-full bg-slate-100 dark:bg-[#0D152B] cursor-pointer text-left overflow-hidden"
                  aria-label={`Inspect ${c.complaint_number}: ${c.title}`}
                >
                  <SafeImage
                    src={c.image_url}
                    alt={c.title}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                    <SeverityBadge severity={c.severity} />
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                  </div>
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-[#A1AFC5]">
                      {c.locality} · <span className="font-mono text-[#5145F5] dark:text-[#818CF8]">{c.complaint_number}</span>
                    </p>
                    <h3
                      onClick={() => setSelected(c)}
                      className="text-sm font-semibold text-slate-900 dark:text-white mt-1 line-clamp-2 cursor-pointer hover:text-[#5145F5] dark:hover:text-[#818CF8] transition-colors"
                    >
                      {c.title}
                    </h3>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <CategoryBadge category={c.category} compact />
                      <StatusBadge status={c.status} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-[#1E2B4A]">
                    <div className="flex items-center gap-2 min-w-0">
                      <AvatarFanOut names={names} extraCount={extraCount} />
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        {displayCount}
                      </span>
                    </div>
                    {c.status !== 'resolved' ? (
                      <Button
                        size="sm"
                        loading={isBusy}
                        disabled={!user || isBusy}
                        aria-pressed={confirmedByMe}
                        title={
                          confirmedByMe
                            ? 'Confirmed by you — click to remove confirmation'
                            : 'Confirm you also see this issue'
                        }
                        variant={confirmedByMe ? 'success' : 'outline'}
                        className={cn(
                          'shrink-0 min-w-[104px]',
                          !confirmedByMe &&
                            'hover:border-[#5145F5]/60 hover:text-[#5145F5] dark:hover:border-[#5145F5]/60 dark:hover:text-[#818CF8]'
                        )}
                        onClick={() => handleConfirm(c)}
                      >
                        {confirmedByMe ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <ThumbsUp className="w-3.5 h-3.5" />
                        )}
                        {confirmedByMe ? t('community.confirmed') : t('community.confirm')}
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-[#10B981]/15 dark:border-[#10B981]/30 dark:text-[#34D399]">
                        <CheckCircle2 className="w-3 h-3" /> Resolved
                      </span>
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
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#F59E0B]" /> {t('community.activeAdvisories')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {alerts.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 p-3.5 dark:border-[#1E2B4A] dark:bg-[#0B1228]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-bold uppercase text-[#5145F5] dark:text-[#818CF8]">{a.locality}</span>
                <SeverityBadge severity={a.severity} />
              </div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">{a.title}</p>
              <p className="text-[11px] text-slate-600 dark:text-[#A1AFC5] mt-1">{a.message}</p>
            </div>
          ))}
        </div>
      </Card>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
