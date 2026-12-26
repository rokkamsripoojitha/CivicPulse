import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { createSupabaseDataAdapter } from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';

const workerProfile: Profile = {
  id: 'wrk-prof-1',
  email: 'worker.san@civicpulse.demo',
  full_name: 'Sanitation Field Worker',
  role: 'worker',
  department_id: 'dept-san',
  preferred_language: 'en',
  notifications_enabled: true,
  nearby_alerts_enabled: true,
  is_demo: true,
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
};

describe('End-to-end resolution workflow hardening', () => {
  it('loads real complaint_assignments for workers/authorities and skips them for citizens', async () => {
    const queriedTables: string[] = [];
    const makeClient = () => ({
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }) }) },
      from: (table: string) => {
        queriedTables.push(table);
        const rows: Record<string, any[]> = {
          departments: [],
          complaints: [],
          public_complaints_view: [],
          complaint_images: [],
          workers: [],
          profiles: [],
          complaint_assignments: [
            {
              id: 'asgn-1',
              complaint_id: 'cmp-san-1',
              department_id: 'dept-san',
              worker_id: 'wrk-san-1',
              assigned_by: 'admin-1',
              deadline: '2026-12-28T00:00:00Z',
              notes: 'Priority pickup',
              created_at: '2026-12-26T08:00:00Z',
            },
          ],
          complaint_status_history: [],
          community_confirmations: [],
          resolution_evidence: [],
          resolution_reviews: [],
          complaint_feedback: [],
          notifications: [],
          complaint_comments: [],
          civic_alerts: [],
          audit_logs: [],
        };
        const res = { data: rows[table] ?? [], error: null };
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          then: (resolve: any, reject: any) => Promise.resolve(res).then(resolve, reject),
        };
        return chain;
      },
    });

    const workerSnap = await createSupabaseDataAdapter(makeClient() as any).fetchSnapshot(workerProfile);
    expect(queriedTables).toContain('complaint_assignments');
    expect(workerSnap.assignments).toHaveLength(1);
    expect(workerSnap.assignments[0].id).toBe('asgn-1');
    expect(workerSnap.assignments[0].worker_id).toBe('wrk-san-1');

    queriedTables.length = 0;
    const citizenProfile: Profile = { ...workerProfile, id: 'cit-1', role: 'citizen', department_id: null };
    const citizenSnap = await createSupabaseDataAdapter(makeClient() as any).fetchSnapshot(citizenProfile);
    expect(queriedTables).not.toContain('complaint_assignments');
    expect(citizenSnap.assignments).toHaveLength(0);
  });

  it('prevents duplicate evidence submission on resolved, verified, or already-submitted complaints', async () => {
    for (const blockedStatus of ['resolution_submitted', 'verified', 'resolved', 'withdrawn', 'rejected']) {
      const client: any = {
        from: () => ({
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  category: 'garbage',
                  description: 'Overflowing bin',
                  primary_image_path: 'u1/img.jpg',
                  assigned_worker_id: 'wrk-san-1',
                  status: blockedStatus,
                },
                error: null,
              }),
            }),
          }),
        }),
      };

      await expect(
        createSupabaseDataAdapter(client).submitEvidence(
          workerProfile,
          'cmp-1',
          'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          'Completed repair notes'
        )
      ).rejects.toThrow(/cannot be submitted/i);
    }
  });

  it('checks error returned from complaint_status_history insert inside updateStatus', async () => {
    const client: any = {
      from: (table: string) => {
        if (table === 'complaints') {
          return {
            update: () => ({
              eq: async () => ({ error: null }),
            }),
          };
        }
        return {
          insert: async () => ({ error: { message: 'history insert failed' } }),
        };
      },
    };

    await expect(
      createSupabaseDataAdapter(client).updateStatus(workerProfile, 'cmp-1', 'in_progress', 'Started')
    ).rejects.toThrow(/history insert failed/i);
  });

  it('verifies UI wiring across Drawer, WorkerPortal, ReportIssuePage, and live bulkUpdateComplaintStatus', () => {
    const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

    const dataStore = read('src/services/dataStore.ts');
    const bulkIdx = dataStore.indexOf('export async function bulkUpdateComplaintStatus');
    const bulkSlice = dataStore.slice(bulkIdx, bulkIdx + 600);
    expect(bulkSlice).toContain('getLiveDataRepository()');
    expect(bulkSlice).toContain('liveRepo.updateStatus');

    const drawer = read('src/components/complaints/ComplaintDetailDrawer.tsx');
    expect(drawer).toContain('Assigned Field Worker');
    expect(drawer).toContain('Resolution Summary');
    expect(drawer).toContain('Reopened');
    expect(drawer).toContain('Assigned field team');

    const workerPortal = read('src/pages/worker/WorkerPortal.tsx');
    expect(workerPortal).toContain('Total Assigned');
    expect(workerPortal).toContain('New Assignments');
    expect(workerPortal).toContain('Needs Rework');
    expect(workerPortal).toContain('Replace');
    expect(workerPortal).toContain('Remove');
    expect(workerPortal).toContain('isDemoModeActive');

    const reportPage = read('src/pages/citizen/ReportIssuePage.tsx');
    expect(reportPage).toContain('isDemoModeActive');
  });
});
