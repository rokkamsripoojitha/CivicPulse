import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { createSupabaseDataAdapter } from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';

describe('Phase 4 Consolidated Hardening — SQL, Adapter & UI Contracts', () => {
  it('Phase 3d migration uses 1 microsecond offset and revokes trigger EXECUTE from client roles', () => {
    const sql = fs.readFileSync(
      path.resolve('supabase/migrations/20261220_phase3d_initial_status_history.sql'),
      'utf-8'
    );
    expect(sql).toMatch(/INTERVAL '1 microsecond'/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.record_initial_complaint_status\(\) FROM PUBLIC, anon, authenticated;/i);
    expect(sql).toMatch(/SET\s+search_path\s*=\s*''/i);
  });

  it('Phase 4 security hardening migration tightens RLS, Storage, search_path, and adds restore_complaint_secure safely', () => {
    const sql = fs.readFileSync(
      path.resolve('supabase/migrations/20261220_phase4_security_hardening.sql'),
      'utf-8'
    );
    const noComments = sql.replace(/--.*$/gm, '');

    // Zero destructive statements or RLS disables
    expect(noComments).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM|DROP VIEW|DISABLE ROW LEVEL SECURITY)\b/i);
    expect(noComments).not.toContain('CP-2026-1001');

    // Hardened policies & safe idempotency
    for (const pol of ['history_insert_auth', 'ai_analysis_insert_auth', 'storage_scoped_read']) {
      expect(noComments).toMatch(new RegExp(`DROP POLICY IF EXISTS\\s+"${pol}"`, 'i'));
      expect(noComments).toMatch(new RegExp(`CREATE POLICY\\s+"${pol}"`, 'i'));
    }
    // Scoped storage read enforces department_id & worker profile_id checks
    expect(noComments).toMatch(/re\.before_image_path = storage\.objects\.name/i);
    expect(noComments).toMatch(/w\.profile_id = auth\.uid\(\)/i);
    expect(noComments).toMatch(/public\.restore_complaint_secure\(p_complaint_id UUID\)/i);
    expect(noComments).toMatch(/REVOKE ALL ON FUNCTION public\.restore_complaint_secure\(UUID\) FROM PUBLIC, anon;/i);
    expect(noComments).toMatch(/previous_status_before_withdraw := OLD\.status/i);
  });

  it('supabaseDataAdapter.addWorker fails with clear guidance when profile_id is absent in live mode', async () => {
    const client: any = { from: () => ({ insert: async () => ({ error: null }) }) };
    const repo = createSupabaseDataAdapter(client);
    const admin: Profile = {
      id: 'adm-1',
      email: 'admin@test.example',
      full_name: 'Admin',
      role: 'admin',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    await expect(
      repo.addWorker(admin, {
        profile_id: '',
        department_id: 'dept-rdi',
        designation: 'Road Tech',
        zone: 'West',
        phone: '+91 90000 00000',
        status: 'available',
      })
    ).rejects.toThrow(/Authentication → Users/i);
  });

  it('supabaseDataAdapter.overridePriority writes an audit_logs entry and submitEvidence requires a worker record', async () => {
    const inserted: Array<{ table: string; row: Record<string, unknown> }> = [];
    const makeChain = (table: string) => {
      const chain: Record<string, any> = {
        select: () => chain,
        eq: () => chain,
        update: () => chain,
        insert: (row: Record<string, unknown>) => {
          inserted.push({ table, row });
          return chain;
        },
        single: async () => ({
          data: { category: 'pothole', description: 'desc', primary_image_path: 'u/p.jpg', assigned_worker_id: null },
          error: null,
        }),
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
      };
      return chain;
    };
    const client: any = { from: (t: string) => makeChain(t) };
    const repo = createSupabaseDataAdapter(client);
    const admin: Profile = {
      id: 'adm-1',
      email: 'admin@test.example',
      full_name: 'Admin User',
      role: 'admin',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };

    await repo.overridePriority(admin, 'cmp-1', 88, 'Near school gate');
    expect(inserted.some((i) => i.table === 'audit_logs' && i.row.action === 'OVERRIDE_PRIORITY')).toBe(true);

    await expect(repo.submitEvidence(admin, 'cmp-1', 'data:image/jpeg;base64,/9j/4AAQ', 'Fixed')).rejects.toThrow(
      /provisioned field worker record/i
    );
  });

  it('AuthorityLayout and PublicAccountability use mode-truthful indicators and ResolutionVerification distinguishes AI provider', () => {
    const i18nSrc = fs.readFileSync(path.resolve('src/i18n/translations.ts'), 'utf-8');
    const authLayout = fs.readFileSync(path.resolve('src/layouts/AuthorityLayout.tsx'), 'utf-8');
    expect(authLayout).toContain("t('common.demoMode')");
    expect(authLayout).toContain("t('common.liveSupabase')");
    expect(authLayout).not.toContain('Live Hyderabad Ops');
    expect(i18nSrc).toContain("'common.demoMode': 'Demo · Hyderabad'");
    expect(i18nSrc).toContain("'common.liveSupabase': 'Live Supabase'");

    const acct = fs.readFileSync(path.resolve('src/pages/authority/PublicAccountability.tsx'), 'utf-8');
    expect(acct).toContain('isDemoModeActive');
    expect(acct).toContain("t('authority.serviceIndex')");
    expect(i18nSrc).toContain("'authority.serviceIndex': 'Service Index'");

    const verif = fs.readFileSync(path.resolve('src/pages/authority/ResolutionVerification.tsx'), 'utf-8');
    expect(verif).toContain("t('common.geminiEdge')");
    expect(verif).toContain("t('common.localFallback')");
    expect(verif).toContain('pb-20');
    expect(i18nSrc).toContain("'common.geminiEdge': 'Gemini Edge'");
    expect(i18nSrc).toContain("'common.localFallback': 'Local Fallback'");

    const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
    expect(app).toContain('position="bottom-left"');
  });

  it('migration README documents exact ordered execution plan', () => {
    const readme = fs.readFileSync(path.resolve('supabase/migrations/README.md'), 'utf-8');
    expect(readme).toContain('20261220_phase3d_initial_status_history.sql');
    expect(readme).toContain('20261220_phase4_security_hardening.sql');
  });
});
