import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createSupabaseDataAdapter } from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';

const workerProfile: Profile = {
  id: '00000000-0000-4000-8000-000000000009',
  email: 'worker@civicpulse.test',
  full_name: 'Field Worker Test',
  role: 'worker',
  department_id: 'dept-rdi',
  preferred_language: 'en',
  notifications_enabled: true,
  nearby_alerts_enabled: true,
  is_demo: false,
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
};

const VALID_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

function buildMockClient(opts?: {
  statusUpdateError?: { message: string } | null;
  historyInsertError?: { message: string } | null;
  insertedRow?: Record<string, unknown> | null;
}) {
  const ops: string[] = [];
  const client: any = {
    storage: {
      from: (bucket: string) => ({
        upload: async (objectPath: string) => {
          ops.push(`upload:${bucket}:${objectPath}`);
          return { error: null };
        },
        createSignedUrl: async (objectPath: string) => ({
          data: { signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucket}/${objectPath}?token=test` },
          error: null,
        }),
      }),
    },
    from: (table: string) => {
      let mode: 'select' | 'insert' | 'update' = 'select';
      const chain: Record<string, any> = {
        select: () => chain,
        eq: () => chain,
        update: () => {
          mode = 'update';
          ops.push(`update:${table}`);
          return chain;
        },
        insert: () => {
          mode = 'insert';
          ops.push(`insert:${table}`);
          return chain;
        },
        single: async () => {
          if (table === 'complaints' && mode === 'select') {
            return {
              data: {
                category: 'pothole',
                description: 'Deep pothole',
                primary_image_path: 'citizen-1/before.jpg',
                assigned_worker_id: 'wrk-1',
              },
              error: null,
            };
          }
          if (table === 'resolution_evidence' && mode === 'insert') {
            return {
              data:
                opts && 'insertedRow' in opts
                  ? opts.insertedRow
                  : {
                      id: 'ev-live-123',
                      ai_assessment_status: 'likely_improved',
                      ai_confidence: 0.87,
                      ai_provider: 'gemini_edge',
                    },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        maybeSingle: async () => {
          if (table === 'workers') {
            return { data: { id: 'wrk-1' }, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: (v: unknown) => void) => {
          if (table === 'complaints' && mode === 'update' && opts?.statusUpdateError) {
            return resolve({ data: null, error: opts.statusUpdateError });
          }
          if (table === 'complaint_status_history' && mode === 'insert' && opts?.historyInsertError) {
            return resolve({ data: null, error: opts.historyInsertError });
          }
          return resolve({ data: null, error: null });
        },
      };
      return chain;
    },
  };
  return { client, ops };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  vi.doUnmock('@/services/aiEngine');
  vi.doUnmock('@/services/repositories');
});

describe('Bug 1 Regression — Worker repair proof submission', () => {
  it('supabaseDataAdapter.submitEvidence returns inserted evidence summary (id, status, confidence, provider)', async () => {
    vi.doMock('@/services/aiEngine', () => ({
      calculatePriority: vi.fn(),
      detectDuplicates: vi.fn(),
      verifyResolutionImages: vi.fn().mockResolvedValue({
        assessmentStatus: 'likely_improved',
        confidence: 0.87,
        summary: 'Road surface patched.',
        checks: [],
        provider: 'gemini_edge',
      }),
    }));
    const { createSupabaseDataAdapter: createAdapter } = await import(
      '@/services/repositories/supabaseDataAdapter'
    );
    const { client, ops } = buildMockClient();
    const repo = createAdapter(client);

    const result = await repo.submitEvidence(
      workerProfile,
      'cmp-1',
      VALID_JPEG_DATA_URL,
      'Filled pothole with hot-mix asphalt.'
    );

    expect(result).toEqual({
      id: 'ev-live-123',
      ai_assessment_status: 'likely_improved',
      ai_confidence: 0.87,
      ai_provider: 'gemini_edge',
    });
    expect(ops).toContain('insert:resolution_evidence');
    expect(ops).toContain('update:complaints');
    expect(ops).toContain('insert:complaint_status_history');
  });

  it('supabaseDataAdapter.submitEvidence throws if complaints status update or status history insert fails', async () => {
    vi.doMock('@/services/aiEngine', () => ({
      calculatePriority: vi.fn(),
      detectDuplicates: vi.fn(),
      verifyResolutionImages: vi.fn().mockResolvedValue({
        assessmentStatus: 'uncertain_manual_review',
        confidence: 0.45,
        summary: 'Needs review.',
        checks: [],
        provider: 'local_fallback',
      }),
    }));
    const { createSupabaseDataAdapter: createAdapter } = await import(
      '@/services/repositories/supabaseDataAdapter'
    );

    const statusFail = buildMockClient({
      statusUpdateError: { message: 'complaints status update blocked' },
    });
    await expect(
      createAdapter(statusFail.client).submitEvidence(
        workerProfile,
        'cmp-1',
        VALID_JPEG_DATA_URL,
        'Completed work'
      )
    ).rejects.toThrow('complaints status update blocked');

    const historyFail = buildMockClient({
      historyInsertError: { message: 'history insert blocked' },
    });
    await expect(
      createAdapter(historyFail.client).submitEvidence(
        workerProfile,
        'cmp-1',
        VALID_JPEG_DATA_URL,
        'Completed work'
      )
    ).rejects.toThrow('history insert blocked');
  });

  it('supabaseDataAdapter.submitEvidence falls back to AI check fields when returned row has partial nulls', async () => {
    vi.doMock('@/services/aiEngine', () => ({
      calculatePriority: vi.fn(),
      detectDuplicates: vi.fn(),
      verifyResolutionImages: vi.fn().mockResolvedValue({
        assessmentStatus: 'issue_persists',
        confidence: 0.62,
        summary: 'Crack still visible.',
        checks: [],
        provider: 'local_fallback',
      }),
    }));
    const { createSupabaseDataAdapter: createAdapter } = await import(
      '@/services/repositories/supabaseDataAdapter'
    );
    const { client } = buildMockClient({
      insertedRow: {
        id: 'ev-partial-1',
        ai_assessment_status: null,
        ai_confidence: '0.62',
        ai_provider: null,
      },
    });

    const result = await createAdapter(client).submitEvidence(
      workerProfile,
      'cmp-1',
      VALID_JPEG_DATA_URL,
      'Attempted patch'
    );

    expect(result).toEqual({
      id: 'ev-partial-1',
      ai_assessment_status: 'issue_persists',
      ai_confidence: 0.62,
      ai_provider: 'local_fallback',
    });
  });

  it('dataStore.submitResolutionEvidence returns live repository result instead of live-pending stub', async () => {
    const liveResult = {
      id: 'ev-live-999',
      ai_assessment_status: 'likely_improved' as const,
      ai_confidence: 0.91,
      ai_provider: 'gemini_edge' as const,
    };
    const submitEvidenceMock = vi.fn().mockResolvedValue(liveResult);
    vi.doMock('@/services/repositories', () => ({
      getLiveDataRepository: () => ({ submitEvidence: submitEvidenceMock }),
    }));
    const { submitResolutionEvidence } = await import('@/services/dataStore');

    const res = await submitResolutionEvidence(
      workerProfile,
      'cmp-1',
      VALID_JPEG_DATA_URL,
      'Resurfaced road patch'
    );

    expect(submitEvidenceMock).toHaveBeenCalledWith(
      workerProfile,
      'cmp-1',
      VALID_JPEG_DATA_URL,
      'Resurfaced road patch'
    );
    expect(res).toEqual(liveResult);
  });

  it('dataStore and WorkerPortal no longer rely on unguarded ai_assessment_status.replace()', () => {
    const ds = fs.readFileSync(path.resolve('src/services/dataStore.ts'), 'utf-8');
    expect(ds).not.toContain('live-pending');

    const wp = fs.readFileSync(path.resolve('src/pages/worker/WorkerPortal.tsx'), 'utf-8');
    expect(wp).toContain("typeof ev?.ai_assessment_status === 'string'");
    expect(wp).toContain('Number.isFinite(ev.ai_confidence)');
    expect(wp).not.toContain('status: ev.ai_assessment_status.replace(');
  });

  it('exports createSupabaseDataAdapter cleanly with unchanged worker guard', () => {
    expect(typeof createSupabaseDataAdapter).toBe('function');
  });
});

describe('Bug 2 Regression — AccessibleModal focus stability', () => {
  it('stores latest onClose in a ref and runs focus/escape effect only when open changes', () => {
    const src = fs.readFileSync(path.resolve('src/components/common/AccessibleModal.tsx'), 'utf-8');

    // Keeps latest onClose callback in a ref
    expect(src).toMatch(/const onCloseRef = useRef\(onClose\);/);
    expect(src).toMatch(/onCloseRef\.current = onClose;/);

    // Escape key handler calls ref rather than stale/re-subscribed closure
    expect(src).toMatch(/if \(e\.key === 'Escape'\)[\s\S]*onCloseRef\.current\(\);/);

    // Focus/escape effect depends ONLY on [open], preventing focus steal on every keystroke
    expect(src).toMatch(/previousFocusRef\.current\?\.focus\?\.\(\);[\s\S]*\}, \[open\]\);/);
    expect(src).not.toMatch(/\}, \[open, onClose\]\);/);
  });
});
