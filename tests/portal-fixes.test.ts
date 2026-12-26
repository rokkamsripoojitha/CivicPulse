import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { createSupabaseDataAdapter } from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';

const citizenProfile: Profile = {
  id: '00000000-0000-4000-8000-000000000010',
  email: 'citizen@civicpulse.test',
  full_name: 'Citizen Test',
  role: 'citizen',
  department_id: null,
  preferred_language: 'en',
  notifications_enabled: true,
  nearby_alerts_enabled: true,
  is_demo: false,
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
};

function makeSnapshotMock(opts?: {
  complaints?: Record<string, unknown>[];
  publicComplaints?: Record<string, unknown>[];
  complaintImages?: Record<string, unknown>[];
  confirmations?: Record<string, unknown>[];
  signedUrls?: Record<string, string>;
}) {
  const signedCalls: string[] = [];

  const client: any = {
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (objectPath: string) => {
          signedCalls.push(`${bucket}:${objectPath}`);
          const mapped = opts?.signedUrls?.[`${bucket}:${objectPath}`];
          if (mapped === '') {
            return { data: null, error: { message: 'Object not found' } };
          }
          return {
            data: {
              signedUrl:
                mapped ??
                `https://example.supabase.co/storage/v1/object/sign/${bucket}/${objectPath}?token=ok`,
            },
            error: null,
          };
        },
      }),
    },
    from: (table: string) => {
      const rowsByTable: Record<string, Record<string, unknown>[]> = {
        departments: [],
        complaints: opts?.complaints ?? [],
        public_complaints_view: opts?.publicComplaints ?? [],
        complaint_images: opts?.complaintImages ?? [],
        workers: [],
        complaint_status_history: [],
        community_confirmations: opts?.confirmations ?? [],
        resolution_evidence: [],
        resolution_reviews: [],
        complaint_feedback: [],
        notifications: [],
        complaint_comments: [],
        civic_alerts: [],
        audit_logs: [],
      };
      const result = { data: rowsByTable[table] ?? [], error: null };
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
      };
      return chain;
    },
  };

  return { client, signedCalls };
}

