import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  createSupabaseDataAdapter,
  dataUrlToValidatedBlob,
  validateComplaintImageMetadata,
} from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  vi.doUnmock('@/lib/supabase');
});

describe('Phase 3 Quality Fixes — Atomic Initial Status History', () => {
  it('Phase 3d migration adds duplicate-proof atomic AFTER INSERT trigger without backfilling or weakening RLS', () => {
    const sqlPath = path.resolve('supabase/migrations/20261220_phase3d_initial_status_history.sql');
    const sql = fs.readFileSync(sqlPath, 'utf-8');
    const noComments = sql.replace(/--.*$/gm, '');

    expect(noComments).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(noComments).toMatch(/AFTER INSERT ON public\.complaints/i);
    expect(noComments).toMatch(/INSERT INTO public\.complaint_status_history/i);
    expect(noComments).toMatch(/'submitted'::public\.complaint_status/i);
    // Duplicate-proof NOT EXISTS guards (appears for both submitted and initial non-submitted status)
    const notExistsCount = (noComments.match(/WHERE NOT EXISTS/gi) || []).length;
    expect(notExistsCount).toBeGreaterThanOrEqual(2);
    // Strictly non-destructive, no backfill of existing rows
    expect(noComments).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM|UPDATE public\.complaints|DISABLE ROW LEVEL SECURITY)\b/i);
    expect(noComments).not.toContain('CP-2026-1001');
  });

  it('supabaseDataAdapter.createComplaint avoids double-inserting complaint_status_history client-side', async () => {
    const insertedTables: string[] = [];
    const profile: Profile = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'citizen@test.example',
      full_name: 'Test Citizen',
      role: 'citizen',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    const mockRow = {
      id: 'cmp-uuid-1',
      complaint_number: 'CP-2026-1002',
      citizen_id: profile.id,
      title: 'Test Pothole',
      category: 'pothole',
      description: 'Deep pothole near gate.',
      original_language: 'en',
      latitude: 17.44,
      longitude: 78.35,
      address: 'Main Road',
      locality: 'Secunderabad',
      severity: 'high',
      priority_score: 70,
      priority_level: 'high',
      priority_reason: 'Test',
      priority_factors: [],
      status: 'ai_analyzed',
      confirmation_count: 0,
      primary_image_path: `${profile.id}/test.jpg`,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    const makeChain = (table: string) => {
      const chain: Record<string, any> = {
        select: () => chain,
        contains: () => chain,
        limit: () => chain,
        insert: () => {
          insertedTables.push(table);
          return chain;
        },
        single: async () => ({ data: mockRow, error: null }),
        maybeSingle: async () => ({ data: { id: 'dept-rdi' }, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return chain;
    };
    const client: any = {
      from: (t: string) => makeChain(t),
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          createSignedUrl: async () => ({ data: { signedUrl: 'https://x.supabase.co/storage/v1/object/sign/complaint-images/a/b.jpg?token=123456789012' }, error: null }),
        }),
      },
    };
    const repo = createSupabaseDataAdapter(client);
    await repo.createComplaint(profile, {
      title: 'Test Pothole',
      category: 'pothole',
      description: 'Deep pothole near gate.',
      original_language: 'en',
      latitude: 17.44,
      longitude: 78.35,
      address: 'Main Road',
      locality: 'Secunderabad',
      severity: 'high',
      ai_provider: 'gemini_edge',
      image_url: 'data:image/jpeg;base64,/9j/4AAQ',
    });

    expect(insertedTables).toContain('complaints');
    expect(insertedTables).toContain('complaint_images');
    expect(insertedTables).not.toContain('complaint_status_history');
  });
});

