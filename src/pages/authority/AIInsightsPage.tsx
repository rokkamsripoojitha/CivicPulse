import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Brain, Copy, Flame, Info, ShieldCheck, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { computePredictiveHotspots } from '@/services/aiEngine';
import { dismissDuplicateFlag, scopeComplaintsForAuthority } from '@/services/dataStore';
import { CategoryBadge, PriorityBadge, StatusBadge } from '@/components/common/Badges';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { Button, Card } from '@/components/ui/primitives';
import { cn, formatDate } from '@/lib/utils';
import type { Complaint } from '@/types/database';

export const AIInsightsPage: React.FC = () => {
  const { user } = useAuth();
  const { complaints: allComplaints } = useData();
  const { t } = useLanguage();
  const [selected, setSelected] = useState<Complaint | null>(null);

  const complaints = useMemo(
    () => (user ? scopeComplaintsForAuthority(user, allComplaints) : []),
    [user, allComplaints]
  );

  const hotspots = useMemo(() => computePredictiveHotspots(complaints), [complaints]);
  const duplicates = useMemo(
    () => complaints.filter((c) => c.is_duplicate_flagged && c.status !== 'withdrawn'),
    [complaints]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Brain className="w-6 h-6 text-indigo-600" /> {t('ins.title')}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {t('ins.subtitle')}
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
        <span>{t('ins.transparencyNote')}</span>
      </div>

      {/* Duplicate Review Queue */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Copy className="w-4 h-4 text-amber-500" /> {t('ins.dupQueueTitle', { count: duplicates.length })}
          </h2>
        </div>
        {duplicates.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">
            {t('ins.noDuplicates')}
          </p>
        ) : (
          <div className="space-y-2.5">
            {duplicates.map((dup) => {
              const parent = complaints.find((c) => c.id === dup.duplicate_of_id);
              return (
                <div
                  key={dup.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/20"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-800 dark:text-amber-300">
                        {dup.complaint_number}
                      </span>
                      <span className="text-xs text-slate-500">{t('ins.mayDuplicate')}</span>
                      <span className="font-mono text-xs font-bold text-indigo-600">
                        {parent?.complaint_number || t('ins.nearbyTicket')}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{dup.title}</p>
                    {parent && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {t('ins.existingTicket', { title: parent.title, count: parent.confirmation_count })}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" variant="outline" onClick={() => setSelected(dup)}>
                      {t('common.inspect')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        if (!user) return;
                        await dismissDuplicateFlag(user, dup.id);
                        toast.success(t('ins.distinctToast'));
                      }}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> {t('ins.keepDistinct')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Recurring Hotspots Grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Flame className="w-4 h-4 text-rose-500" /> {t('ins.hotspotsTitle', { count: hotspots.length })}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hotspots.map((h) => {
            const TrendIcon =
              h.trend === 'rising' ? TrendingUp : h.trend === 'declining' ? TrendingDown : Minus;
            return (
              <Card key={h.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-slate-900 dark:text-white">{h.locality}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <CategoryBadge category={h.category} compact />
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase',
                          h.recurrenceRisk === 'high'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                            : h.recurrenceRisk === 'moderate'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        )}
                      >
                        {t('ins.riskLabel', { risk: h.recurrenceRisk })}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {h.complaintCount}
                    </p>
                    <p className="text-[10px] text-slate-500">{t('ins.reportsOpen', { open: h.unresolvedCount })}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <TrendIcon
                      className={cn(
                        'w-3.5 h-3.5',
                        h.trend === 'rising'
                          ? 'text-rose-500'
                          : h.trend === 'declining'
                            ? 'text-emerald-500'
                            : 'text-slate-400'
                      )}
                    />
                    <span className="capitalize">{t('ins.recentTrend')} <strong>{h.trend}</strong></span>
                  </span>
                  <span>·</span>
                  <span>{t('ins.avgSeverity', { score: h.avgSeverityScore })}</span>
                  {h.firstReportedAt && h.latestReportedAt && (
                    <>
                      <span>·</span>
                      <span>
                        {t('rec.periodLabel')} <strong>{formatDate(h.firstReportedAt)}</strong> – <strong>{formatDate(h.latestReportedAt)}</strong>
                      </span>
                    </>
                  )}
                </div>

                {/* Open vs Resolved & Excluded Duplicates */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-300">
                    {t('rec.openPill', { count: h.unresolvedCount })}
                  </span>
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300">
                    {t('rec.resolvedPill', { count: h.resolvedCount ?? Math.max(0, h.complaintCount - h.unresolvedCount) })}
                  </span>
                  {(h.excludedDuplicateCount ?? 0) > 0 && (
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300">
                      {t('rec.excludedDupPill', { count: h.excludedDuplicateCount ?? 0 })}
                    </span>
                  )}
                </div>

                {/* Linked distinct complaints */}
                {h.relatedComplaintIds && h.relatedComplaintIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {h.relatedComplaintIds.slice(0, 5).map((cid) => {
                      const item = complaints.find((c) => c.id === cid);
                      if (!item) return null;
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => setSelected(item)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-600 hover:border-indigo-400 hover:bg-indigo-50 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400"
                        >
                          {item.complaint_number}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs text-slate-700 dark:bg-slate-800/60 dark:border-slate-800 dark:text-slate-300">
                  <strong className="text-indigo-700 dark:text-indigo-300">{t('ins.preventiveTitle')}</strong>{' '}
                  {h.recommendation}
                </div>
                <p className="text-[10px] text-slate-400">{h.basisNote}</p>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Explainable priority distribution */}
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {t('ins.topPriorityTitle')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {complaints
            .filter((c) => !['resolved', 'withdrawn', 'rejected'].includes(c.status))
            .sort((a, b) => b.priority_score - a.priority_score)
            .slice(0, 4)
            .map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelected(c)}
                className="rounded-xl border border-slate-200 p-3 text-left hover:border-indigo-300 transition-colors cursor-pointer dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-mono text-[11px] font-bold text-indigo-600">{c.complaint_number}</span>
                  <div className="flex items-center gap-1.5">
                    <PriorityBadge score={c.priority_score} level={c.priority_level} />
                    <StatusBadge status={c.status} />
                  </div>
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">{c.title}</p>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{c.priority_reason}</p>
              </button>
            ))}
        </div>
      </Card>

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};
