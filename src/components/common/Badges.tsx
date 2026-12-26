import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Lightbulb,
  Droplets,
  Trash2,
  Construction,
  Waves,
  HelpCircle,
  Sparkles,
  UserCheck,
  XCircle,
  Undo2,
  Wrench,
  ShieldCheck,
  Flame,
} from 'lucide-react';
import { CATEGORY_MAP, SEVERITY_META, STATUS_META } from '@/lib/constants';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
import type { SlaStatus } from '@/lib/sla';
import type { ComplaintStatus, IssueCategory, IssueSeverity, PriorityLevel } from '@/types/database';

export const CategoryIcon: React.FC<{ category: IssueCategory; className?: string }> = ({
  category,
  className = 'w-4 h-4',
}) => {
  switch (category) {
    case 'pothole':
      return <AlertTriangle className={className} />;
    case 'garbage':
      return <Trash2 className={className} />;
    case 'streetlight':
      return <Lightbulb className={className} />;
    case 'water_leakage':
      return <Droplets className={className} />;
    case 'drainage':
      return <Waves className={className} />;
    case 'infrastructure':
      return <Construction className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
};

export const CategoryBadge: React.FC<{ category: IssueCategory; compact?: boolean; className?: string }> = ({
  category,
  compact,
  className,
}) => {
  const { categoryLabel } = useLanguage();
  const m = CATEGORY_MAP[category] || CATEGORY_MAP.other;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        m.bgClass,
        m.textClass,
        m.borderClass,
        className
      )}
    >
      <CategoryIcon category={category} className="w-3.5 h-3.5" />
      <span>{categoryLabel(category, compact)}</span>
    </span>
  );
};

export const StatusBadge: React.FC<{ status: ComplaintStatus; className?: string }> = ({
  status,
  className,
}) => {
  const { statusLabel } = useLanguage();
  const m = STATUS_META[status] || STATUS_META.submitted;
  const Icon = (() => {
    switch (status) {
      case 'submitted': return Clock;
      case 'ai_analyzed': return Sparkles;
      case 'under_review': return Eye;
      case 'assigned': return UserCheck;
      case 'in_progress': return Wrench;
      case 'resolution_submitted': return AlertCircle;
      case 'verified': return ShieldCheck;
      case 'resolved': return CheckCircle2;
      case 'rejected': return XCircle;
      case 'withdrawn': return Undo2;
    }
  })();
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        m.bg,
        m.text,
        m.border,
        className
      )}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{statusLabel(status)}</span>
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: IssueSeverity; className?: string }> = ({
  severity,
  className,
}) => {
  const { severityLabel } = useLanguage();
  const m = SEVERITY_META[severity] || SEVERITY_META.medium;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap',
        m.bg,
        m.text,
        m.border,
        className
      )}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: m.color }}
        aria-hidden="true"
      />
      {severityLabel(severity)}
    </span>
  );
};

export const PriorityBadge: React.FC<{
  score: number;
  level: PriorityLevel;
  className?: string;
}> = ({ score, level, className }) => {
  const { severityLabel, t } = useLanguage();
  const m = SEVERITY_META[level] || SEVERITY_META.medium;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap',
        m.bg,
        m.text,
        m.border,
        className
      )}
      title={t('common.scoreOutOf', { score, level: severityLabel(level) })}
    >
      <span className="font-bold">{score}</span>
      <span className="opacity-65 text-[10px]">/100</span>
    </span>
  );
};

export const SlaBadge: React.FC<{
  status: SlaStatus;
  countdownLabel?: string;
  compact?: boolean;
  className?: string;
}> = ({ status, countdownLabel, compact = false, className }) => {
  const { t } = useLanguage();
  const styles: Record<SlaStatus, string> = {
    on_track:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
    at_risk:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    overdue:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-[#E5484D]/15 dark:text-[#FCA5A5] dark:border-[#E5484D]/35',
    escalated:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-200 dark:border-purple-400/35',
    met:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#10B981]/15 dark:text-[#34D399] dark:border-[#10B981]/35',
    closed:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#16213D] dark:text-[#A1AFC5] dark:border-[#1E2B4A]',
  };
  const labels: Record<SlaStatus, string> = {
    on_track: t('sla.onTrack'),
    at_risk: t('sla.atRisk'),
    overdue: t('sla.overdue'),
    escalated: t('sla.escalated'),
    met: t('sla.met'),
    closed: t('sla.closed'),
  };
  const localizeCountdown = (raw?: string) => {
    if (!raw) return '';
    if (raw === 'Closed') return t('sla.closed');
    if (raw === 'SLA met') return t('sla.met');
    if (raw === 'Resolved late') return t('sla.resolvedLate');
    if (raw.startsWith('Overdue ')) return t('sla.overdueBy', { span: raw.replace('Overdue ', '') });
    if (raw.endsWith(' left')) return t('sla.timeLeft', { span: raw.replace(' left', '') });
    return raw;
  };
  const Icon =
    status === 'escalated'
      ? Flame
      : status === 'overdue'
        ? AlertTriangle
        : status === 'at_risk'
          ? Clock
          : CheckCircle2;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap tabular-nums',
        styles[status],
        className
      )}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{labels[status]}</span>
      {!compact && countdownLabel && status !== 'closed' && status !== 'met' && (
        <span className="opacity-80 font-normal">· {localizeCountdown(countdownLabel)}</span>
      )}
    </span>
  );
};
