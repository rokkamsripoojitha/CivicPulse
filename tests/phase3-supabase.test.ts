import { describe, it, expect, vi } from 'vitest';
import { detectServiceRoleKey, resolveDataModeConfig } from '@/lib/supabase';
import { createSupabaseAuthAdapter } from '@/services/repositories/supabaseAuthAdapter';
import {
  createSupabaseDataAdapter,
  dataUrlToValidatedBlob,
} from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';
import fs from 'fs';
import path from 'path';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.signature`;
}

function createMockSupabaseClient() {
  const uploads: Array<{ bucket: string; path: string; contentType?: string }> = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const inserted: Array<{ table: string; row: Record<string, unknown> }> = [];
  const updated: Array<{ table: string; patch: Record<string, unknown> }> = [];
  let signUpPayload: Record<string, unknown> | null = null;
  let lastResetEmail: string | null = null;
  let removedChannels = 0;

  const sampleProfileRow = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'citizen@test.example',
    full_name: 'DB Citizen',
    role: 'citizen', // authoritative from server DB!
    department_id: null,
    preferred_language: 'en',
    notifications_enabled: true,
    nearby_alerts_enabled: true,
    is_demo: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };

  const sampleComplaintRow = {
    id: '11111111-1111-4111-8111-111111111111',
    complaint_number: 'CP-2026-1001',
    citizen_id: sampleProfileRow.id,
    citizen_name_snapshot: 'DB Citizen',
    title: 'Supabase Pothole Test',
    category: 'pothole',
    description: 'Deep pothole stored in PostgreSQL.',
    original_language: 'en',
    latitude: 17.44,
    longitude: 78.35,
    address: 'Main Road, Gachibowli',
    locality: 'Gachibowli',
    severity: 'high',
    priority_score: 72,
    priority_level: 'high',
    priority_reason: 'Test score',
    priority_factors: [],
    status: 'ai_analyzed',
    confirmation_count: 1,
    primary_image_path: `${sampleProfileRow.id}/photo.jpg`,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  };

  const makeQueryChain = (table: string, singleRow: unknown = null, listRows: unknown[] = []) => {
    const chain: Record<string, any> = {
      select: () => chain,
      eq: () => chain,
      contains: () => chain,
      order: () => chain,
      limit: () => chain,
      insert: (row: Record<string, unknown>) => {
        inserted.push({ table, row });
        return chain;
      },
      update: (patch: Record<string, unknown>) => {
        updated.push({ table, patch });
        return chain;
      },
      delete: () => chain,
      single: async () => ({
        data: table === 'profiles' ? sampleProfileRow : table === 'complaints' ? sampleComplaintRow : singleRow,
        error: null,
      }),
      maybeSingle: async () => ({ data: singleRow, error: null }),
      then: (resolve: (val: unknown) => void) =>
        resolve({
          data: table === 'complaints' ? [sampleComplaintRow] : listRows,
          error: null,
        }),
    };
    return chain;
  };

  const client: any = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: sampleProfileRow.id } } },
        error: null,
      }),
      signInWithPassword: async () => ({
        data: { user: { id: sampleProfileRow.id } },
        error: null,
      }),
      signUp: async (payload: Record<string, unknown>) => {
        signUpPayload = payload;
        return {
          data: { user: { id: sampleProfileRow.id }, session: { access_token: 'tok' } },
          error: null,
        };
      },
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async (email: string) => {
        lastResetEmail = email;
        return { error: null };
      },
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
    from: (table: string) => makeQueryChain(table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return { data: {}, error: null };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (filePath: string, _blob: Blob, opts?: { contentType?: string }) => {
          uploads.push({ bucket, path: filePath, contentType: opts?.contentType });
          return { error: null };
        },
        createSignedUrl: async (filePath: string, ttl: number) => ({
          data: { signedUrl: `https://signed.example/${bucket}/${filePath}?exp=${ttl}` },
          error: null,
        }),
      }),
    },
    channel: () => {
      const ch: any = {
        on: () => ch,
        subscribe: () => ch,
      };
      return ch;
    },
    removeChannel: async () => {
      removedChannels++;
    },
  };

  return {
    client,
    uploads,
    rpcCalls,
    inserted,
    updated,
    getSignUpPayload: () => signUpPayload,
    getLastResetEmail: () => lastResetEmail,
    getRemovedChannels: () => removedChannels,
    sampleProfile: sampleProfileRow as unknown as Profile,
  };
}

