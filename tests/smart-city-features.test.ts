import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  ESCALATION_NOTE_PREFIX,
  computeAreaIntelligence,
  computeComplaintSla,
  computeSlaSummary,
  formatSlaCountdown,
  isWithinDateRange,
} from '@/lib/sla';
import { computePredictiveHotspots } from '@/services/aiEngine';
import { createSupabaseDataAdapter } from '@/services/repositories/supabaseDataAdapter';
import type { Complaint, ComplaintStatusHistory, Department, Profile } from '@/types/database';

const NOW = new Date('2026-12-25T12:00:00Z').getTime();

const makeDept = (overrides: Partial<Department> = {}): Department => ({
  id: 'dept-rdi',
  name: 'Roads & Infrastructure',
  code: 'RDI',
  description: 'Roads',
  categories: ['pothole'],
  sla_hours: 48,
  contact_email: 'roads@test.local',
  active_workers: 2,
  color: '#4F46E5',
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
});

const makeComplaint = (overrides: Partial<Complaint> = {}): Complaint => ({
  id: 'cmp-1',
  complaint_number: 'CP-2026-9001',
  citizen_id: 'cit-1',
  citizen_name: 'Private Name',
  title: 'Road pothole',
  category: 'pothole',
  description: 'Large pothole near crossing.',
  original_language: 'en',
  latitude: 17.44,
  longitude: 78.35,
  address: '123 Private Street',
  locality: 'Gachibowli',
  severity: 'high',
  priority_score: 65,
  priority_level: 'high',
  priority_reason: 'Traffic impact',
  priority_factors: [],
  status: 'in_progress',
  department_id: 'dept-rdi',
  confirmation_count: 1,
  affected_estimate: 20,
  ai_provider: 'gemini_edge',
  image_url: '/images/pothole.jpg',
  is_demo: true,
  created_at: new Date(NOW - 4 * 3_600_000).toISOString(),
  updated_at: new Date(NOW - 1 * 3_600_000).toISOString(),
  ...overrides,
});

