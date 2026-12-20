import { CATEGORY_MAP, STATUS_META } from '@/lib/constants';
import type { AssistantMessage } from '@/types/ai';
import type { Complaint, Department, Profile, SupportedLanguage } from '@/types/database';
import { computePredictiveHotspots } from './aiEngine';

interface AssistantContext {
  user: Profile;
  complaints: Complaint[];
  departments: Department[];
  language: SupportedLanguage;
}

export function getSuggestedPrompts(role: Profile['role']): string[] {
  if (role === 'citizen') {
    return [
      'Check status of my complaints',
      'How does the resolution process work?',
      'Which issues are nearby or urgent?',
      'Tips for reporting a clear issue photo',
    ];
  }
  if (role === 'worker') {
    return [
      'Show my active assigned tasks',
      'What makes a good after-repair photo?',
      'Which task has the highest priority?',
    ];
  }
  return [
    'Summarize pending critical complaints',
    'Which hotspots need preventive maintenance?',
    'Compare department workloads',
    'Explain how priority scores work',
  ];
}

/**
 * Role-scoped AI Assistant (respects data visibility strictly — never leaks
 * private citizen info or authority-only data to unauthorized roles).
 */
export function generateAssistantReply(prompt: string, ctx: AssistantContext): AssistantMessage {
  const { user, complaints, departments, language } = ctx;
  const q = prompt.toLowerCase();

  let content = '';
  const disclaimer = 'Local Context-Aware Assistant (demo mode). Verify critical decisions in the dashboard.';

  if (user.role === 'citizen') {
    const mine = complaints.filter((c) => c.citizen_id === user.id && c.status !== 'withdrawn');
    const active = mine.filter((c) => c.status !== 'resolved' && c.status !== 'rejected');

    if (q.includes('status') || q.includes('my complaint') || q.includes('track')) {
      if (mine.length === 0) {
        content = 'You have not submitted any complaints yet. Click **Report an Issue** to upload a photo and get instant AI analysis.';
      } else {
        const lines = mine
          .slice(0, 4)
          .map(
            (c) =>
              `• **${c.complaint_number}** (${CATEGORY_MAP[c.category].shortLabel}, ${c.locality}): ${STATUS_META[c.status].label} — Priority ${c.priority_score}/100`
          )
          .join('\n');
        content = `You have **${mine.length}** active/historical complaint(s) (**${active.length}** currently open):\n\n${lines}`;
      }
    } else if (q.includes('how') || q.includes('process') || q.includes('work')) {
      content =
        'CivicPulse uses an 8-stage transparent workflow:\n\n1. **Submitted** → You upload a photo, description & pin.\n2. **AI Analyzed** → Suggests category, severity & checks duplicates.\n3. **Under Review** → Municipal team verifies scope.\n4. **Assigned** → Routed to department & field worker.\n5. **In Progress** → Crew begins on-site repair.\n6. **Resolution Submitted** → Worker uploads after-repair photo.\n7. **Verified** → AI + human reviewer compare before/after.\n8. **Resolved** → You rate the repair or reopen if incomplete.';
    } else if (q.includes('nearby') || q.includes('urgent') || q.includes('around')) {
      const publicTop = complaints
        .filter((c) => c.status !== 'withdrawn' && c.status !== 'rejected' && c.status !== 'resolved')
        .sort((a, b) => b.priority_score - a.priority_score)
        .slice(0, 4);
      content =
        `Top unresolved public issues around ${user.locality || 'Hyderabad'}:\n\n` +
        publicTop
          .map(
            (c) =>
              `• **${c.title}** — ${c.locality} (${c.priority_level.toUpperCase()}, ${c.confirmation_count} confirmations)`
          )
          .join('\n') +
        '\n\nOpen **Nearby Issues** to confirm any issue you also witness instead of creating a duplicate.';
    } else if (q.includes('photo') || q.includes('tip') || q.includes('report')) {
      content =
        'Tips for faster verification:\n• Capture in daylight with a landmark (curb, pole, or shop sign) visible.\n• Stand safely 2–3 meters back so scale is clear.\n• Pin the exact spot using GPS or drag the map marker.\n• You can write in **English, Hindi, or Telugu**!';
    } else {
      content = `Hi ${user.full_name.split(' ')[0]}! I can help you track your **${mine.length}** complaints, explain the resolution workflow, or highlight nearby community issues needing confirmation.`;
    }
  } else if (user.role === 'worker') {
    const mine = complaints.filter(
      (c) => c.status !== 'resolved' && c.status !== 'withdrawn' && c.status !== 'rejected' && c.assigned_worker_id
    );
    if (q.includes('photo') || q.includes('proof') || q.includes('after')) {
      content =
        'For smooth AI + authority resolution approval:\n• Take the **after-repair photo from the same angle** as the original defect.\n• Ensure good lighting and no camera blur.\n• Add a short note describing material/work completed (e.g., hot-mix patch, valve replacement, drain desilting).';
    } else if (q.includes('priority') || q.includes('highest')) {
      const top = [...mine].sort((a, b) => b.priority_score - a.priority_score)[0];
      content = top
        ? `Highest-priority field task: **${top.complaint_number}** — ${top.title} (${top.locality}), scored **${top.priority_score}/100** (${top.priority_level.toUpperCase()}). ${top.priority_reason}`
        : 'All assigned tasks are currently cleared!';
    } else {
      content = `You can view your assigned field tasks directly in **Assigned Tasks**. Update status to *In Progress* once on-site, and submit an after-repair photo when completed.`;
    }
  } else {
    // Authority (Admin / Dept Manager)
    const scoped =
      user.role === 'department_manager' && user.department_id
        ? complaints.filter((c) => c.department_id === user.department_id || !c.department_id)
        : complaints;

    const open = scoped.filter((c) => !['resolved', 'withdrawn', 'rejected'].includes(c.status));
    const critical = open.filter((c) => c.priority_level === 'critical' || c.severity === 'critical');

    if (q.includes('critical') || q.includes('pending') || q.includes('urgent')) {
      const top = [...critical]
        .sort((a, b) => b.priority_score - a.priority_score)
        .slice(0, 4);
      content = top.length
        ? `There are **${critical.length}** open critical complaints (out of ${open.length} open total):\n\n` +
          top
            .map(
              (c) =>
                `• **${c.complaint_number}** (${c.locality}) — ${c.title} · Score **${c.priority_score}/100** · ${c.confirmation_count} confirmations`
            )
            .join('\n')
        : `Good news — zero unresolved critical complaints in your scope right now (${open.length} other open items).`;
    } else if (q.includes('hotspot') || q.includes('prevent') || q.includes('cluster') || q.includes('trend')) {
      const hotspots = computePredictiveHotspots(scoped).slice(0, 3);
      content =
        'Top recurring issue clusters (based on historical demo records):\n\n' +
        hotspots
          .map(
            (h) =>
              `• **${h.locality} · ${CATEGORY_MAP[h.category].shortLabel}** (${h.recurrenceRisk.toUpperCase()} risk, ${h.complaintCount} reports) — ${h.recommendation}`
          )
          .join('\n') +
        '\n\nVisit **AI Insights** for full trend breakdowns.';
    } else if (q.includes('department') || q.includes('workload')) {
      const rows = departments.map((d) => {
        const count = scoped.filter(
          (c) => c.department_id === d.id && !['resolved', 'withdrawn', 'rejected'].includes(c.status)
        ).length;
        return `• **${d.name} (${d.code})**: ${count} open ticket(s) · SLA ${d.sla_hours}h`;
      });
      content = `Current open workload across departments:\n\n${rows.join('\n')}`;
    } else if (q.includes('priority') || q.includes('score')) {
      content =
        'Priority scores (0–100) are explainable and additive:\n• Severity (up to 32 pts)\n• Public safety impact (up to 18 pts)\n• Proximity to schools/hospitals/transit (up to 15 pts)\n• Community confirmations (up to 15 pts)\n• Days unresolved (up to 12 pts)\n• Recurrence cluster (up to 8 pts)\n\nAuthorities can override any score with a mandatory logged reason.';
    } else {
      const pendingVerify = scoped.filter((c) => c.status === 'resolution_submitted').length;
      content = `Executive Snapshot: **${open.length}** open complaints, **${critical.length}** critical, and **${pendingVerify}** awaiting resolution verification. Ask me to summarize critical items, department workload, or hotspot clusters.`;
    }
  }

  return {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'assistant',
    content,
    timestamp: new Date().toISOString(),
    language,
    suggestions: getSuggestedPrompts(user.role),
    disclaimer,
  };
}
