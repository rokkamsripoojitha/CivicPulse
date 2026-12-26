import type {
  Complaint,
  ComplaintStatusHistory,
  Department,
  IssueCategory,
  IssueSeverity,
} from '@/types/database';

export type SlaStatus = 'on_track' | 'at_risk' | 'overdue' | 'escalated' | 'met' | 'closed';

/** Standard municipal resolution targets (hours) by complaint severity. */
export const SEVERITY_SLA_HOURS: Record<IssueSeverity, number> = {
  critical: 12,
  high: 24,
  medium: 48,
  low: 72,
};

/** Prefix written into complaint_status_history.note for real escalation events (no schema change required). */
export const ESCALATION_NOTE_PREFIX = '[ESCALATED]';

export interface ComplaintSlaInfo {
  status: SlaStatus;
  deadlineIso: string;
  deadlineMs: number;
  deadlineSource: 'assigned' | 'severity';
  targetHours: number;
  remainingMs: number;
  elapsedPct: number;
  isOverdue: boolean;
  isEscalated: boolean;
  escalationEvents: ComplaintStatusHistory[];
  countdownLabel: string;
}

export interface SlaSummary {
  activeTotal: number;
  onTrack: number;
  atRisk: number;
  overdue: number;
  escalated: number;
  met: number;
}

export interface AreaIntelligenceRow {
  area: string;
  total: number;
  open: number;
  resolved: number;
  overdue: number;
  escalated: number;
  critical: number;
  resolutionRate: number | null;
  avgResolutionHours: number | null;
  avgPriority: number;
  topCategory: IssueCategory | null;
  categoryCounts: Partial<Record<IssueCategory, number>>;
  centerLat: number;
  centerLng: number;
  problemScore: number;
}

export function isEscalationEntry(entry: ComplaintStatusHistory): boolean {
  return entry.note.trim().toUpperCase().startsWith(ESCALATION_NOTE_PREFIX);
}