describe('Phase 3 Quality Fixes — Validated Image Metadata (JPEG, PNG, WebP)', () => {
  it.each([
    { mime: 'image/jpeg', ext: 'jpg', b64: '/9j/4AAQ', expectedBytes: 6 },
    { mime: 'image/png', ext: 'png', b64: 'iVBORw0KGgo=', expectedBytes: 8 },
    { mime: 'image/webp', ext: 'webp', b64: 'UklGRgAA', expectedBytes: 6 },
  ])('validates and computes exact byte size for $mime', ({ mime, ext, b64, expectedBytes }) => {
    const out = dataUrlToValidatedBlob(`data:${mime};base64,${b64}`);
    expect(out.mime).toBe(mime);
    expect(out.ext).toBe(ext);
    expect(out.sizeBytes).toBe(expectedBytes);
    expect(validateComplaintImageMetadata(out.mime, out.sizeBytes)).toEqual({
      mime_type: mime,
      file_size_bytes: expectedBytes,
    });
  });

  it('rejects unsupported MIME types, invalid encoding, zero/negative, non-integer, and >5MB sizes', () => {
    expect(() => validateComplaintImageMetadata('image/svg+xml', 100)).toThrow(/image\/jpeg/i);
    expect(() => validateComplaintImageMetadata('image/gif', 100)).toThrow(/image\/jpeg/i);
    expect(() => validateComplaintImageMetadata('image/jpeg', 0)).toThrow(/1 byte and 5 MB/i);
    expect(() => validateComplaintImageMetadata('image/png', -5)).toThrow(/1 byte and 5 MB/i);
    expect(() => validateComplaintImageMetadata('image/webp', 12.5)).toThrow(/1 byte and 5 MB/i);
    expect(() => validateComplaintImageMetadata('image/jpeg', 5 * 1024 * 1024 + 1)).toThrow(/5 MB/i);
    expect(() => dataUrlToValidatedBlob('data:image/jpeg;base64,!!!')).toThrow(/Invalid image encoding/i);
  });

  it.each([
    { mime: 'image/jpeg', b64: '/9j/4AAQ', expectedBytes: 6 },
    { mime: 'image/png', b64: 'iVBORw0KGgo=', expectedBytes: 8 },
    { mime: 'image/webp', b64: 'UklGRgAA', expectedBytes: 6 },
  ])('createComplaint stores actual mime_type and file_size_bytes for $mime in complaint_images', async ({ mime, b64, expectedBytes }) => {
    let imageRow: Record<string, unknown> | null = null;
    const profile: Profile = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'citizen@test.example',
      full_name: 'Test Citizen',
      role: 'citizen',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    const mockRow = {
      id: 'cmp-uuid-meta',
      complaint_number: 'CP-2026-1003',
      citizen_id: profile.id,
      title: 'Meta Test',
      category: 'garbage',
      description: 'Garbage pile test description.',
      original_language: 'en',
      latitude: 17.44,
      longitude: 78.35,
      address: 'Road 1',
      locality: 'Kukatpally',
      severity: 'medium',
      priority_score: 50,
      priority_level: 'medium',
      priority_reason: 'Test',
      priority_factors: [],
      status: 'ai_analyzed',
      confirmation_count: 0,
      primary_image_path: `${profile.id}/photo`,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    const makeChain = (table: string) => {
      const chain: Record<string, any> = {
        select: () => chain,
        contains: () => chain,
        limit: () => chain,
        insert: (row: Record<string, unknown>) => {
          if (table === 'complaint_images') imageRow = row;
          return chain;
        },
        single: async () => ({ data: mockRow, error: null }),
        maybeSingle: async () => ({ data: { id: 'dept-san' }, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return chain;
    };
    const client: any = {
      from: (t: string) => makeChain(t),
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          createSignedUrl: async () => ({ data: { signedUrl: 'https://x.supabase.co/storage/v1/object/sign/complaint-images/a/b?token=123456789012' }, error: null }),
        }),
      },
    };
    const repo = createSupabaseDataAdapter(client);
    await repo.createComplaint(profile, {
      title: 'Meta Test',
      category: 'garbage',
      description: 'Garbage pile test description.',
      original_language: 'en',
      latitude: 17.44,
      longitude: 78.35,
      address: 'Road 1',
      locality: 'Kukatpally',
      severity: 'medium',
      ai_provider: 'gemini_edge',
      image_url: `data:${mime};base64,${b64}`,
    });

    expect(imageRow).not.toBeNull();
    expect(imageRow!.mime_type).toBe(mime);
    expect(imageRow!.file_size_bytes).toBe(expectedBytes);
  });
});

describe('Phase 3 Quality Fixes — AI Fallback Visibility & Sanitized Diagnostics', () => {
  it('reports edge_ai_disabled clearly when Edge AI is off', async () => {
    vi.doMock('@/lib/supabase', () => ({
      isEdgeAiEnabled: false,
      supabase: null,
      supabaseProjectOrigin: null,
    }));
    const { analyzeImageAndReport } = await import('@/services/aiEngine');
    const res = await analyzeImageAndReport({
      description: 'Large pothole on main road',
      language: 'en',
    });
    expect(res.provider).toBe('local_fallback');
    expect(res.fallbackReason).toBe('edge_ai_disabled');
    expect(res.fallbackSummary).toMatch(/disabled/i);
  });

  it('returns validated gemini_edge result on valid Edge Function response', async () => {
    vi.doMock('@/lib/supabase', () => ({
      isEdgeAiEnabled: true,
      supabaseProjectOrigin: 'https://example.supabase.co',
      supabase: {
        functions: {
          invoke: vi.fn(async () => ({
            data: {
              detectedIssue: 'Deep pothole',
              suggestedCategory: 'pothole',
              estimatedSeverity: 'high',
              confidence: 1.4, // clamped to 1
              explanation: 'Visible asphalt damage.',
              recommendedAction: 'Dispatch RDI.',
              suggestedDepartmentCode: 'RDI',
              aiSummary: 'Pothole summary.',
              provider: 'gemini_edge',
            },
            error: null,
          })),
        },
      },
    }));
    const { analyzeImageAndReport } = await import('@/services/aiEngine');
    const res = await analyzeImageAndReport({
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      mimeType: 'image/jpeg',
      description: 'Large pothole on main road',
      language: 'en',
    });
    expect(res.provider).toBe('gemini_edge');
    expect(res.suggestedCategory).toBe('pothole');
    expect(res.estimatedSeverity).toBe('high');
    expect(res.confidence).toBe(1);
    expect(res.fallbackReason).toBeUndefined();
  });

  it.each([
    {
      label: 'fallbackRequired=true',
      mockInvoke: async () => ({ data: { fallbackRequired: true, status: 503 }, error: null }),
      expectedReason: 'upstream_unavailable',
    },
    {
      label: 'HTTP 503 error',
      mockInvoke: async () => ({ data: null, error: { message: 'secret-token-leak', context: { status: 503 } } }),
      expectedReason: 'upstream_unavailable',
    },
    {
      label: 'HTTP 401 auth error',
      mockInvoke: async () => ({ data: null, error: { message: 'bad-jwt-xyz', context: { status: 401 } } }),
      expectedReason: 'auth_error',
    },
    {
      label: 'invalid response schema',
      mockInvoke: async () => ({ data: { suggestedCategory: 'not_a_real_category' }, error: null }),
      expectedReason: 'invalid_response',
    },
    {
      label: 'AbortError timeout',
      mockInvoke: async () => {
        throw Object.assign(new Error('timeout'), { name: 'AbortError' });
      },
      expectedReason: 'timeout',
    },
    {
      label: 'network error',
      mockInvoke: async () => {
        throw new Error('https://evil.example?token=secret123');
      },
      expectedReason: 'network_error',
    },
  ])('records sanitized fallbackReason=$expectedReason on $label without leaking secrets', async ({ mockInvoke, expectedReason }) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.doMock('@/lib/supabase', () => ({
      isEdgeAiEnabled: true,
      supabaseProjectOrigin: 'https://example.supabase.co',
      supabase: {
        functions: { invoke: vi.fn(mockInvoke) },
      },
    }));
    const { analyzeImageAndReport } = await import('@/services/aiEngine');
    const res = await analyzeImageAndReport({
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      mimeType: 'image/jpeg',
      description: 'Large pothole near gate',
      language: 'en',
    });
    expect(res.provider).toBe('local_fallback');
    expect(res.fallbackReason).toBe(expectedReason);
    expect(res.fallbackSummary).toBeTruthy();

    const logged = warnSpy.mock.calls.flat().join(' ');
    expect(logged).toContain(`reason=${expectedReason}`);
    expect(logged).not.toContain('secret-token-leak');
    expect(logged).not.toContain('bad-jwt-xyz');
    expect(logged).not.toContain('secret123');
  });

  it('ReportIssuePage renders clear amber UI indication when local fallback is active', () => {
    const ui = fs.readFileSync(path.resolve('src/pages/citizen/ReportIssuePage.tsx'), 'utf-8');
    const i18nSrc = fs.readFileSync(path.resolve('src/i18n/translations.ts'), 'utf-8');
    expect(ui).toContain("t('report.fallbackUsed')");
    expect(i18nSrc).toContain("'report.fallbackUsed': 'Local Fallback Used:'");
    expect(ui).toContain('aiResult.fallbackSummary');
    expect(ui).toContain('bg-amber-50');
  });
});