describe('Smart SLA & Escalation Engine', () => {
  it('computes on_track, at_risk, overdue, escalated, met, and closed accurately', () => {
    const dept = makeDept({ sla_hours: 48 });

    // high severity => 24h target; 4h elapsed => on_track
    const onTrack = computeComplaintSla(makeComplaint({ severity: 'high' }), [], dept, NOW);
    expect(onTrack.status).toBe('on_track');
    expect(onTrack.targetHours).toBe(24);
    expect(onTrack.isOverdue).toBe(false);

    // 20h elapsed out of 24h => 4h left (<= 25%) => at_risk
    const atRisk = computeComplaintSla(
      makeComplaint({ severity: 'high', created_at: new Date(NOW - 20 * 3_600_000).toISOString() }),
      [],
      dept,
      NOW
    );
    expect(atRisk.status).toBe('at_risk');

    // critical severity => 12h target; 15h elapsed => overdue
    const overdue = computeComplaintSla(
      makeComplaint({ severity: 'critical', created_at: new Date(NOW - 15 * 3_600_000).toISOString() }),
      [],
      dept,
      NOW
    );
    expect(overdue.status).toBe('overdue');
    expect(overdue.isOverdue).toBe(true);
    expect(overdue.countdownLabel).toMatch(/^Overdue 3h/);

    // Explicit escalation history entry => escalated
    const hist: ComplaintStatusHistory[] = [
      {
        id: 'h-1',
        complaint_id: 'cmp-1',
        status: 'in_progress',
        note: `${ESCALATION_NOTE_PREFIX} Escalated by Admin: safety hazard`,
        changed_by: 'adm-1',
        changed_by_name: 'Admin',
        changed_by_role: 'admin',
        created_at: new Date(NOW - 1_800_000).toISOString(),
      },
    ];
    const escalated = computeComplaintSla(makeComplaint(), hist, dept, NOW);
    expect(escalated.status).toBe('escalated');
    expect(escalated.isEscalated).toBe(true);
    expect(escalated.escalationEvents).toHaveLength(1);

    // Resolved inside SLA => met
    const met = computeComplaintSla(
      makeComplaint({
        status: 'resolved',
        created_at: new Date(NOW - 10 * 3_600_000).toISOString(),
        resolved_at: new Date(NOW - 2 * 3_600_000).toISOString(),
      }),
      [],
      dept,
      NOW
    );
    expect(met.status).toBe('met');

    // Withdrawn => closed
    const closed = computeComplaintSla(makeComplaint({ status: 'withdrawn' }), [], dept, NOW);
    expect(closed.status).toBe('closed');
  });

  it('formats countdown spans clearly for future and overdue windows', () => {
    expect(formatSlaCountdown(26 * 3_600_000)).toBe('1d 2h left');
    expect(formatSlaCountdown(-3 * 3_600_000 - 15 * 60_000)).toBe('Overdue 3h 15m');
    expect(formatSlaCountdown(25 * 60_000)).toBe('25m left');
  });

  it('computes SLA summary and date range filtering accurately', () => {
    const dept = makeDept();
    const list = [
      makeComplaint({ id: 'a', severity: 'high', created_at: new Date(NOW - 3 * 3_600_000).toISOString() }),
      makeComplaint({ id: 'b', severity: 'critical', created_at: new Date(NOW - 14 * 3_600_000).toISOString() }),
      makeComplaint({ id: 'c', status: 'resolved', created_at: new Date(NOW - 10 * 3_600_000).toISOString(), resolved_at: new Date(NOW - 4 * 3_600_000).toISOString() }),
    ];
    const summary = computeSlaSummary(list, [], [dept], NOW);
    expect(summary.activeTotal).toBe(2);
    expect(summary.onTrack).toBe(1);
    expect(summary.overdue).toBe(1);
    expect(summary.met).toBe(1);

    expect(isWithinDateRange(new Date(NOW - 2 * 86_400_000).toISOString(), '7d', NOW)).toBe(true);
    expect(isWithinDateRange(new Date(NOW - 10 * 86_400_000).toISOString(), '7d', NOW)).toBe(false);
    expect(isWithinDateRange(new Date(NOW - 10 * 86_400_000).toISOString(), '30d', NOW)).toBe(true);
    expect(isWithinDateRange(new Date(NOW - 120 * 86_400_000).toISOString(), 'all', NOW)).toBe(true);
  });

  it('supabaseDataAdapter.escalateComplaint writes history, elevates priority, and logs audit', async () => {
    const ops: Array<{ table: string; op: string; row?: Record<string, unknown> }> = [];
    const client: any = {
      from: (table: string) => {
        const chain: Record<string, any> = {
          select: () => chain,
          eq: () => chain,
          update: (row: Record<string, unknown>) => {
            ops.push({ table, op: 'update', row });
            return chain;
          },
          insert: (row: Record<string, unknown>) => {
            ops.push({ table, op: 'insert', row });
            return chain;
          },
          single: async () => ({
            data: { id: 'cmp-1', status: 'in_progress', priority_score: 60, priority_level: 'high', department_id: 'dept-rdi' },
            error: null,
          }),
          then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
        };
        return chain;
      },
    };
    const admin: Profile = {
      id: 'adm-1',
      email: 'admin@test.local',
      full_name: 'Admin User',
      role: 'admin',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const repo = createSupabaseDataAdapter(client);
    await repo.escalateComplaint(admin, 'cmp-1', 'Delayed past critical SLA window');

    expect(
      ops.some(
        (o) =>
          o.table === 'complaint_status_history' &&
          o.op === 'insert' &&
          String(o.row?.note || '').startsWith(ESCALATION_NOTE_PREFIX)
      )
    ).toBe(true);
    expect(
      ops.some((o) => o.table === 'complaints' && o.op === 'update' && o.row?.priority_score === 80)
    ).toBe(true);
    expect(
      ops.some((o) => o.table === 'audit_logs' && o.op === 'insert' && o.row?.action === 'ESCALATE_COMPLAINT')
    ).toBe(true);
  });
});

describe('Area Intelligence & Recurring Issue Intelligence', () => {
  it('groups real records by locality without inventing ward numbers', () => {
    const dept = makeDept();
    const rows = computeAreaIntelligence(
      [
        makeComplaint({ id: '1', locality: 'Gachibowli', category: 'pothole', severity: 'critical', created_at: new Date(NOW - 16 * 3_600_000).toISOString() }),
        makeComplaint({ id: '2', locality: 'Gachibowli', category: 'pothole', status: 'resolved', created_at: new Date(NOW - 12 * 3_600_000).toISOString(), resolved_at: new Date(NOW - 6 * 3_600_000).toISOString() }),
        makeComplaint({ id: '3', locality: 'Madhapur', category: 'garbage', severity: 'low' }),
      ],
      [],
      [dept],
      NOW
    );
    expect(rows[0].area).toBe('Gachibowli');
    expect(rows[0].overdue).toBe(1);
    expect(rows[0].resolved).toBe(1);
    expect(rows[0].resolutionRate).toBe(50);
    expect(rows[0].topCategory).toBe('pothole');
    expect(rows[1].area).toBe('Madhapur');
  });

  it('excludes flagged duplicates from recurring hotspot pattern counts', () => {
    const hotspots = computePredictiveHotspots([
      makeComplaint({ id: 'r1', locality: 'Banjara Hills', category: 'drainage', is_duplicate_flagged: false }),
      makeComplaint({ id: 'r2', locality: 'Banjara Hills', category: 'drainage', is_duplicate_flagged: false, status: 'resolved' }),
      makeComplaint({ id: 'd1', locality: 'Banjara Hills', category: 'drainage', is_duplicate_flagged: true }),
    ]);
    const cluster = hotspots.find((h) => h.locality === 'Banjara Hills' && h.category === 'drainage');
    expect(cluster).toBeDefined();
    expect(cluster!.complaintCount).toBe(2);
    expect(cluster!.resolvedCount).toBe(1);
    expect(cluster!.unresolvedCount).toBe(1);
    expect(cluster!.excludedDuplicateCount).toBe(1);
    expect(cluster!.basisNote).toContain('not a predictive ML forecast');
  });
});

import { TRANSLATIONS } from '@/i18n';

describe('Public Accountability Privacy & Route Guard Contracts', () => {
  it('PublicAccountability exposes zero PII fields and is mounted for both citizens and authorities', () => {
    const acct = fs.readFileSync(path.resolve('src/pages/authority/PublicAccountability.tsx'), 'utf-8');
    expect(acct).not.toMatch(/citizen_name|internal_notes|\.email|\.phone|c\.address/);

    const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
    expect(app).toContain('path="accountability" element={<PublicAccountability />}');
    expect(app).toContain('path="wards" element={<WardIntelligencePage />}');
  });

  it('escalateComplaint rejects citizens, workers, cross-dept managers, closed tickets, and short reasons without downgrading critical scores', async () => {
    const makeClient = (complaintRow: Record<string, unknown>, ops: Array<{ table: string; op: string; row?: Record<string, unknown> }>) => ({
      from: (table: string) => {
        const chain: Record<string, any> = {
          select: () => chain,
          eq: () => chain,
          update: (row: Record<string, unknown>) => {
            ops.push({ table, op: 'update', row });
            return chain;
          },
          insert: (row: Record<string, unknown>) => {
            ops.push({ table, op: 'insert', row });
            return chain;
          },
          single: async () => ({ data: complaintRow, error: null }),
          then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
        };
        return chain;
      },
    });
    const baseProfile: Profile = {
      id: 'usr-1',
      email: 'u@test.local',
      full_name: 'Test User',
      role: 'citizen',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const openRow = { id: 'cmp-1', status: 'in_progress', priority_score: 92, priority_level: 'critical', department_id: 'dept-rdi' };

    const ops: Array<{ table: string; op: string; row?: Record<string, unknown> }> = [];
    const repo = createSupabaseDataAdapter(makeClient(openRow, ops) as any);

    await expect(repo.escalateComplaint(baseProfile, 'cmp-1', 'Delayed badly')).rejects.toThrow(/Unauthorized/i);
    await expect(repo.escalateComplaint({ ...baseProfile, role: 'worker' }, 'cmp-1', 'Delayed badly')).rejects.toThrow(/Unauthorized/i);
    await expect(
      repo.escalateComplaint({ ...baseProfile, role: 'department_manager', department_id: 'dept-san' }, 'cmp-1', 'Delayed badly')
    ).rejects.toThrow(/your department/i);
    await expect(
      repo.escalateComplaint({ ...baseProfile, role: 'admin' }, 'cmp-1', 'no')
    ).rejects.toThrow(/5 characters/i);

    const closedRepo = createSupabaseDataAdapter(makeClient({ ...openRow, status: 'resolved' }, []) as any);
    await expect(closedRepo.escalateComplaint({ ...baseProfile, role: 'admin' }, 'cmp-1', 'Valid reason')).rejects.toThrow(/Closed complaints/i);

    // Same-dept manager succeeds and does NOT downgrade priority_score 92 -> 80
    await repo.escalateComplaint(
      { ...baseProfile, role: 'department_manager', department_id: 'dept-rdi' },
      'cmp-1',
      'Overdue critical safety hazard'
    );
    expect(ops.some((o) => o.table === 'complaint_status_history' && o.op === 'insert')).toBe(true);
    expect(ops.some((o) => o.table === 'complaints' && o.op === 'update')).toBe(false);
  });

  it('handles live public_complaints_view rows safely for SLA & Area Intelligence without PII fields', async () => {
    const publicRow = {
      id: 'pub-1',
      complaint_number: 'CP-2026-2001',
      title: 'Overflowing drain near bus stop',
      category: 'drainage',
      ai_summary: 'Standing water observed.',
      approx_latitude: 17.441,
      approx_longitude: 78.352,
      locality: 'Kondapur',
      severity: 'high',
      priority_score: 74,
      priority_level: 'high',
      status: 'resolved',
      department_id: 'dept-drn',
      confirmation_count: 3,
      is_demo: false,
      created_at: new Date(NOW - 30 * 3_600_000).toISOString(),
      resolved_at: new Date(NOW - 10 * 3_600_000).toISOString(),
      primary_image_path: 'u/img.jpg',
    };
    const mockClient: any = {
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://x.supabase.co/s' }, error: null }) }) },
      from: (table: string) => {
        const chain: Record<string, any> = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          then: (resolve: (v: unknown) => void) => {
            if (table === 'public_complaints_view') return resolve({ data: [publicRow], error: null });
            if (table === 'departments') return resolve({ data: [makeDept({ id: 'dept-drn', code: 'DRN', sla_hours: 24 })], error: null });
            return resolve({ data: [], error: null });
          },
        };
        return chain;
      },
    };
    const citizen: Profile = {
      id: 'cit-9',
      email: 'c@test.local',
      full_name: 'Citizen',
      role: 'citizen',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const snap = await createSupabaseDataAdapter(mockClient).fetchSnapshot(citizen);
    expect(snap.complaints).toHaveLength(1);
    expect(snap.complaints[0].citizen_name).toBe('Community Member');
    expect(snap.complaints[0].deadline).toBeNull();
    const sla = computeComplaintSla(snap.complaints[0], snap.statusHistory, snap.departments[0], NOW);
    expect(sla.status).toBe('met');
    const areas = computeAreaIntelligence(snap.complaints, snap.statusHistory, snap.departments, NOW);
    expect(areas[0].area).toBe('Kondapur');
    expect(areas[0].resolutionRate).toBe(100);
  });

  it('Smart City i18n keys contain real Devanagari (hi) and Telugu (te) script', () => {
    const devanagari = /[\u0900-\u097F]/;
    const telugu = /[\u0C00-\u0C7F]/;
    const keys = [
      'nav.wardIntelligence',
      'nav.transparency',
      'sla.onTrack',
      'sla.overdue',
      'sla.escalated',
      'sla.escalateBtn',
      'ward.title',
      'pub.kpiTotal',
      'pub.recentHeading',
      'rec.excludedDupPill',
    ] as const;
    for (const k of keys) {
      expect(devanagari.test(TRANSLATIONS.hi[k]), `hi:${k} missing Devanagari`).toBe(true);
      expect(telugu.test(TRANSLATIONS.te[k]), `te:${k} missing Telugu`).toBe(true);
    }
  });
});