export function formatSlaSpan(remainingMs: number): string {
  const absMs = Math.abs(remainingMs);
  const totalMinutes = Math.max(1, Math.floor(absMs / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

export function formatSlaCountdown(remainingMs: number): string {
  const span = formatSlaSpan(remainingMs);
  return remainingMs < 0 ? `Overdue ${span}` : `${span} left`;
}

export function getComplaintSlaTargetHours(
  complaint: Complaint,
  department?: Department
): number {
  const severityHours = SEVERITY_SLA_HOURS[complaint.severity] ?? 48;
  if (department && Number.isFinite(department.sla_hours) && department.sla_hours > 0) {
    return Math.min(severityHours, department.sla_hours);
  }
  return severityHours;
}

export function computeComplaintSla(
  complaint: Complaint,
  statusHistory: ComplaintStatusHistory[] = [],
  department?: Department,
  nowMs: number = Date.now()
): ComplaintSlaInfo {
  const createdMs = new Date(complaint.created_at).getTime();
  const baseTargetHours = getComplaintSlaTargetHours(complaint, department);

  let deadlineMs = createdMs + baseTargetHours * 3_600_000;
  let deadlineSource: 'assigned' | 'severity' = 'severity';

  if (complaint.deadline) {
    const parsed = new Date(complaint.deadline).getTime();
    if (Number.isFinite(parsed) && parsed > 0) {
      deadlineMs = parsed;
      deadlineSource = 'assigned';
    }
  }

  const totalWindowMs = Math.max(3_600_000, deadlineMs - createdMs);
  const targetHours = Math.max(1, Math.round(totalWindowMs / 3_600_000));
  const escalationEvents = statusHistory
    .filter((h) => h.complaint_id === complaint.id && isEscalationEntry(h))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const isEscalated = escalationEvents.length > 0;

  if (complaint.status === 'withdrawn' || complaint.status === 'rejected') {
    return {
      status: 'closed',
      deadlineIso: new Date(deadlineMs).toISOString(),
      deadlineMs,
      deadlineSource,
      targetHours,
      remainingMs: 0,
      elapsedPct: 100,
      isOverdue: false,
      isEscalated,
      escalationEvents,
      countdownLabel: 'Closed',
    };
  }

  if (complaint.status === 'resolved') {
    const resolvedMs = new Date(complaint.resolved_at || complaint.updated_at).getTime();
    const diffMs = deadlineMs - resolvedMs;
    const met = diffMs >= 0;
    return {
      status: met ? 'met' : 'overdue',
      deadlineIso: new Date(deadlineMs).toISOString(),
      deadlineMs,
      deadlineSource,
      targetHours,
      remainingMs: diffMs,
      elapsedPct: 100,
      isOverdue: !met,
      isEscalated,
      escalationEvents,
      countdownLabel: met ? 'SLA met' : 'Resolved late',
    };
  }

  const remainingMs = deadlineMs - nowMs;
  const elapsedMs = Math.max(0, nowMs - createdMs);
  const elapsedPct = Math.min(100, Math.round((elapsedMs / totalWindowMs) * 100));
  const isOverdue = remainingMs < 0;

  let status: SlaStatus = 'on_track';
  if (isEscalated) {
    status = 'escalated';
  } else if (isOverdue) {
    status = 'overdue';
  } else if (remainingMs <= totalWindowMs * 0.25) {
    status = 'at_risk';
  }

  return {
    status,
    deadlineIso: new Date(deadlineMs).toISOString(),
    deadlineMs,
    deadlineSource,
    targetHours,
    remainingMs,
    elapsedPct,
    isOverdue,
    isEscalated,
    escalationEvents,
    countdownLabel: formatSlaCountdown(remainingMs),
  };
}

export function computeSlaSummary(
  complaints: Complaint[],
  statusHistory: ComplaintStatusHistory[] = [],
  departments: Department[] = [],
  nowMs: number = Date.now()
): SlaSummary {
  const deptMap = new Map(departments.map((d) => [d.id, d]));
  const summary: SlaSummary = {
    activeTotal: 0,
    onTrack: 0,
    atRisk: 0,
    overdue: 0,
    escalated: 0,
    met: 0,
  };

  for (const c of complaints) {
    if (c.status === 'withdrawn' || c.status === 'rejected') continue;
    const dept = c.department_id ? deptMap.get(c.department_id) : undefined;
    const sla = computeComplaintSla(c, statusHistory, dept, nowMs);
    if (c.status === 'resolved') {
      if (sla.status === 'met') summary.met += 1;
      continue;
    }
    summary.activeTotal += 1;
    if (sla.status === 'escalated') summary.escalated += 1;
    if (sla.isOverdue) summary.overdue += 1;
    else if (sla.status === 'at_risk') summary.atRisk += 1;
    else if (sla.status === 'on_track') summary.onTrack += 1;
  }

  return summary;
}

/**
 * Aggregates real complaint records strictly by their stored `locality` field.
 * Does NOT invent ward numbers/boundaries when no ward column exists in the database.
 */
export function computeAreaIntelligence(
  complaints: Complaint[],
  statusHistory: ComplaintStatusHistory[] = [],
  departments: Department[] = [],
  nowMs: number = Date.now()
): AreaIntelligenceRow[] {
  const deptMap = new Map(departments.map((d) => [d.id, d]));
  const groups = new Map<string, Complaint[]>();

  for (const c of complaints) {
    if (c.status === 'withdrawn' || c.status === 'rejected') continue;
    const area = (c.locality || 'Unspecified').trim();
    const list = groups.get(area) || [];
    list.push(c);
    groups.set(area, list);
  }

  const rows: AreaIntelligenceRow[] = [];
  groups.forEach((items, area) => {
    const resolved = items.filter((i) => i.status === 'resolved');
    const open = items.filter((i) => i.status !== 'resolved');
    let overdue = 0;
    let escalated = 0;
    let critical = 0;
    const categoryCounts: Partial<Record<IssueCategory, number>> = {};

    for (const item of items) {
      categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
      const dept = item.department_id ? deptMap.get(item.department_id) : undefined;
      const sla = computeComplaintSla(item, statusHistory, dept, nowMs);
      if (item.status !== 'resolved') {
        if (sla.isOverdue) overdue += 1;
        if (sla.isEscalated) escalated += 1;
        if (item.severity === 'critical' || item.priority_level === 'critical') critical += 1;
      }
    }

    let topCategory: IssueCategory | null = null;
    let topCount = 0;
    (Object.entries(categoryCounts) as Array<[IssueCategory, number]>).forEach(([cat, cnt]) => {
      if (cnt > topCount) {
        topCount = cnt;
        topCategory = cat;
      }
    });

    const avgResolutionHours = resolved.length
      ? resolved.reduce((acc, r) => {
          const hrs =
            (new Date(r.resolved_at || r.updated_at).getTime() - new Date(r.created_at).getTime()) /
            3_600_000;
          return acc + Math.max(0.5, hrs);
        }, 0) / resolved.length
      : null;

    const avgPriority = items.length
      ? Math.round(items.reduce((s, i) => s + i.priority_score, 0) / items.length)
      : 0;

    const centerLat = items.reduce((s, i) => s + i.latitude, 0) / items.length;
    const centerLng = items.reduce((s, i) => s + i.longitude, 0) / items.length;

    const resolutionRate = items.length ? Math.round((resolved.length / items.length) * 100) : null;
    const problemScore = overdue * 25 + escalated * 20 + critical * 18 + open.length * 8;

    rows.push({
      area,
      total: items.length,
      open: open.length,
      resolved: resolved.length,
      overdue,
      escalated,
      critical,
      resolutionRate,
      avgResolutionHours,
      avgPriority,
      topCategory,
      categoryCounts,
      centerLat,
      centerLng,
      problemScore,
    });
  });

  return rows.sort((a, b) => b.problemScore - a.problemScore || b.total - a.total);
}

export function isWithinDateRange(
  isoDate: string,
  range: 'all' | '7d' | '30d' | '90d',
  nowMs: number = Date.now()
): boolean {
  if (range === 'all') return true;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  return nowMs - new Date(isoDate).getTime() <= days * 86_400_000;
}
