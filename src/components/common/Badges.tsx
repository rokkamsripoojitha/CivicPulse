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
} from 'lucide-react';
import { CATEGORY_MAP, SEVERITY_META, STATUS_META } from '@/lib/constants';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils';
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