describe('Portal functional fixes — images, community confirm, worker & admin workflows', () => {
  it('falls back to complaint_images (initial) when primary_image_path is null/empty', async () => {
    const { client, signedCalls } = makeSnapshotMock({
      complaints: [
        {
          id: 'cmp-1',
          complaint_number: 'CP-2026-1001',
          citizen_id: citizenProfile.id,
          title: 'Deep pothole near metro',
          category: 'pothole',
          description: 'Water-filled pothole on main road.',
          original_language: 'en',
          latitude: 17.44,
          longitude: 78.35,
          address: 'Gachibowli',
          locality: 'Gachibowli',
          severity: 'high',
          priority_score: 78,
          priority_level: 'high',
          status: 'assigned',
          primary_image_path: null,
          created_at: '2026-12-20T00:00:00Z',
        },
        {
          id: 'cmp-2',
          complaint_number: 'CP-2026-1002',
          citizen_id: citizenProfile.id,
          title: 'Garbage bin overflowing',
          category: 'garbage',
          description: 'Bin overflowing near market.',
          original_language: 'en',
          latitude: 17.49,
          longitude: 78.39,
          address: 'Kukatpally',
          locality: 'Kukatpally',
          severity: 'medium',
          priority_score: 55,
          priority_level: 'medium',
          status: 'submitted',
          primary_image_path: `${citizenProfile.id}/primary.jpg`,
          created_at: '2026-12-21T00:00:00Z',
        },
      ],
      complaintImages: [
        {
          complaint_id: 'cmp-1',
          image_url: `${citizenProfile.id}/fallback-initial.jpg`,
          image_type: 'initial',
          created_at: '2026-12-20T00:00:00Z',
        },
      ],
    });

    const adapter = createSupabaseDataAdapter(client);
    const snapshot = await adapter.fetchSnapshot(citizenProfile);

    expect(snapshot.complaints).toHaveLength(2);
    expect(snapshot.complaints[0].image_url).toContain('fallback-initial.jpg');
    expect(snapshot.complaints[1].image_url).toContain('primary.jpg');
    expect(signedCalls).toContain(`complaint-images:${citizenProfile.id}/fallback-initial.jpg`);
    expect(signedCalls).toContain(`complaint-images:${citizenProfile.id}/primary.jpg`);
  });

  it('surfaces clear duplicate error when community_confirmations INSERT returns 23505', async () => {
    const client: any = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
        insert: async () => ({ error: { code: '23505', message: 'duplicate key value' } }),
      }),
    };

    const adapter = createSupabaseDataAdapter(client);
    await expect(adapter.toggleConfirmation(citizenProfile, 'cmp-1')).rejects.toThrow(
      /already confirmed/i
    );
  });

  it('surfaces error if removing an existing community confirmation fails', async () => {
    const client: any = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'cf-1' }, error: null }),
            }),
          }),
        }),
        delete: () => ({
          eq: () => ({
            eq: async () => ({ error: { message: 'RLS policy denied delete' } }),
          }),
        }),
      }),
    };

    const adapter = createSupabaseDataAdapter(client);
    await expect(adapter.toggleConfirmation(citizenProfile, 'cmp-1')).rejects.toThrow(
      /RLS policy denied delete/i
    );
  });

  it('falls back to base complaints confirmation_count when public_complaints_view omits row', async () => {
    const insertSpy = vi.fn(async () => ({ error: null }));
    const client: any = {
      from: (table: string) => {
        if (table === 'community_confirmations') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
            insert: insertSpy,
          };
        }
        if (table === 'public_complaints_view') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          };
        }
        if (table === 'complaints') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { confirmation_count: 5 }, error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    const adapter = createSupabaseDataAdapter(client);
    const result = await adapter.toggleConfirmation(citizenProfile, 'cmp-1');
    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ confirmed: true, count: 5 });
  });

  it('enforces clickable worker cards, read-only completed detail modal, inline admin verify, and Ward Intelligence nav', () => {
    const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

    const workerPortal = read('src/pages/worker/WorkerPortal.tsx');
    expect(workerPortal).toContain('role="button"');
    expect(workerPortal).toContain('tabIndex={0}');
    expect(workerPortal).toContain('WorkerTaskDetailModal');
    expect(workerPortal).toContain("c.status === 'verified'");
    expect(workerPortal).toContain('View Details');

    const workerModal = read('src/components/worker/WorkerTaskDetailModal.tsx');
    expect(workerModal).toContain("complaint.status === 'resolved' || complaint.status === 'verified'");
    expect(workerModal).toContain('Read-only completed task');
    expect(workerModal).toContain('Before Repair');
    expect(workerModal).toContain('After Repair');
    expect(workerModal).toContain('Status Timeline');
    expect(workerModal).toContain('expandable');

    const drawer = read('src/components/complaints/ComplaintDetailDrawer.tsx');
    expect(drawer).toContain('reviewResolutionEvidence');
    expect(drawer).toContain('handleReviewDecision');
    expect(drawer).toContain('Open Verification Queue');
    expect(drawer).toContain('expandable');

    const overview = read('src/pages/authority/AuthorityOverview.tsx');
    // Ward Intelligence link appears both in main header actions and SLA watch bar
    const wardLinks = overview.match(/to="\/authority\/wards"/g) ?? [];
    expect(wardLinks.length).toBeGreaterThanOrEqual(2);
    expect(overview).toContain('border-l-[#E5484D]');

    const community = read('src/pages/citizen/CommunityPage.tsx');
    expect(community).toContain('try {');
    expect(community).toContain('busyIds');
    expect(community).toContain('aria-pressed={confirmedByMe}');

    const css = read('src/index.css');
    expect(css).toContain('#080d20');
    expect(css).toContain('#111a30');
    expect(css).toContain('#5145f5');
    expect(css).toContain('#e5484d');

    // Verify all 4 approved honesty / RLS-safe UI fixes
    expect(drawer).toContain('Assigned field team');
    expect(drawer).toContain('No repair evidence submitted');
    expect(drawer).toContain('recordedByStatus');
    expect(drawer).toContain('Not logged');
    expect(drawer).not.toContain('currentStepIdx >= idx');
    expect(workerModal).toContain('No repair evidence submitted');
  });

  it('resolves worker full_name and email via public.profiles for authorized staff only', async () => {
    const adminProfile: Profile = { ...citizenProfile, id: 'admin-1', role: 'admin', email: 'admin@civicpulse.test' };
    let queriedProfilesForAdmin = false;
    let queriedProfilesForCitizen = false;

    const makeClient = (onProfiles: () => void) => ({
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }) }) },
      from: (table: string) => {
        if (table === 'profiles') onProfiles();
        const rows: Record<string, any[]> = {
          departments: [],
          complaints: [],
          public_complaints_view: [],
          complaint_images: [],
          workers: [
            {
              id: 'wrk-san-1',
              profile_id: 'prof-san-1',
              department_id: 'dept-san',
              designation: 'Sanitation Field Worker',
              zone: 'Unassigned',
              phone: 'Not provided',
              status: 'available',
              completed_count: 0,
              avg_rating: 0,
            },
          ],
          profiles: [
            { id: 'prof-san-1', full_name: 'Sanitation Crew Lead', email: 'worker.san@civicpulse.demo' },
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

    const adminSnap = await createSupabaseDataAdapter(makeClient(() => { queriedProfilesForAdmin = true; }) as any).fetchSnapshot(adminProfile);
    expect(queriedProfilesForAdmin).toBe(true);
    expect(adminSnap.workers[0].full_name).toBe('Sanitation Crew Lead');
    expect(adminSnap.workers[0].email).toBe('worker.san@civicpulse.demo');

    const citizenSnap = await createSupabaseDataAdapter(makeClient(() => { queriedProfilesForCitizen = true; }) as any).fetchSnapshot(citizenProfile);
    expect(queriedProfilesForCitizen).toBe(false);
    expect(citizenSnap.workers[0].full_name).toBe('Sanitation Field Worker');
  });
});
