import React, { useMemo } from 'react';
import { Info, Scale, Star, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isDemoModeActive } from '@/lib/supabase';
import { formatHoursToReadable } from '@/lib/utils';
import { Card } from '@/components/ui/primitives';

export const PublicAccountability: React.FC = () => {
  const { departments, complaints, feedback } = useData();
  const { t } = useLanguage();

  const cards = useMemo(() => {
    return departments.map((d) => {
      const list = complaints.filter((c) => c.department_id === d.id && c.status !== 'withdrawn');
      const resolved = list.filter((c) => c.status === 'resolved');
      const pending = list.filter((c) => !['resolved', 'rejected'].includes(c.status));
      const overdue = pending.filter((c) => {
        const ageHours = (Date.now() - new Date(c.created_at).getTime()) / 3600000;
        return ageHours > d.sla_hours;
      });
      const avgHours = resolved.length
        ? resolved.reduce(
            (s, c) =>
              s +
              Math.max(
                2,
                (new Date(c.resolved_at || c.updated_at).getTime() -
                  new Date(c.created_at).getTime()) /
                  3600000
              ),
            0
          ) / resolved.length
        : 0;
      const dFeedback = feedback.filter((f) =>
        list.some((c) => c.id === f.complaint_id)
      );
      const satisfaction: number | null = dFeedback.length
        ? dFeedback.reduce((s, f) => s + f.rating, 0) / dFeedback.length
        : null;

      const rate: number | null = list.length ? resolved.length / list.length : null;

      // Compute weighted score using ONLY real available metrics (no fake defaults!)
      let score: number | null = null;
      if (rate !== null) {
        const slaScore =
          pending.length > 0 ? 1 - overdue.length / pending.length : 1;
        if (satisfaction !== null) {
          score = Math.min(
            100,
            Math.round(rate * 45 + slaScore * 30 + (satisfaction / 5) * 25)
          );
        } else {
          // Renormalize weights cleanly across resolution rate (60%) & SLA (40%)
          score = Math.min(100, Math.round(rate * 60 + slaScore * 40));
        }
      }

      return {
        dept: d,
        received: list.length,
        resolved: resolved.length,
        pending: pending.length,
        overdue: overdue.length,
        avgHours,
        satisfaction,
        score,
      };
    });
  }, [departments, complaints, feedback]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Scale className="w-6 h-6 text-indigo-600" /> {t('authority.accountabilityTitle')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('authority.accountabilitySubtitle')}
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
        <span>
          <strong>{t('acct.disclaimerTitle')}</strong>{' '}
          {isDemoModeActive ? t('acct.disclaimerDemo') : t('acct.disclaimerLive')}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((item) => (
          <Card key={item.dept.id} className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span
                  className="inline-block rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: item.dept.color }}
                >
                  {item.dept.code}
                </span>
                <h2 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                  {item.dept.name}
                </h2>
              </div>
              <div className="text-right">
                <p className="text-3xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {item.score !== null ? item.score : '—'}
                </p>
                <p className="text-[10px] uppercase font-semibold text-slate-400">
                  {item.score !== null
                    ? isDemoModeActive
                      ? t('authority.demoIndex')
                      : t('authority.serviceIndex')
                    : t('common.noData')}
                </p>
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${item.score ?? 0}%`, backgroundColor: item.dept.color }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[10px] text-slate-500">{t('authority.receivedResolved')}</p>
                <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  {item.received} / {item.resolved}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[10px] text-slate-500">{t('authority.avgResolution')}</p>
                <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-indigo-500" />
                  {formatHoursToReadable(item.avgHours)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[10px] text-slate-500">{t('authority.pendingOverdue')}</p>
                <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  {item.pending} / <span className={item.overdue > 0 ? 'text-red-600' : ''}>{item.overdue}</span>
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[10px] text-slate-500">{t('authority.citizenSatisfaction')}</p>
                <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  {item.satisfaction !== null ? `${item.satisfaction.toFixed(1)} / 5.0` : t('authority.noRatings')}
                </p>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
