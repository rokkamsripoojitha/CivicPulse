import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { SEVERITY_META } from '@/lib/constants';
import {
  createSupabaseDataAdapter,
  normalizeStorageObjectPath,
} from '@/services/repositories/supabaseDataAdapter';
import type { Profile } from '@/types/database';

describe('UI/UX Redesign & Image/Map/Dark-Mode Reliability', () => {
  it('uses exact severity color hierarchy (dark red critical, red high, orange medium, amber low)', () => {
    expect(SEVERITY_META.critical.color).toBe('#991B1B');
    expect(SEVERITY_META.high.color).toBe('#DC2626');
    expect(SEVERITY_META.medium.color).toBe('#EA580C');
    expect(SEVERITY_META.low.color).toBe('#D97706');
  });

  it('normalizes Supabase Storage object paths safely (strips leading slash and duplicate bucket prefix)', () => {
    expect(normalizeStorageObjectPath('complaint-images', 'complaint-images/uid-1/photo.jpg')).toBe(
      'uid-1/photo.jpg'
    );
    expect(normalizeStorageObjectPath('complaint-images', '/uid-1/photo.jpg')).toBe('uid-1/photo.jpg');
    expect(normalizeStorageObjectPath('resolution-evidence', '/resolution-evidence/w-1/after.png')).toBe(
      'w-1/after.png'
    );
    expect(normalizeStorageObjectPath('complaint-images', 'https://cdn.example/a.jpg')).toBe(
      'https://cdn.example/a.jpg'
    );
    expect(normalizeStorageObjectPath('complaint-images', '/images/pothole.jpg')).toBe('/images/pothole.jpg');
    expect(normalizeStorageObjectPath('complaint-images', '   ')).toBe('');
  });

  it('deduplicates concurrent createSignedUrl calls for the same storage path inside fetchSnapshot', async () => {
    const createSignedUrl = vi.fn().mockImplementation(async (objectPath: string) => {
      await new Promise((r) => setTimeout(r, 15));
      return { data: { signedUrl: `https://example.supabase.co/sign/${objectPath}?t=1` }, error: null };
    });
    const client: any = {
      storage: { from: () => ({ createSignedUrl }) },
      from: (table: string) => {
        const chain: Record<string, any> = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          then: (resolve: (v: unknown) => void) => {
            if (table === 'complaints') {
              return resolve({
                data: [
                  {
                    id: 'c-1',
                    complaint_number: 'CP-1',
                    citizen_id: 'u-1',
                    title: 'Test',
                    category: 'pothole',
                    description: 'Test description text',
                    locality: 'Gachibowli',
                    latitude: 17.44,
                    longitude: 78.35,
                    severity: 'high',
                    status: 'in_progress',
                    primary_image_path: 'complaint-images/u-1/shared.jpg',
                    created_at: '2026-12-20T00:00:00Z',
                  },
                ],
                error: null,
              });
            }
            if (table === 'resolution_evidence') {
              return resolve({
                data: [
                  {
                    id: 'ev-1',
                    complaint_id: 'c-1',
                    worker_id: 'w-1',
                    before_image_path: 'u-1/shared.jpg',
                    after_image_path: 'w-1/after.jpg',
                    ai_assessment_status: 'likely_improved',
                    ai_confidence: 0.85,
                    ai_summary: 'Improved',
                    ai_checks: [],
                    ai_provider: 'gemini_edge',
                    review_status: 'pending',
                    submitted_at: '2026-12-21T00:00:00Z',
                  },
                ],
                error: null,
              });
            }
            return resolve({ data: [], error: null });
          },
        };
        return chain;
      },
    };
    const admin: Profile = {
      id: 'adm-1',
      email: 'a@test.local',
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

    const snap = await createSupabaseDataAdapter(client).fetchSnapshot(admin);
    expect(snap.complaints[0].image_url).toContain('u-1/shared.jpg');
    expect(snap.resolutionEvidence[0].before_image_url).toContain('u-1/shared.jpg');
    // Both complaints and resolution_evidence reference the same normalized path => signed ONLY once!
    const sharedCalls = createSignedUrl.mock.calls.filter((c) => c[0] === 'u-1/shared.jpg');
    expect(sharedCalls).toHaveLength(1);
  });

  it('CSS and LanguageSwitcher enforce readable native select options in both light and dark modes', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
    expect(css).toContain('color-scheme: light;');
    expect(css).toContain('color-scheme: dark;');
    expect(css).toMatch(/\.dark select option/);

    const controls = fs.readFileSync(path.resolve('src/components/common/Controls.tsx'), 'utf-8');
    expect(controls).toContain('dark:[&>option]:bg-slate-900');
    expect(controls).toContain('dark:[&>option]:text-slate-100');
  });

  it('ComplaintDetailDrawer uses SafeImage and InteractiveMap guards against missing coordinates', () => {
    const drawer = fs.readFileSync(
      path.resolve('src/components/complaints/ComplaintDetailDrawer.tsx'),
      'utf-8'
    );
    expect(drawer).toContain('<SafeImage');
    expect(drawer).not.toMatch(/<img\s/);

    const map = fs.readFileSync(path.resolve('src/components/map/InteractiveMap.tsx'), 'utf-8');
    expect(map).toContain('missingCoordCount');
    expect(map).toContain('<Tooltip');
    expect(map).toContain('<SafeImage');
    expect(map).toContain("colorMode = 'severity'");
    expect(map).toContain('export const SeverityMapLegend');
  });

  it('Landing page removes Explore Demo Accounts and Citizen maps use red severity markers with legend', () => {
    const landing = fs.readFileSync(path.resolve('src/pages/LandingPage.tsx'), 'utf-8');
    expect(landing).not.toContain('exploreDemos');
    expect(landing).not.toMatch(/Explore Demo Accounts/i);

    const citizenDash = fs.readFileSync(path.resolve('src/pages/citizen/CitizenDashboard.tsx'), 'utf-8');
    expect(citizenDash).toContain('colorMode="severity"');
    expect(citizenDash).toContain('showClusters={true}');
    expect(citizenDash).toContain('<SeverityMapLegend');

    const nearby = fs.readFileSync(path.resolve('src/pages/citizen/NearbyIssuesPage.tsx'), 'utf-8');
    expect(nearby).toContain('colorMode="severity"');
    expect(nearby).toContain('showClusters={true}');
    expect(nearby).toContain('<SeverityMapLegend');
  });

  it('Sonner Toaster follows active theme with dark-mode semantic surfaces and ReportIssuePage dropzone supports Replace/Remove', () => {
    const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
    expect(app).toContain('theme={theme}');
    expect(app).toContain('<ThemedToaster />');

    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
    expect(css).toContain('.dark [data-sonner-toast][data-type="success"]');
    expect(css).toContain('.dark [data-sonner-toast][data-type="error"]');
    expect(css).toContain('.dark [data-sonner-toast][data-type="warning"]');

    const report = fs.readFileSync(path.resolve('src/pages/citizen/ReportIssuePage.tsx'), 'utf-8');
    expect(report).toContain('aria-label="Upload issue photograph"');
    expect(report).toContain('dark:bg-slate-900/70');
    expect(report).toContain('Remove');
    expect(report).toContain('Replace');
  });

  it('Live mutations trigger UI refresh only after success and DataContext subscribes in both modes with debounce', async () => {
    const dataCtx = fs.readFileSync(path.resolve('src/contexts/DataContext.tsx'), 'utf-8');
    expect(dataCtx).toContain('const unsubLocal = subscribeDB(scheduleRefresh);');
    expect(dataCtx).toContain('clearTimeout(refreshTimer)');

    const ds = fs.readFileSync(path.resolve('src/services/dataStore.ts'), 'utf-8');
    expect(ds).toContain('async function runLiveMutation<T>');
    expect(ds).toContain('runLiveMutation(() => liveRepo.toggleConfirmation');
    expect(ds).toContain('runLiveMutation(() => liveRepo.escalateComplaint');
    expect(ds).toContain('runLiveMutation(() => liveRepo.submitEvidence');

    // Runtime check: notifyListeners must NOT fire when a live mutation rejects
    vi.resetModules();
    const failMock = vi.fn().mockRejectedValue(new Error('DB write rejected'));
    const okMock = vi.fn().mockResolvedValue({ confirmed: false, count: 4 });
    vi.doMock('@/services/repositories', () => ({
      getLiveDataRepository: () => ({
        toggleConfirmation: failMock,
      }),
    }));
    const dsMod = await import('@/services/dataStore');
    const listener = vi.fn();
    const unsub = dsMod.subscribeDB(listener);
    const citizen: Profile = {
      id: 'cit-1',
      email: 'c@test.local',
      full_name: 'Citizen',
      role: 'citizen',
      department_id: null,
      preferred_language: 'en',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: false,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    await expect(dsMod.toggleCommunityConfirmation(citizen, 'cmp-1')).rejects.toThrow('DB write rejected');
    expect(listener).not.toHaveBeenCalled();

    // Runtime check: listener MUST fire after success
    failMock.mockImplementationOnce(okMock);
    const res = await dsMod.toggleCommunityConfirmation(citizen, 'cmp-1');
    expect(res).toEqual({ confirmed: false, count: 4 });
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    vi.doUnmock('@/services/repositories');
  });
});
