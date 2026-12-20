import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { TRANSLATIONS, en, hi, te } from '@/i18n';
import { UI_TRANSLATIONS } from '@/lib/constants';
import { generateAssistantReply, getSuggestedPrompts } from '@/services/assistantService';
import type { Complaint, Department, Profile } from '@/types/database';

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const TELUGU_RE = /[\u0C00-\u0C7F]/;
const extractPlaceholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('Multilingual i18n — English (en), Hindi (hi), Telugu (te)', () => {
  it('en, hi, and te share 100% key parity, non-empty values, and matching interpolation placeholders', () => {
    const enKeys = Object.keys(en).sort();
    expect(Object.keys(hi).sort()).toEqual(enKeys);
    expect(Object.keys(te).sort()).toEqual(enKeys);

    for (const key of enKeys as Array<keyof typeof en>) {
      expect(en[key].trim().length, `en:${key} empty`).toBeGreaterThan(0);
      expect(hi[key].trim().length, `hi:${key} empty`).toBeGreaterThan(0);
      expect(te[key].trim().length, `te:${key} empty`).toBeGreaterThan(0);

      const enVars = extractPlaceholders(en[key]);
      expect(extractPlaceholders(hi[key]), `hi:${key} placeholder mismatch`).toEqual(enVars);
      expect(extractPlaceholders(te[key]), `te:${key} placeholder mismatch`).toEqual(enVars);
    }
  });

  it('Hindi uses real Devanagari script and Telugu uses real Telugu script across core UI keys', () => {
    const coreKeys = [
      'brand.tagline',
      'nav.dashboard',
      'nav.reportIssue',
      'nav.overview',
      'nav.resolutionVerify',
      'nav.assignedTasks',
      'status.submitted',
      'status.resolved',
      'category.pothole',
      'severity.critical',
      'role.citizen',
      'role.admin',
      'role.department_manager',
      'role.worker',
      'common.signOut',
      'report.heading',
      'worker.title',
    ] as const;

    for (const k of coreKeys) {
      expect(DEVANAGARI_RE.test(TRANSLATIONS.hi[k]), `hi:${k} missing Devanagari`).toBe(true);
      expect(TELUGU_RE.test(TRANSLATIONS.te[k]), `te:${k} missing Telugu`).toBe(true);
    }
  });

  it('covers all 10 complaint statuses, 7 categories (full + short), 4 severities, and 4 roles in EN/HI/TE', () => {
    const statuses = [
      'submitted', 'ai_analyzed', 'under_review', 'assigned', 'in_progress',
      'resolution_submitted', 'verified', 'resolved', 'rejected', 'withdrawn',
    ];
    const categories = ['pothole', 'garbage', 'streetlight', 'water_leakage', 'drainage', 'infrastructure', 'other'];
    const severities = ['low', 'medium', 'high', 'critical'];
    const roles = ['citizen', 'admin', 'department_manager', 'worker'];

    for (const lang of ['en', 'hi', 'te'] as const) {
      const dict = TRANSLATIONS[lang] as Record<string, string>;
      for (const s of statuses) expect(dict[`status.${s}`], `${lang}:status.${s}`).toBeTruthy();
      for (const c of categories) {
        expect(dict[`category.${c}`], `${lang}:category.${c}`).toBeTruthy();
        expect(dict[`category.${c}.short`], `${lang}:category.${c}.short`).toBeTruthy();
      }
      for (const sv of severities) expect(dict[`severity.${sv}`], `${lang}:severity.${sv}`).toBeTruthy();
      for (const r of roles) expect(dict[`role.${r}`], `${lang}:role.${r}`).toBeTruthy();
    }
  });

  it('loads Noto Sans Devanagari and Noto Sans Telugu fonts and configures Indic line-height', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf-8');
    expect(html).toContain('Noto+Sans+Devanagari');
    expect(html).toContain('Noto+Sans+Telugu');

    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
    expect(css).toContain('Noto Sans Devanagari');
    expect(css).toContain('Noto Sans Telugu');
    expect(css).toMatch(/html:lang\(hi\)/);
    expect(css).toMatch(/html:lang\(te\)/);
  });

  it('LanguageContext syncs document.documentElement.lang and LanguageSwitcher persists to profile', () => {
    const langCtx = fs.readFileSync(path.resolve('src/contexts/LanguageContext.tsx'), 'utf-8');
    expect(langCtx).toContain('document.documentElement.lang = language');
    expect(langCtx).toContain('civicpulse_lang');

    const controls = fs.readFileSync(path.resolve('src/components/common/Controls.tsx'), 'utf-8');
    expect(controls).toContain('updateProfile({ preferred_language: next })');
    expect(controls).toContain('if (!isDemoModeActive) return null');
  });

  it('assistantService returns localized Hindi and Telugu prompts and citizen replies', () => {
    const citizen: Profile = {
      id: 'cit-1',
      email: 'c@test.example',
      full_name: 'Ananya Reddy',
      role: 'citizen',
      department_id: null,
      preferred_language: 'te',
      locality: 'Secunderabad',
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: true,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    const complaints: Complaint[] = [
      {
        id: 'cmp-1',
        complaint_number: 'CP-2026-900',
        citizen_id: 'cit-1',
        citizen_name: 'Ananya',
        title: 'Test Pothole',
        category: 'pothole',
        description: 'Big pothole',
        original_language: 'te',
        latitude: 17.44,
        longitude: 78.49,
        address: 'Main Rd',
        locality: 'Secunderabad',
        severity: 'high',
        priority_score: 78,
        priority_level: 'high',
        priority_reason: 'School zone',
        priority_factors: [],
        status: 'in_progress',
        confirmation_count: 2,
        affected_estimate: 50,
        ai_provider: 'local_fallback',
        image_url: '/images/pothole.jpg',
        is_demo: true,
        is_duplicate_flagged: false,
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-20T00:00:00Z',
      },
    ];
    const depts: Department[] = [];

    expect(DEVANAGARI_RE.test(getSuggestedPrompts('citizen', 'hi')[0])).toBe(true);
    expect(TELUGU_RE.test(getSuggestedPrompts('citizen', 'te')[0])).toBe(true);

    const hiReply = generateAssistantReply('मेरी शिकायतों की स्थिति देखें', { user: citizen, complaints, departments: depts, language: 'hi' });
    expect(DEVANAGARI_RE.test(hiReply.content)).toBe(true);
    expect(hiReply.content).toContain('CP-2026-900');

    const teReply = generateAssistantReply('నా ఫిర్యాదుల స్థితి చూడండి', { user: citizen, complaints, departments: depts, language: 'te' });
    expect(TELUGU_RE.test(teReply.content)).toBe(true);
    expect(teReply.content).toContain('CP-2026-900');
  });

  it('Edge Functions pass Hindi/Telugu language instructions to Gemini', () => {
    for (const fn of ['ai-analyze', 'ai-verify']) {
      const code = fs.readFileSync(path.resolve(`supabase/functions/${fn}/index.ts`), 'utf-8');
      expect(code).toContain('Hindi (हिन्दी)');
      expect(code).toContain('Telugu (తెలుగు)');
    }
  });

  it('all remaining portal pages and ComplaintDetailDrawer wire useLanguage() directly', () => {
    const requiredFiles = [
      'src/pages/citizen/CitizenDashboard.tsx',
      'src/pages/citizen/MyComplaintsPage.tsx',
      'src/pages/citizen/NearbyIssuesPage.tsx',
      'src/pages/citizen/CommunityPage.tsx',
      'src/pages/citizen/CitizenNotifications.tsx',
      'src/pages/citizen/ProfileSettingsPage.tsx',
      'src/pages/citizen/ReportIssuePage.tsx',
      'src/pages/authority/AuthorityOverview.tsx',
      'src/pages/authority/AllComplaintsPage.tsx',
      'src/pages/authority/LiveIssueMapPage.tsx',
      'src/pages/authority/AIInsightsPage.tsx',
      'src/pages/authority/DepartmentManagement.tsx',
      'src/pages/authority/WorkerManagement.tsx',
      'src/pages/authority/AnalyticsReportsPage.tsx',
      'src/pages/authority/PublicAccountability.tsx',
      'src/pages/authority/ResolutionVerification.tsx',
      'src/pages/authority/AuthoritySettings.tsx',
      'src/pages/worker/WorkerPortal.tsx',
      'src/components/complaints/ComplaintDetailDrawer.tsx',
      'src/pages/LandingPage.tsx',
      'src/pages/auth/LoginPage.tsx',
      'src/pages/auth/RegisterPage.tsx',
    ];
    for (const rel of requiredFiles) {
      const src = fs.readFileSync(path.resolve(rel), 'utf-8');
      expect(src, `${rel} missing useLanguage import`).toContain('useLanguage');
      expect(src, `${rel} missing t(...) calls`).toMatch(/\bt\('/);
    }
  });

  it('zero t(...) keys used across src/ are missing from en, hi, or te dictionaries', () => {
    const walk = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.flatMap((e) => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) return walk(full);
        return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
      });
    };
    const keyRe = /\bt\('([a-zA-Z0-9._-]+)'/g;
    const missing: string[] = [];

    for (const file of walk(path.resolve('src'))) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const m of content.matchAll(keyRe)) {
        const key = m[1];
        for (const lang of ['en', 'hi', 'te'] as const) {
          const dict = TRANSLATIONS[lang] as Record<string, string>;
          const legacy = UI_TRANSLATIONS[lang] as Record<string, string> | undefined;
          if (!dict[key] && !legacy?.[key]) {
            missing.push(`${path.relative(process.cwd(), file)}: missing ${lang}:${key}`);
          }
        }
      }
    }
    expect(missing, `Missing translation keys:\n${missing.join('\n')}`).toEqual([]);
  });

  it('assistantService returns Hindi and Telugu replies for worker and authority roles', () => {
    const base = {
      id: 'u-1',
      email: 'u@test.example',
      full_name: 'Vikram Naik',
      department_id: 'dept-rdi',
      preferred_language: 'hi' as const,
      notifications_enabled: true,
      nearby_alerts_enabled: true,
      is_demo: true,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    };
    const worker: Profile = { ...base, role: 'worker' };
    const admin: Profile = { ...base, role: 'admin', department_id: null };

    const workerHi = generateAssistantReply('अच्छी मरम्मत फोटो कैसे लें?', {
      user: worker, complaints: [], departments: [], language: 'hi',
    });
    const workerTe = generateAssistantReply('ఫోటో ఎలా తీయాలి?', {
      user: worker, complaints: [], departments: [], language: 'te',
    });
    const adminHi = generateAssistantReply('प्राथमिकता स्कोर कैसे बनता है?', {
      user: admin, complaints: [], departments: [], language: 'hi',
    });
    const adminTe = generateAssistantReply('ప్రాధాన్యత స్కోర్ ఎలా?', {
      user: admin, complaints: [], departments: [], language: 'te',
    });

    expect(DEVANAGARI_RE.test(workerHi.content)).toBe(true);
    expect(TELUGU_RE.test(workerTe.content)).toBe(true);
    expect(DEVANAGARI_RE.test(adminHi.content)).toBe(true);
    expect(TELUGU_RE.test(adminTe.content)).toBe(true);
  });

  it('aiEngine.verifyResolutionImages accepts and forwards language to ai-verify', () => {
    const aiEngine = fs.readFileSync(path.resolve('src/services/aiEngine.ts'), 'utf-8');
    expect(aiEngine).toMatch(/verifyResolutionImages\([^)]*language\?:\s*SupportedLanguage/s);
    expect(aiEngine).toContain('language = \'en\'');
    expect(aiEngine).toMatch(/invoke\('ai-verify'[\s\S]*?language,/);

    const ds = fs.readFileSync(path.resolve('src/services/dataStore.ts'), 'utf-8');
    expect(ds).toMatch(/verifyResolutionImages\(\{[\s\S]*?language:\s*actor\.preferred_language/);

    const sa = fs.readFileSync(path.resolve('src/services/repositories/supabaseDataAdapter.ts'), 'utf-8');
    expect(sa).toMatch(/verifyResolutionImages\(\{[\s\S]*?language:\s*actor\.preferred_language/);
  });

  it('App.tsx lazy-loads portal routes behind Suspense without weakening RequireRole', () => {
    const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
    expect(app).toContain('lazy(');
    expect(app).toContain('<Suspense');
    expect(app).toContain("allow={['citizen']}");
    expect(app).toContain("allow={['admin', 'department_manager']}");
    expect(app).toContain("allow={['admin']}");
    expect(app).toContain("allow={['worker']}");
  });
});