describe('Phase 3 — Supabase Production Mode, Security & Adapter Contracts (Mocked Client)', () => {
  it('detects and BLOCKS accidental service_role keys in frontend env vars', () => {
    const anonJwt = makeFakeJwt({ role: 'anon', ref: 'demo' });
    const serviceRoleJwt = makeFakeJwt({ role: 'service_role', ref: 'demo' });

    expect(detectServiceRoleKey(anonJwt)).toBe(false);
    expect(detectServiceRoleKey(serviceRoleJwt)).toBe(true);

    const blocked = resolveDataModeConfig({
      mode: 'supabase',
      url: 'https://example.supabase.co',
      anonKey: serviceRoleJwt,
    });
    expect(blocked.isSupabaseDataConnected).toBe(false);
    expect(blocked.isDemoModeActive).toBe(false);
    expect(blocked.configError).toMatch(/service_role/i);
  });

  it('never silently falls back to demo mode when VITE_DATA_MODE=supabase is missing creds', () => {
    const cfg = resolveDataModeConfig({ mode: 'supabase', url: '', anonKey: '' });
    expect(cfg.isSupabaseDataConnected).toBe(false);
    expect(cfg.isDemoModeActive).toBe(false);
    expect(cfg.configError).toMatch(/NOT silently fall back/i);

    const demoCfg = resolveDataModeConfig({ mode: 'demo', url: 'https://x.supabase.co', anonKey: 'a'.repeat(30) });
    expect(demoCfg.isDemoModeActive).toBe(true);
    expect(demoCfg.isSupabaseDataConnected).toBe(false);
    expect(demoCfg.configError).toBeNull();
  });

  it('validates image MIME types & 5MB size limit before Storage upload', () => {
    const validPng = 'data:image/png;base64,iVBORw0KGgo=';
    const ok = dataUrlToValidatedBlob(validPng);
    expect(ok.mime).toBe('image/png');
    expect(ok.ext).toBe('png');

    expect(() => dataUrlToValidatedBlob('data:image/svg+xml;base64,PHN2Zz4=')).toThrow(/JPG, PNG, and WebP/i);
    const hugeBase64 = Buffer.alloc(5 * 1024 * 1024 + 100).toString('base64');
    expect(() => dataUrlToValidatedBlob(`data:image/jpeg;base64,${hugeBase64}`)).toThrow(/5 MB/i);
  });

  it('Supabase Auth adapter never sends role on signUp, reads role from DB, and whitelists profile updates', async () => {
    const mock = createMockSupabaseClient();
    const auth = createSupabaseAuthAdapter(mock.client);

    const signedUp = await auth.registerCitizen({
      fullName: 'New Citizen',
      email: 'citizen@test.example',
      password: 'Password123',
      preferredLanguage: 'te',
    });
    expect(signedUp.role).toBe('citizen');
    const payload = mock.getSignUpPayload() as any;
    expect(payload.options.data.role).toBeUndefined();

    await auth.requestPasswordReset('citizen@test.example');
    expect(mock.getLastResetEmail()).toBe('citizen@test.example');

    // Attempted role escalation in updateProfile patch must be stripped!
    await auth.updateProfile(mock.sampleProfile, {
      full_name: 'Updated Name',
      role: 'admin',
      department_id: 'dept-rdi',
    } as any);
    const lastUpdate = mock.updated.find((u) => u.table === 'profiles');
    expect(lastUpdate?.patch.role).toBeUndefined();
    expect(lastUpdate?.patch.department_id).toBeUndefined();
    expect(lastUpdate?.patch.full_name).toBe('Updated Name');
  });

  it('Supabase Data adapter uploads images to user-scoped private buckets, uses signed URLs & server RPCs', async () => {
    const mock = createMockSupabaseClient();
    const repo = createSupabaseDataAdapter(mock.client);

    const created = await repo.createComplaint(mock.sampleProfile, {
      title: 'Supabase Pothole Test',
      category: 'pothole',
      description: 'Deep pothole stored in PostgreSQL.',
      original_language: 'en',
      latitude: 17.44,
      longitude: 78.35,
      address: 'Main Road, Gachibowli',
      locality: 'Gachibowli',
      severity: 'high',
      ai_provider: 'local_fallback',
      image_url: 'data:image/jpeg;base64,/9j/4AAQ',
    });

    expect(mock.uploads[0].bucket).toBe('complaint-images');
    expect(mock.uploads[0].path.startsWith(`${mock.sampleProfile.id}/`)).toBe(true);
    expect(created.image_url).toContain('https://signed.example/complaint-images/');

    // Server RPCs used for atomic privileged actions
    await repo.assignComplaint(mock.sampleProfile, created.id, {
      departmentId: 'dept-rdi',
      workerId: 'wrk-1',
    });
    expect(mock.rpcCalls[0].fn).toBe('assign_complaint_secure');

    await repo.bulkAssignComplaints(mock.sampleProfile, [created.id], {
      departmentId: 'dept-rdi',
    });
    expect(mock.rpcCalls[1].args.p_preserve_worker).toBe(true);

    await repo.reviewEvidence(mock.sampleProfile, 'ev-1', 'approved', 'Looks good');
    expect(mock.rpcCalls[2].fn).toBe('review_resolution_secure');

    await repo.submitFeedback(mock.sampleProfile, created.id, {
      rating: 5,
      comment: 'Great fix!',
      issuePersists: false,
    });
    expect(mock.rpcCalls[3].fn).toBe('submit_feedback_secure');

    // Realtime subscription setup and cleanup
    const unsub = repo.subscribeRealtime?.(mock.sampleProfile, vi.fn());
    unsub?.();
    expect(mock.getRemovedChannels()).toBe(1);
  });

  it('safe additive SQL migration exists and contains RLS, private buckets, RPCs & Realtime', () => {
    const sqlPath = path.resolve('supabase/migrations/20261220_phase3_alignment.sql');
    const sql = fs.readFileSync(sqlPath, 'utf-8');
    const sqlNoComments = sql.replace(/--.*$/gm, '');
    expect(sqlNoComments).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/SET public = FALSE/);
    expect(sql).toMatch(/assign_complaint_secure/);
    expect(sql).toMatch(/review_resolution_secure/);
    expect(sql).toMatch(/submit_feedback_secure/);
    expect(sql).toMatch(/supabase_realtime ADD TABLE public\.complaints/);
    expect(sql).toMatch(/supabase_realtime ADD TABLE public\.notifications/);
  });
});
