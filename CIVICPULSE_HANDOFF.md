# CIVICPULSE — COMPLETE TECHNICAL & FUNCTIONAL HANDOFF DOCUMENT

> **Generated:** 2026-12-25 (read-only investigation — zero code, SQL, Supabase data, roles, or deployments modified)
> **Repository Path:** `CivicPulse/`
> **Git Branch:** `phase-3-supabase` (HEAD commit: `9a5f56e`, base commits: `343c2f6` → `eca5d85` → `5409026` → `9a5f56e`)
> **Uncommitted Local Changes Present:** `M .gitignore` (adds `.vercel` and `.env*`), `M tsconfig.app.tsbuildinfo`
> **Production Frontend URL (verified HTTP 200):** `https://civic-pulse-mu-mocha.vercel.app`
> **Production Deployment Hash URL (verified HTTP 200):** `https://civic-pulse-q4r8jlr1m-rokkamsripoojitha.vercel.app` *(Note: CORS allows the alias domain above, not the hash URL — see Section 9)*
> **Supabase Project Ref:** `safgrlmtqgbmrqkdxquw` (`CivicPulse`, production)
> **Secrets & PII Policy:** This document contains **no** passwords, API keys, JWTs, signed URLs, env var values, emails, or personal phone numbers.

---

## Verification Legend

- **[VERIFIED]** Directly confirmed in source code, SQL migrations, test execution output, or read-only live CLI/HTTP inspection in this session.
- **[UNVERIFIED]** Could not be inspected read-only from the local CLI (for example, live row counts in `auth.users`, `public.profiles`, `public.workers`, or `public.complaints`, which are blocked to `anon` by RLS and require Dashboard SQL Editor or `service_role` access).
- **[KNOWN BUG / GAP]** Real discrepancy between intended behavior and actual implementation verified in code.

---

## 1. PROJECT ARCHITECTURE

### 1.1 Technology Stack `[VERIFIED — package.json]`

| Layer | Package / Service | Version |
| --- | --- | --- |
| UI Framework | `react`, `react-dom` | `^19.1.0` |
| Language | `typescript` | `^5.8.3` |
| Bundler & Dev Server | `vite` (`@vitejs/plugin-react`) | `^6.3.5` |
| Styling | `tailwindcss`, `@tailwindcss/vite`, `clsx`, `tailwind-merge` | `^4.1.7` |
| Routing | `react-router-dom` | `^7.6.0` |
| Animations | `motion` (`motion/react`) | `^12.12.1` |
| Icons | `lucide-react` | `^0.511.0` |
| Charts | `recharts` | `^2.15.3` |
| Maps | `leaflet`, `react-leaflet` | `^1.9.4` / `^5.0.0` |
| Forms & Validation | `react-hook-form`, `@hookform/resolvers`, `zod` | `^7.56.4` / `^5.0.1` / `^3.25.0` |
| Toasts | `sonner` | `^2.0.3` |
| Date Formatting | `date-fns` | `^4.1.0` |
| Backend Client | `@supabase/supabase-js` | `^2.49.4` |
| Unit / Integration Tests | `vitest` | `^3.1.3` |
| Browser E2E Tests | `@playwright/test` | `^1.66.1` |
| Backend & DB | Supabase (PostgreSQL, GoTrue Auth, Private Storage, Realtime, Deno Edge Functions) | Hosted |
| AI Vision / Text | Google Gemini API (server-side inside Edge Functions only; default model `gemini-3.8-flash`) | Hosted |
| Frontend Hosting | Vercel (`rokkamsripoojitha/civic-pulse`) | Hosted |

### 1.2 Folder Structure & Key File Purpose `[VERIFIED]`

```text
CivicPulse/
├── .env.example                          # Template env var names only (defaults to demo mode)
├── .env.local                            # Gitignored local config (NOT printed here)
├── .vercel/project.json                  # Linked Vercel project metadata (prj_0arW6RDoIACoUjJi5DnKE6zl3unZ)
├── vite.config.ts                        # Vitest config (pins VITE_DATA_MODE='demo') + Rollup manualChunks
├── playwright.config.ts                  # Chromium E2E config (preview server on 127.0.0.1:4173)
├── index.html                            # Loads Inter, Noto Sans Devanagari, Noto Sans Telugu fonts
├── docs/SUPABASE_SETUP.md                # Initial Supabase setup documentation (slightly outdated on Phase 3b–4)
├── supabase/
│   ├── schema.sql                        # 14 base tables, enums, base RLS, base triggers, legacy public buckets
│   ├── seed.sql                          # 6 Hyderabad municipal departments (NO demo complaints inserted into prod)
│   ├── migrations/
│   │   ├── README.md                     # Ordered execution ledger (all 7 scripts marked Applied)
│   │   ├── 20261220_phase3_alignment.sql # Alignment cols, complaint_number_seq, comments/alerts tables, private buckets, atomic RPCs, Realtime, escalation guard fix
│   │   ├── 20261220_phase3b_grants.sql   # Least-privilege Data API GRANTs for authenticated, REVOKE from anon
│   │   ├── 20261220_phase3c_fix_handle_new_user.sql # Fixes GoTrue 42704 error (SET search_path = '')
│   │   ├── 20261220_phase3d_initial_status_history.sql # Atomic AFTER INSERT trigger for submitted + ai_analyzed history
│   │   └── 20261220_phase4_security_hardening.sql # Tightened RLS/Storage, search_path pins, restore_complaint_secure RPC
│   └── functions/
│       ├── ai-analyze/index.ts           # Gemini Vision + text analysis Edge Function (deployed v5)
│       └── ai-verify/index.ts            # Gemini before/after image verification Edge Function (deployed v5)
├── src/
│   ├── main.tsx                          # React root mount
│   ├── App.tsx                           # Providers, ErrorBoundary, MotionConfig, lazy routes, RequireRole guards
│   ├── index.css                         # Tailwind v4 + Noto font stack + html:lang(hi|te) line-height: 1.62
│   ├── types/
│   │   ├── database.ts                   # TS interfaces for all 14+ entities, enums, roles, statuses
│   │   └── ai.ts                         # AI response, fallback reason, priority, duplicate & hotspot types
│   ├── lib/
│   │   ├── supabase.ts                   # Explicit mode resolver, service_role leak blocker, SupabaseClient singleton
│   │   ├── constants.ts                  # APP_CONFIG, CATEGORIES, SEVERITY_META, STATUS_META, TIMELINE_STEPS, HYDERABAD_LOCALITIES, ROLE_HOME_ROUTE, DEMO_ACCOUNTS, legacy UI_TRANSLATIONS
│   │   ├── utils.ts                      # haversineDistanceMeters, textSimilarity, validateAndCompressImage, exportToCsv, formatDate/timeAgo/formatHoursToReadable
│   │   └── animations.ts                 # Shared Motion variants
│   ├── i18n/
│   │   ├── index.ts                      # Merges base + citizen + ops dictionaries into typed TRANSLATIONS
│   │   ├── translations.ts               # Core EN/HI/TE keys (brand, common, nav, role, category, severity, status, auth, citizen, report, complaints, authority, worker, settings, assistant)
│   │   ├── pagesCitizen.ts               # Extended EN/HI/TE keys (dashboard, nearby, community, notifications, my complaints, profile, landing, login, toasts)
│   │   └── pagesOperations.ts            # Extended EN/HI/TE keys (overview, live map, AI insights, departments, workers, analytics, settings, verification, accountability, worker portal, drawer)
│   ├── contexts/
│   │   ├── ThemeContext.tsx              # Light/dark theme class toggle on <html>
│   │   ├── LanguageContext.tsx           # Active en/hi/te state, localStorage ('civicpulse_lang'), <html lang>, t(), statusLabel(), categoryLabel(), severityLabel(), roleLabel()
│   │   ├── AuthContext.tsx               # Session restore, login, register, logout, requestPasswordReset, updateProfile
│   │   └── DataContext.tsx               # Reactive snapshot loader (Demo localStorage+IDB OR Supabase+Realtime)
│   ├── services/
│   │   ├── repositories/
│   │   │   ├── types.ts                  # AuthRepository, DataRepository, DataSnapshot interfaces
│   │   │   ├── index.ts                  # Factory returning live adapters ONLY when VITE_DATA_MODE=supabase is valid
│   │   │   ├── supabaseAuthAdapter.ts    # Real Supabase Auth + server-authoritative profiles read
│   │   │   └── supabaseDataAdapter.ts    # Real PostgreSQL + private Storage + Signed URLs + RPCs + Realtime
│   │   ├── dataStore.ts                  # Dual-mode facade: routes to supabaseDataAdapter when active, else localStorage+IDB
│   │   ├── imageStorage.ts               # IndexedDB media store ('civicpulse_media_v1') for Demo Mode only
│   │   ├── seedData.ts                   # 18 illustrative Hyderabad complaints + 4 demo accounts (Demo Mode only)
│   │   ├── aiEngine.ts                   # Edge Function callers, SSRF-safe signed URL converter, priority engine, duplicate detector, local fallback heuristics, hotspot clustering
│   │   └── assistantService.ts           # Role-scoped local context-aware assistant (EN/HI/TE)
│   ├── layouts/
│   │   ├── CitizenLayout.tsx             # Navy top header + left rail + mobile bottom nav + AssistantPanel
│   │   ├── AuthorityLayout.tsx           # Fixed sidebar + global search + mode pill + LanguageSwitcher + NotificationsPopover + AssistantPanel
│   │   └── WorkerLayout.tsx              # Minimal header + LanguageSwitcher + NotificationsPopover + AssistantPanel
│   ├── components/
│   │   ├── assistant/AssistantPanel.tsx  # Floating AI assistant panel
│   │   ├── common/AccessibleModal.tsx    # Escape-key & focus-managed dialog
│   │   ├── common/Badges.tsx             # CategoryBadge, StatusBadge, SeverityBadge, PriorityBadge, CategoryIcon
│   │   ├── common/BrandLogo.tsx          # CivicPulse logo mark
│   │   ├── common/Controls.tsx           # ThemeToggle, LanguageSwitcher, DemoBanner (hidden in live mode), EmptyState
│   │   ├── common/ErrorBoundary.tsx      # React error boundary
│   │   ├── common/NotificationsPopover.tsx # Header bell popover for Authority & Worker
│   │   ├── complaints/ComplaintDetailDrawer.tsx # Full complaint drawer (timeline, priority breakdown, assign, status, override, evidence, comments)
│   │   ├── map/InteractiveMap.tsx        # Leaflet map (markers, clustering, heatmap circles, location picker)
│   │   ├── motion/MotionPrimitives.tsx   # OdometerCounter, SpotlightCard, TabPillGroup, CheckmarkDraw, SkeletonBox, MagneticButton, ScrollReveal
│   │   └── ui/primitives.tsx             # Button, Card, Input, Label, Select, Textarea
│   └── pages/
│       ├── LandingPage.tsx               # Public landing page
│       ├── auth/LoginPage.tsx            # Sign-in + password reset modal (demo quick-login shown ONLY in Demo Mode)
│       ├── auth/RegisterPage.tsx         # Citizen-only registration with Zod validation
│       ├── citizen/                      # 7 pages (Dashboard, ReportIssue, MyComplaints, NearbyIssues, Community, Notifications, ProfileSettings)
│       ├── authority/                    # 10 pages (Overview, LiveIssueMap, AllComplaints, AIInsights, DepartmentManagement, WorkerManagement, ResolutionVerification, AnalyticsReports, PublicAccountability, AuthoritySettings)
│       └── worker/WorkerPortal.tsx       # Field worker assigned tasks + before/after proof upload modal
└── tests/
    ├── civicpulse.test.ts                # Core AI/priority/duplicate/workflow unit tests (8)
    ├── phase1-fixes.test.ts              # Dept isolation, bulk assign, seed fixes (8)
    ├── phase3-supabase.test.ts           # Mocked Supabase adapter & key-guard contracts (9)
    ├── phase3-ai-hardening.test.ts       # Edge thinkingConfig, bounded retries, signed URL SSRF tests (16 runtime)
    ├── phase3-quality-fixes.test.ts      # Atomic history, MIME/size metadata, fallback diagnostics (18 runtime)
    ├── phase4-final-hardening.test.ts    # SQL/RLS/Storage/UI contract checks (6)
    ├── i18n-multilingual.test.ts         # EN/HI/TE parity, zero missing t() keys, AI lang forwarding, lazy routes (12)
    └── e2e/civicpulse.spec.ts            # Playwright Chromium suite T1–T7 (Demo Mode only)
```

### 1.3 Frontend Architecture & Provider Hierarchy `[VERIFIED — src/App.tsx]`

Provider nesting order (`src/App.tsx:148-226`):
`ErrorBoundary` → `MotionConfig(reducedMotion="user")` → `ThemeProvider` → `LanguageProvider` → `AuthProvider` → `DataProvider` → `BrowserRouter` → `Suspense(RouteLoadingFallback)` → `Routes` + `<Toaster position="bottom-left" richColors closeButton />`.

Route-level code splitting (`src/App.tsx:19-86`):
- **Eagerly loaded:** `LandingPage`, `LoginPage`, `RegisterPage`
- **Lazy-loaded via `React.lazy`:** All 3 layouts (`CitizenLayout`, `AuthorityLayout`, `WorkerLayout`) and all 18 portal pages.
- **Rollup manual chunks (`vite.config.ts:26-32`):** `vendor`, `motion`, `charts`, `maps`, `supabase`. Latest production main chunk (`dist/assets/index-*.js`) is **776.29 kB minified / 220.36 kB gzipped** (down ~31% from 1,126.14 kB prior to route splitting).

### 1.4 Demo Mode vs. Live Supabase Production Mode `[VERIFIED — src/lib/supabase.ts:33-69]`

Mode selection is **explicit** and **never silently falls back**:

| Aspect | Demo Mode (`VITE_DATA_MODE=demo` or unset) | Live Supabase Mode (`VITE_DATA_MODE=supabase`) |
| --- | --- | --- |
| Boot Validation | Boots unless a `service_role` / `sb_secret_` key is leaked | **Refuses to boot** (`supabaseConfigError` screen) if URL or publishable/anon key is missing/invalid, or if a privileged key is detected |
| Auth | `dataStore.ts` SHA-256 demo users in `localStorage` (`civicpulse_session_user_id`) | Supabase Auth (`GoTrue`) JWT + `public.profiles` server lookup |
| Database | `localStorage` (`civicpulse_db_v1`) seeded with 18 Hyderabad demo cases | Hosted PostgreSQL with RLS + explicit least-privilege GRANTs |
| Image Storage | IndexedDB (`civicpulse_media_v1`, stored as `idb://img-...` refs) | Private Supabase Storage buckets (`complaint-images`, `resolution-evidence`) with 1-hour Signed URLs |
| Realtime | In-memory subscriber pub/sub (`subscribeDB`) | Supabase Realtime `postgres_changes` on `complaints` & `notifications` |
| Quick-Login Buttons | Shown on `/login` (`Demo@1234` for 4 roles) | **Hidden** (`isDemoMode === false`) |
| Demo Banner | Rendered via `<DemoBanner />` | **Hidden** (`Controls.tsx:80` returns `null`) |
| Demo Reset Button | Visible to Admin on `/authority/settings` | **Hidden & blocked** (`DataContext.tsx:156`) |
| Edge AI | Disabled (`isEdgeAiEnabled = isLive && enableEdgeAi === 'true'`) | Enabled when `VITE_ENABLE_EDGE_AI=true` |

---

## 2. AUTHENTICATION AND ROLES

### 2.1 Signup & Profile Creation `[VERIFIED]`

1. User visits `/register` (`src/pages/auth/RegisterPage.tsx`). Zod validates: `fullName` (min 2), `email`, optional `phone`, `locality`, `preferredLanguage` (`en|hi|te`), `password` (min 8 chars, 1 uppercase, 1 digit).
2. `supabaseAuthAdapter.registerCitizen()` (`src/services/repositories/supabaseAuthAdapter.ts:62-98`) calls `client.auth.signUp()` sending **only** `full_name`, `preferred_language`, `phone`, `locality` in `options.data`. It **never** sends `role` or `department_id`.
3. PostgreSQL trigger `on_auth_user_created` (`AFTER INSERT ON auth.users`) calls `public.handle_new_user()` (`supabase/migrations/20261220_phase3c_fix_handle_new_user.sql:25-86`), which:
   - Pins `SET search_path = ''` (fixed the earlier `42704: type supported_language does not exist` signup error).
   - **Hardcodes `role = 'citizen'::public.user_role` and `department_id = NULL`**.
   - Safely parses `preferred_language` (defaults to `'en'`) and saves optional `phone` and `locality`.
   - Uses `ON CONFLICT (id) DO NOTHING`.
4. If email confirmation is enabled and `data.session` is `null`, the UI surfaces a message telling the user to verify their email before signing in.
5. `updateProfile()` (`supabaseAuthAdapter.ts:114-137`) explicitly whitelists only `full_name`, `phone`, `locality`, `preferred_language`, `notifications_enabled`, `nearby_alerts_enabled`.
6. **Database-level escalation protection:** `trg_prevent_role_escalation` (`supabase/migrations/20261220_phase3_alignment.sql:277-303`) blocks any non-admin from changing `profiles.role` OR `profiles.department_id`, while allowing `service_role` or SQL Editor superuser (`auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin')`).

### 2.2 Login & Session Restore `[VERIFIED]`

- `supabaseAuthAdapter.signIn()` calls `client.auth.signInWithPassword()`, then queries `public.profiles` by `user.id` (`loadServerProfile`, lines 32–42). Role is **always** read from PostgreSQL, never from `localStorage` or browser state.
- `AuthContext` (`src/contexts/AuthContext.tsx:68-86`) restores sessions on mount via `getSessionProfile()` and subscribes to `onAuthStateChange`.
- Supabase client persists tokens using default Supabase Auth browser storage (`persistSession: true, autoRefreshToken: true, detectSessionInUrl: true`, `src/lib/supabase.ts:97-102`).
- Password reset calls `client.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/login' })`.

### 2.3 Exact Role Values, Home Routes & Permissions `[VERIFIED]`

| `user_role` enum | Display Label | Home Route (`ROLE_HOME_ROUTE`) | Permitted Portal & Scope |
| --- | --- | --- | --- |
| `'citizen'` | Citizen | `/citizen` | Own complaints (full details), public masked complaint view (`public_complaints_view`), report issue, confirm nearby issues, rate/reopen own resolved issues |
| `'admin'` | Municipal Administrator | `/authority` | All departments, all complaints, all workers, global `/authority/settings` & `audit_logs`, resolution verification, priority overrides, alert management |
| `'department_manager'` | Department Manager | `/authority/departments` | Strictly own `profiles.department_id` complaints, workers, resolution reviews, and department-scoped storage reads. **Blocked** from `/authority/settings` and unassigned (`department_id IS NULL`) complaints in RPCs |
| `'worker'` | Field Worker | `/worker` | Strictly complaints where `assigned_worker_id = workers.id` (linked via `workers.profile_id = auth.uid()`). Can update own tasks to `in_progress` and upload `resolution_evidence` |

### 2.4 Route Guards & Unauthorized Navigation `[VERIFIED — src/App.tsx:102-214]`

`<RequireRole allow={[...]}>` checks:
1. While `loading === true`, displays accessible `Loading CivicPulse...` spinner.
2. If `!user`, redirects with `<Navigate to="/login" replace />`.
3. If `!allow.includes(user.role)`, redirects to `ROLE_HOME_ROUTE[user.role]` with `replace`.
4. Nested guard on `/authority/settings` restricts it strictly to `allow={['admin']}` (`src/App.tsx:193-199`).

### 2.5 Required Database Records per Role `[VERIFIED]`

| Role | `auth.users` | `public.profiles` | `public.workers` | `public.departments` |
| --- | --- | --- | --- | --- |
| `citizen` | Required | `role='citizen'`, `department_id=NULL` (auto-created by trigger) | None | None |
| `admin` | Required | `role='admin'`, `department_id=NULL` | None | None |
| `department_manager` | Required | `role='department_manager'`, **`department_id=<UUID>` (REQUIRED)** | None | Recommended: `manager_id` & `manager_name` updated |
| `worker` | Required | `role='worker'`, **`department_id=<UUID>` (REQUIRED)** | **REQUIRED:** `profile_id = auth.users.id`, `department_id = <UUID>`, `designation`, `zone`, `phone` (all `NOT NULL`), `status` (`available\|busy\|off_duty`) | None |

> **Why `department_id` matters:** Without `profiles.department_id`, a Department Manager sees **zero** complaints, workers, or resolution evidence under RLS. Without a matching `public.workers` row, a Field Worker sees **zero** tasks in `WorkerPortal.tsx` and is blocked by `evidence_worker_insert` RLS from submitting proof.

### 2.6 Staff Account Provisioning Procedure `[VERIFIED]`

1. Create Auth users in **Supabase Dashboard → Authentication → Users → Add user** (enable **Auto Confirm User**). The signup trigger initially creates them safely as `citizen`.
2. Promote roles (and insert `public.workers` for Field Workers) from **Supabase SQL Editor** (runs as `postgres` with `auth.uid() IS NULL`, explicitly allowed by `prevent_role_self_escalation()`).

### 2.7 Seeded Municipal Departments `[VERIFIED — supabase/seed.sql:7-15]`

| Code | Name | UUID | SLA (hrs) | Auto-routed Categories |
| --- | --- | --- | --- | --- |
| `SAN` | Sanitation | `11111111-1111-4111-8111-111111111101` | `24` | `garbage` |
| `RDI` | Roads & Infrastructure | `11111111-1111-4111-8111-111111111102` | `48` | `pothole`, `infrastructure` |
| `WTR` | Water Supply | `11111111-1111-4111-8111-111111111103` | `24` | `water_leakage` |
| `DRN` | Drainage | `11111111-1111-4111-8111-111111111104` | `36` | `drainage` |
| `ELC` | Electrical Maintenance | `11111111-1111-4111-8111-111111111105` | `36` | `streetlight` |
| `GEN` | General Maintenance | `11111111-1111-4111-8111-111111111106` | `96` | `other` |

---

## 3. COMPLETE CITIZEN WORKFLOW `[VERIFIED]`

1. **Registration & Login:** `/register` creates a `citizen` account; login lands on `/citizen` (`CitizenDashboard.tsx`).
2. **Citizen Dashboard (`/citizen`):** Shows 4 animated KPI counters (`Submitted`, `In Progress`, `Resolved`, `Issues Confirmed`), `<DemoBanner />` (hidden in live mode), interactive Leaflet map with category filter chips, nearby requests panel with search, citizen's own 4 most recent complaints, active civic alerts, and 4-step workflow explainer.
3. **Report an Issue (`/citizen/report`, `ReportIssuePage.tsx`):**
   - **Image Upload / Camera:** Accepts `image/jpeg`, `image/png`, `image/webp` up to **5 MB** (`fileRef` and `cameraRef` with `capture="environment"`). Also includes 5 static `/images/*.jpg` demo sample buttons (visible in both modes — see Section 11).
   - **Compression (`src/lib/utils.ts:147-188`):** `validateAndCompressImage(file, 5, 1000)` draws onto a canvas scaled to `maxWidth = 1000px` and re-encodes as **`image/jpeg` at quality `0.8`**.
   - **AI Analysis:** Immediately runs `analyzeImageAndReport()` (`aiEngine.ts:222-300`) with a minimum `950ms` visual scanning animation (`ReportIssuePage.tsx:105`). Sends `imageBase64`, `mimeType`, `description`, and `language` (`reportLang`) to `ai-analyze` Edge Function when `isEdgeAiEnabled` is true (timeout: **`35,000 ms`**). Populates editable `category`, `severity`, suggested `title` (if empty), explanation, recommended action, department code, and provider badge (`Gemini Edge` vs amber `Local Fallback` banner with sanitized reason).
   - **Location (GPS / Manual / Pin):** User picks a Hyderabad locality preset (updates coords & address), clicks **Use GPS** (uses `navigator.geolocation.getCurrentPosition`, high accuracy, 8s timeout; gracefully handles denial), edits address manually, or clicks on the Leaflet map picker (`InteractiveMap` with `pickerMode`). Moving the map pin auto-selects the nearest locality in `HYDERABAD_LOCALITIES` and updates the address text (`ReportIssuePage.tsx:592-607`).
   - **Live Duplicate Detection (`aiEngine.ts:518-581`):** Runs continuously as category/title/description/coords change within `1,200 m`. Excludes `resolved`, `withdrawn`, and `rejected` complaints. Computes `matchScore = (categoryMatch ? 40 : 0) + proximityScore * 32 + textJaccardSimilarity * 20 + recencyScore * 8` (max 100). Shows match cards if `(categoryMatch && distance <= 800) || matchScore >= 52`, with a **Support** button that calls `toggleCommunityConfirmation()` instead of creating a duplicate.
   - **Priority Calculation (`aiEngine.ts:404-512`):** Computed in `supabaseDataAdapter.createComplaint()` (lines 287–296) on submit:
     - Severity weight: `0–32` pts
     - Public safety impact by category: `7–18` pts (`drainage` 18, `pothole` 16, `streetlight` 14, `water_leakage` 13, `infrastructure` 11, `garbage` 10, `other` 7)
     - Proximity to 8 known Hyderabad sensitive sites (schools/hospitals/transit): `3–15` pts (`≤350m` = 15, `≤900m` = 11, `≤1800m` = 7, else 3)
     - Community confirmations: `0–15` pts (`min(15, count * 2.5)`)
     - Duration unresolved: `0–12` pts (`min(12, round(ageDays * 1.4))`)
     - Recurrence cluster boost: `0–8` pts (`min(8, recurrenceCount * 3)`)
     - Affected estimate boost: `+2` pts if `>= 100`
     - Clamped to `8–100`; levels: `critical ≥80`, `high ≥60`, `medium ≥38`, `low <38`.
   - **Complaint Submission (`supabaseDataAdapter.ts:273-357`):**
     1. Validates dataURL MIME/size (`dataUrlToValidatedBlob`) and uploads to private bucket `complaint-images` at `<actor.id>/<timestamp>-<rand>.<ext>`.
     2. Validates image metadata (`validateComplaintImageMetadata`).
     3. Fetches `public_complaints_view` for server-side duplicate check; flags `is_duplicate_flagged = true` if top match score `>= 60`.
     4. Looks up matching department ID via `departments.categories @> [category]`.
     5. Inserts into `public.complaints` with **`status: 'ai_analyzed'`** (trigger `trg_assign_complaint_number` assigns `CP-YYYY-XXXX`; trigger `trg_record_initial_complaint_status` atomically inserts `submitted` and `ai_analyzed` into `complaint_status_history`).
     6. Inserts metadata row into `public.complaint_images` (`mime_type`, `file_size_bytes`, `image_type: 'initial'`).
     7. Shows animated checkmark confirmation with complaint number and **Track My Complaint** button.
4. **My Complaints (`/citizen/complaints`, `MyComplaintsPage.tsx`):**
   - Tabs: `All` (non-withdrawn), `Pending / Review` (`submitted`, `ai_analyzed`, `under_review`), `In Progress` (`assigned`, `in_progress`, `resolution_submitted`, `verified`), `Resolved`, `Rejected`.
   - **Edit & Withdraw:** Available only when status is in `['submitted', 'ai_analyzed', 'under_review']`. Withdraw updates status to `'withdrawn'` and shows a 6-second **Undo** toast calling `restore_complaint_secure` RPC.
   - **Timeline Drawer:** Opens `ComplaintDetailDrawer` with 8-stage progress tracker, explainable priority factors, before/after evidence (if any), and public comments.
5. **Nearby Issues (`/citizen/nearby`) & Community (`/citizen/community`):** Filter by locality center, category, severity, and search query; toggle one confirmation per user per complaint (`community_confirmations` unique constraint + DB trigger `update_confirmation_count()`).
6. **Notifications (`/citizen/notifications`):** Private to `user_id = auth.uid()`. Filter `All` / `Unread`, mark individual or all read, click to open complaint drawer.
7. **Feedback & Reopen (`MyComplaintsPage.tsx:315-420`):** On `resolved` complaints where citizen hasn't submitted feedback yet, **Rate Repair** opens a 1–5 star modal with comment, optional **"repair is incomplete"** checkbox, and optional supporting photo upload. Calls `submit_feedback_secure` RPC, which:
   - Upserts `complaint_feedback`.
   - Recalculates `workers.avg_rating` for `assigned_worker_id`.
   - If `issue_persists = true`, reopens complaint to `'under_review'`, clears `resolved_at`, logs status history, and notifies Admins, same-dept Manager, and assigned Field Worker.
8. **Profile & Settings (`/citizen/profile`):** Update name, phone, locality, preferred language (`en|hi|te` — updates UI immediately), theme, notification/alert toggles.

---

## 4. COMPLETE MUNICIPAL ADMIN WORKFLOW `[VERIFIED]`

Admin lands on `/authority` (`AuthorityOverview.tsx`). Sidebar (`AuthorityLayout.tsx:48-61`) exposes all 10 routes:

1. **Overview (`/authority`):** Refresh button, Verify Resolutions shortcut, 4 KPI cards (`Open Issues`, `In Progress`, `Resolved Issues`, `Avg Resolution` — all computed live from loaded complaints), Leaflet map with Heatmap toggle, Active Field Officers card, Coverage Areas card, Top Recurring Hotspots card, 3 Recharts graphs (4-week live timestamp trend AreaChart, Department Workload BarChart, By Category PieChart + severity legend), Highest-Priority Open Complaints list.
2. **Live Issue Map (`/authority/map`):** Toggle `Clusters` / `Heatmap`, color mode (`severity` / `category`), 6 filters (search, locality, category, severity, department, open/all/resolved), interactive legend, right-hand Filtered Queue.
3. **All Complaints (`/authority/complaints`):** Search, filter (category, severity, status), sort (`priority`, `date`, `confirmations`), pagination (`8` per page), CSV export, checkboxes for **Bulk Assign** (preserves compatible existing worker assignments via `p_preserve_worker: true`) and **Mark Under Review** *(KNOWN BUG in live mode — see Section 11!)*, desktop table & mobile card layout, `?open=<id>` deep-linking from notifications, **Inspect** opens `ComplaintDetailDrawer`.
   - Inside **`ComplaintDetailDrawer`** (Admin has full authority controls on all complaints): assign department & worker (worker dropdown filters strictly to selected department), change status with optional note/rejection reason, override AI priority score (`1–100`, mandatory reason logged to `audit_logs`), post public or **internal** comments (hidden from citizens).
4. **AI Insights (`/authority/ai-insights`):** Duplicate matches queue (`Inspect` / `Keep Distinct` calling `dismissDuplicateFlag`), deterministic recurring hotspot clusters (`computePredictiveHotspots`), top 4 AI-prioritized open reports.
5. **Departments (`/authority/departments`):** Select any of 6 departments to view SLA, contact email, lead manager, open/resolved/crew counts, and prioritized ticket queue.
6. **Worker Roster (`/authority/workers`):** View all workers across departments, active task count, completed count, avg rating, change status (`available`, `busy`, `off_duty`), **Add Field Worker** modal *(NOTE: in live Supabase mode, `addWorker` throws an explicit error if no `profile_id` is supplied — workers must be created in Auth first!)*.
7. **Resolution Verify (`/authority/verification`):** Filter `Pending` / `All History`. Displays side-by-side Before (Reported) vs After (Worker Proof), worker notes, AI provider pill (`Gemini Edge` / `Local Fallback`), confidence, 4 structured AI checks, reviewer textarea, **Reject & Rework** (requires `>=5` char explanation; sets complaint back to `in_progress` and notifies worker), **Approve & Mark Resolved** (sets `verified` + `resolved` history, increments `workers.completed_count`, notifies citizen). Both call `review_resolution_secure` RPC.
8. **Analytics & Reports (`/authority/analytics`):** Export Locality CSV + 3 Recharts charts (Open vs Resolved by Locality, Category Volume vs Avg Priority, Department Resolution Rate %).
9. **Public Accountability (`/authority/accountability`):** Weighted department performance index (`resolution rate 45% + SLA 30% + satisfaction 25%`, or renormalized `60% / 40%` when zero ratings exist — no fake defaults), with explicit disclaimer that it is not an official government/GHMC ranking.
10. **Settings & Audit (`/authority/settings` — Admin ONLY):** Integration health cards (Database & Storage status, AI Provider status, Security & RBAC status), Reset Demo Data button (hidden in live mode), and Immutable Audit Trail table (latest 50 entries from `audit_logs`).

---

## 5. COMPLETE DEPARTMENT MANAGER WORKFLOW `[VERIFIED]`

Lands on `/authority/departments`. Shares `AuthorityLayout` with strict scoping:

- **Visible vs. Hidden Nav:** **Settings & Audit** (`/authority/settings`) is omitted from the sidebar (`AuthorityLayout.tsx:58-60`) and blocked by `<RequireRole allow={['admin']}>` (`src/App.tsx:193-199`). Direct URL visit redirects to `/authority/departments`.
- **Complaint Visibility:** `scopeComplaintsForAuthority()` (`dataStore.ts:281-288`) and PostgreSQL RLS (`complaints_select_scope`) restrict Department Managers to rows where **`department_id = profiles.department_id`**. Unassigned (`NULL`) complaints are **invisible** to Department Managers and rejected by `assign_complaint_secure` (`20261220_phase3_alignment.sql:405-409`).
- **Department Dropdown:** Locked/disabled to the manager's own department inside `ComplaintDetailDrawer.tsx:462` and filtered to own department in `AllComplaintsPage.tsx:30-36`.
- **Worker Roster:** `scopeWorkersForAuthority()` and RLS `workers_select_scope` / `workers_admin_manage` limit reads, inserts, and status updates to `workers.department_id = profiles.department_id`.
- **Resolution Verification & Reviews:** Scoped strictly to own department's complaints (`review_resolution_secure` line 488–490).
- **Storage Reads:** Tightened by Phase 4 (`storage_scoped_read`, `20261220_phase4_security_hardening.sql:214-229`) to own department's `primary_image_path` and `resolution_evidence` paths only.
- **Audit Logs:** RLS `audit_logs_admin_read` restricts `SELECT` on `audit_logs` to `admin` only (so manager receives empty audit logs even though `fetchSnapshot` queries it for `isStaff`).

---

## 6. COMPLETE FIELD WORKER WORKFLOW `[VERIFIED]`

*This section documents the exact, actual code behavior of `WorkerPortal.tsx`, `WorkerLayout.tsx`, `supabaseDataAdapter.ts`, `dataStore.ts`, and PostgreSQL RLS.*

### 6.1 How a Worker Sees Assigned Tasks (`src/pages/worker/WorkerPortal.tsx:34-50`)

1. Worker signs in and is redirected to `/worker`.
2. `WorkerPortal.tsx:34` finds the worker row by matching the logged-in user's Auth UUID:
   ```ts
   const myWorkerRecord = workers.find((w) => w.profile_id === user?.id);
   ```
3. `WorkerPortal.tsx:37-50` filters complaints strictly:
   ```ts
   myWorkerRecord
     ? complaints.filter(
         (c) =>
           c.status !== 'withdrawn' &&
           c.status !== 'rejected' &&
           c.assigned_worker_id === myWorkerRecord.id
       )
     : []
   ```
4. If `myWorkerRecord` is `undefined` **OR** no complaints have `assigned_worker_id === myWorkerRecord.id`, the screen displays the empty state (`"All caught up"` / `worker.allCompleted`).

### 6.2 Exact Database Relationships Used to Retrieve Tasks `[VERIFIED]`

```text
auth.users.id
  └── public.profiles.id (role = 'worker', department_id = <dept_uuid>)
        └── public.workers.profile_id (UNIQUE FK -> profiles.id)
              └── public.workers.id (PK)
                    └── public.complaints.assigned_worker_id (FK -> workers.id)
```

In live Supabase Mode, **PostgreSQL RLS** enforces this same join server-side:
- `workers_select_scope` (`schema.sql:460-465`): allows `profile_id = auth.uid()`.
- `complaints_select_scope` (`schema.sql:480-486`): allows `role = 'worker' AND assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid())`.
- `storage_scoped_read` (`20261220_phase4_security_hardening.sql:231-247`): allows worker to sign/read `primary_image_path` and `resolution_evidence` paths **only** for complaints assigned to their `workers.id` (or files inside their own `<auth.uid()>/` prefix).

### 6.3 How Tasks Become Assigned to a Newly Created Worker

1. A new worker account requires **both** `profiles` (`role = 'worker'`, `department_id = <dept_uuid>`) **and** a `public.workers` row (`profile_id = <auth.users.id>`, `department_id = <dept_uuid>`, `designation`, `zone`, `phone`).
2. An **Admin** (for any complaint, including unassigned) or **Department Manager** (for a complaint already inside their `department_id`) opens **All Complaints** → **Inspect** (`ComplaintDetailDrawer.tsx:459-510`).
3. Admin/Manager selects the worker's department and selects the worker in the dropdown (`workers.filter(w => w.department_id === targetDeptId)`).
   - **[KNOWN BUG IN LIVE MODE]** The dropdown displays `w.full_name (w.status)`, and because `public.workers` has no `full_name` column and `supabaseDataAdapter.ts:244` maps `full_name: w.full_name ?? w.designation`, the dropdown shows the worker's **designation** (e.g., `Field Engineer (available)`) instead of their real name!
4. Clicking **Assign** calls `assign_complaint_secure` RPC (`20261220_phase3_alignment.sql:380-461`), which:
   - Verifies worker belongs to target department.
   - Sets `complaints.department_id`, `assigned_worker_id`, `deadline` (defaults to `NOW() + sla_hours`).
   - Transitions status to **`'assigned'`** if it was in `('submitted', 'ai_analyzed', 'under_review', 'rejected')`.
   - Inserts `complaint_assignments`, `complaint_status_history`, citizen notification, **worker notification** (`user_id = workers.profile_id`), and `audit_logs`.
5. Supabase Realtime broadcasts the `complaints` and `notifications` changes to the worker's browser, or they appear on refresh.

### 6.4 Task Statuses & Button Visibility Rules (`WorkerPortal.tsx:166-187`)

| Complaint `status` | Shown on `/worker`? | **`Start Work`** button | **`Upload After-Repair Proof`** button | Status Text Displayed |
| --- | --- | --- | --- | --- |
| `submitted` / `ai_analyzed` / `under_review` | Only if `assigned_worker_id` is set (rare) | **Hidden** | **Hidden** | None |
| **`assigned`** | **Yes** | **VISIBLE** (`status → in_progress`) | **VISIBLE** | — |
| **`in_progress`** | **Yes** (also after rejection rework) | **Hidden** | **VISIBLE** | — |
| `resolution_submitted` | **Yes** | **Hidden** | **Hidden** | `"Awaiting authority verification"` |
| `verified` | **Yes** | **Hidden** | **Hidden** | None |
| `resolved` | **Yes** | **Hidden** | **Hidden** | `"Approved & Closed"` |
| `withdrawn` / `rejected` | **No (filtered out)** | — | — | — |

**Exact Conditions Required for `"Upload After-Repair Proof"` to Appear:**
1. Logged-in user's `profiles.role === 'worker'` (to access `/worker`).
2. `public.workers` has a row where `profile_id === user.id`.
3. Complaint has `assigned_worker_id === myWorkerRecord.id`.
4. Complaint `status` is **strictly `'assigned'` OR `'in_progress'`**.

*(Why a button may be missing/invisible: missing `public.workers` row, complaint not yet assigned to that exact `workers.id`, complaint still in `under_review`/`resolution_submitted`/`resolved`/`withdrawn`/`rejected`, or browser session has stale snapshot before refresh.)*

### 6.5 Opening a Task & Uploading Before/After Proof (`WorkerPortal.tsx:62-94, 196-291`)

- Clicking **Upload After-Repair Proof** opens `AccessibleModal` showing the original (`before`) complaint photo and an upload box for the completed (`after`) photo (`accept="image/jpeg,image/png,image/webp"`).
- **Compression:** `validateAndCompressImage(file, 5, 1000)` validates MIME & `<=5 MB`, resizes max width to `1000px`, converts to JPEG quality `0.8`.
- **Demo Sample Button:** A `"Use matching sample repaired demo photo"` link is currently rendered in **both** Demo Mode and live Supabase Mode (`WorkerPortal.tsx:247-259`) and sets `/images/repaired_road.jpg` or `/images/repaired_streetlight.jpg`.
- **Required Form Fields:** `afterImage` must be non-empty AND `workerNotes` is `required`.
- **Submit Sequence in Live Mode (`supabaseDataAdapter.ts:479-533`):**
  1. Reads `category, description, primary_image_path, assigned_worker_id` from `complaints`.
  2. Looks up `workers.id` where `profile_id = actor.id`.
  3. Uploads `afterImageUrl` to private bucket `resolution-evidence` under `<actor.id>/<timestamp>-<rand>.<ext>`.
     - *Note:* If the static demo sample path (`/images/...`) is used, `uploadImageToBucket` skips upload and stores the literal `/images/...` path (see Section 11!).
  4. Calls `resolveSignedUrl('complaint-images', cmp.primary_image_path)` (1-hour TTL).
  5. Calls `verifyResolutionImages()` (`aiEngine.ts:780-839`) passing `beforeUrl` (signed HTTPS URL), `afterUrl` (data URL or string), `category`, `description`, `workerNotes`, and `language: actor.preferred_language || 'en'`.
     - **Important nuance:** In `aiEngine.ts:711-773`, `resolveVerifyImageInput()` only accepts `data:image/...` URIs OR authorized signed HTTPS Supabase Storage URLs — it **rejects** relative `/images/...` paths, causing AI Edge verification to throw and fall back to local comparison!
  6. Inserts row into `public.resolution_evidence` with `review_status: 'pending'`, `ai_assessment_status`, `ai_confidence`, `ai_summary`, `ai_checks`, `ai_provider`.
  7. Updates `public.complaints` to `status = 'resolution_submitted'` *(KNOWN BUG: `{ error }` is not checked!)*.
  8. Inserts row into `public.complaint_status_history` *(KNOWN BUG: `{ error }` is not checked!)*.

### 6.6 When Verification Passes or Fails (`review_resolution_secure` RPC)

- **Authority Approves (`'approved'`):**
  - `resolution_evidence.review_status = 'approved'`
  - Inserts `resolution_reviews` row
  - `complaints.status = 'resolved'`, `resolved_at = NOW()`
  - `workers.completed_count = completed_count + 1`
  - Inserts `verified` + `resolved` into `complaint_status_history`
  - Notifies citizen (`'Your Issue Has Been Resolved!'`)
  - Inserts `APPROVED_RESOLUTION` into `audit_logs`.
- **Authority Rejects (`'rejected'`, min 5-char comment enforced in UI):**
  - `resolution_evidence.review_status = 'rejected'`
  - Inserts `resolution_reviews` row with reviewer's comment
  - `complaints.status = 'in_progress'` (so **`Upload After-Repair Proof` reappears** on `/worker`!)
  - Inserts `in_progress` history row with rejection comment
  - Notifies worker (`'Resolution Proof Rejected'`)
  - Inserts `REJECTED_RESOLUTION` into `audit_logs`
  - On `/worker`, the card renders a red banner showing `latestRejection.comments` (`WorkerPortal.tsx:154-164`).

---

## 7. DATABASE AND SECURITY `[VERIFIED — schema.sql & migrations]`

### 7.1 All 16 Tables & 1 View

1. `public.departments` — 6 seeded departments; FK `manager_id → profiles.id`.
2. `public.profiles` — Extends `auth.users(id)` (`ON DELETE CASCADE`); `role user_role NOT NULL DEFAULT 'citizen'`, `department_id → departments.id`.
3. `public.workers` — `profile_id UNIQUE → profiles.id`, `department_id NOT NULL → departments.id`, `designation`, `zone`, `phone`, `status`, `completed_count`, `avg_rating`. **No `full_name` or `email` column.**
4. `public.complaints` — Core ticket table; FKs to `profiles` (`citizen_id`, `priority_overridden_by`), `departments`, `workers`, self-FK `duplicate_of_id`; 9 indexes.
5. `public.complaint_images` — `complaint_id`, `image_url` (stores Storage object path in live mode), `image_type`, `mime_type`, `file_size_bytes`, `uploaded_by`.
6. `public.complaint_status_history` — `complaint_id`, `status`, `note`, `changed_by`, `created_at`. **No `changed_by_name` / `changed_by_role` column.**
7. `public.complaint_assignments` — Audit table written by `assign_complaint_secure`. *(Not fetched by `fetchSnapshot`.)*
8. `public.community_confirmations` — Unique constraint `(complaint_id, user_id)` prevents duplicate confirms; trigger updates `complaints.confirmation_count`.
9. `public.resolution_evidence` — Before/after paths, `worker_notes`, `worker_name`, AI status/confidence/summary/checks/provider, `review_status`.
10. `public.resolution_reviews` — Authority approve/reject decision & comments.
11. `public.complaint_feedback` — Citizen 1–5 rating, comment, `issue_persists`, optional `evidence_image_url`. Unique `(complaint_id, citizen_id)`.
12. `public.notifications` — Private per-recipient notifications (`user_id`, `title`, `message`, `type`, `complaint_id`, `read`).
13. `public.ai_analysis` — AI log table (currently not populated by `supabaseDataAdapter.ts` during live complaint creation/verification).
14. `public.audit_logs` — Immutable authority action log (`actor_id`, `actor_name`, `actor_role`, `action`, `entity_type`, `entity_id`, `details`).
15. `public.complaint_comments` *(Phase 3)* — Public & internal (`is_internal = TRUE`) comments.
16. `public.civic_alerts` *(Phase 3)* — Active local civic advisories (admin-write, auth-read).
17. **View:** `public.public_complaints_view` — Exposes non-PII complaint summaries (rounded 3-decimal `approx_latitude`/`approx_longitude`, excludes `withdrawn`/`rejected`, strips citizen email/phone/exact address) for authenticated citizen discovery.

### 7.2 Row Level Security & Storage Policies (Post-Phase 4) `[VERIFIED]`

- **RLS is enabled on all 16 tables.**
- **`anon` role:** Explicitly revoked from all 15 private tables/views and all privileged RPCs (verified live in prior smoke test: all 8 tested tables/views returned `HTTP 401 / 42501`, RPCs returned `HTTP 404 / PGRST202`, Storage list returned `HTTP 400 / Unauthorized`).
- **Key `authenticated` policies:**
  - `profiles`: SELECT own / admin / same-dept manager; UPDATE own (trigger blocks `role` & `department_id`).
  - `workers`: SELECT self / admin / same-dept manager; ALL admin / same-dept manager.
  - `complaints`: SELECT owner / admin / same-dept manager / assigned worker; INSERT `citizen_id = auth.uid()`; UPDATE owner (only while `submitted|ai_analyzed|under_review` — trigger blocks official fields) / admin / same-dept manager / assigned worker.
  - `complaint_status_history` *(Phase 4 tightened)*: INSERT requires `changed_by = auth.uid()` AND accessible complaint.
  - `ai_analysis` *(Phase 4 tightened)*: INSERT requires null `complaint_id` OR accessible complaint.
  - `complaint_comments`: SELECT/INSERT scoped to accessible complaint; `is_internal` restricted to `admin`/`department_manager`.
  - `notifications`: ALL strictly `user_id = auth.uid()`.
  - `audit_logs`: SELECT `admin` only; INSERT `actor_id = auth.uid()`.
- **Private Storage Buckets (`public = FALSE`, 5 MB limit, `image/jpeg`, `image/png`, `image/webp`):**
  - `storage_scoped_read` *(Phase 4 tightened)*: owner folder prefix (`folder[1] = auth.uid()`), `admin`, `citizen` (for own complaint's resolution evidence), `department_manager` (own dept complaints/evidence), `worker` (assigned complaints/evidence).
  - `storage_complaint_images_insert_scoped`: authenticated user under own `<auth.uid()>/` prefix.
  - `storage_resolution_evidence_insert_scoped`: strictly `worker`, `admin`, or `department_manager` under own `<auth.uid()>/` prefix.

### 7.3 Database Triggers & Atomic RPC Functions `[VERIFIED]`

**Triggers:**
- `on_auth_user_created` (`auth.users`) → `handle_new_user()` (`SET search_path = ''`, hardcodes `citizen`).
- `trg_prevent_role_escalation` (`profiles`) → `prevent_role_self_escalation()` (blocks non-admin `role` & `department_id` changes; *note: does not pin `search_path = ''`*).
- `trg_assign_complaint_number` (`complaints`) → `assign_complaint_number()` (`complaint_number_seq` starting `1001`).
- `trg_record_initial_complaint_status` (`complaints`, Phase 3d) → `record_initial_complaint_status()` (`SET search_path = ''`, duplicate-proof `submitted` + `ai_analyzed` with `+1 microsecond` offset; EXECUTE revoked from clients).
- `trg_citizen_complaint_guard` (`complaints`, Phase 4) → `enforce_citizen_complaint_update_guard()` (`SET search_path = ''`, blocks citizen status/priority/assignment tampering, captures `previous_status_before_withdraw`, allows restore only inside `civicpulse.allow_restore = 'on'`).
- `trg_departments_touch`, `trg_workers_touch`, `trg_alerts_touch` → `touch_updated_at()`.
- Confirmation count trigger → `update_confirmation_count()` (`SET search_path = ''`).

**RPCs (all `SECURITY DEFINER`, revoked from `PUBLIC`/`anon`, granted to `authenticated`):**
1. `assign_complaint_secure(p_complaint_id, p_department_id, p_worker_id, p_deadline, p_notes, p_preserve_worker)`
2. `review_resolution_secure(p_evidence_id, p_decision, p_comments)`
3. `submit_feedback_secure(p_complaint_id, p_rating, p_comment, p_issue_persists, p_evidence_path)`
4. `restore_complaint_secure(p_complaint_id)` *(Phase 4, `SET search_path = ''`)*

*(Note: `assign_complaint_secure`, `review_resolution_secure`, `submit_feedback_secure` in `20261220_phase3_alignment.sql` do not have `SET search_path = ''` pinned yet.)*

---

## 8. AI IMPLEMENTATION `[VERIFIED]`

### 8.1 Deployed Gemini Edge Functions (`supabase/functions/`)

- **Both functions are `ACTIVE` at `version: 5` with `verify_jwt: true` (`safgrlmtqgbmrqkdxquw`).**
- **Default Gemini Model:** `gemini-3.8-flash` (overridable via `GEMINI_MODEL` secret; `GEMINI_MODEL` is **not** set in production secrets, so `gemini-3.8-flash` is active).
- **Latency Tuning:** `generationConfig.thinkingConfig = { thinkingLevel: 'low' }` + `responseMimeType: 'application/json'`.
- **Bounded Retries:** `MAX_TRANSIENT_RETRIES = 1` strictly for HTTP `429` and `503` (respects `Retry-After` clamped `250–2500 ms`, default `1000 ms`). Permanent errors (`400`, `401`, `403`, `404`) are **never** retried.
- **Error Sanitization:** Raw Gemini error payloads and API keys are never returned; upstream errors return HTTP `502` with `{ error: 'Upstream Gemini error', status, model, retried, fallbackRequired: true }`.
- **Auth & CORS:** Requires `Authorization: Bearer <jwt>` (`401` if missing). Reads `ALLOWED_ORIGIN` secret (currently returns `https://civic-pulse-mu-mocha.vercel.app`).

### 8.2 Client-Side AI Engine (`src/services/aiEngine.ts`)

- **`analyzeImageAndReport()`** (lines 222–399): Timeout `35,000 ms`. Validates returned category/severity and clamps confidence `0–1`. On any error/timeout/`fallbackRequired`, records sanitized `AiFallbackReason` (`edge_ai_disabled`, `timeout`, `upstream_unavailable`, `auth_error`, `http_error`, `invalid_response`, `network_error`) and falls back to canvas luminance/color cues + EN/HI/TE keyword rules. Surfaces amber UI warning in `ReportIssuePage.tsx:418-426`.
- **`verifyResolutionImages()`** (lines 780–936): Timeout `60,000 ms`. Forwards `language` (default `'en'`) to `ai-verify`. Uses `resolveVerifyImageInput()` (lines 701–774) to validate:
  - `data:image/(jpeg|png|webp);base64,...` (`<=5 MB`)
  - **OR** signed HTTPS URL strictly matching `supabaseProjectOrigin`, path `^/storage/v1/object/sign/(complaint-images|resolution-evidence)/.+`, non-empty `?token=`, no credentials, no private/loopback hosts, `redirect: 'error'`, `credentials: 'omit'`, MIME `jpeg|png|webp`, `<=5 MB`.
  - Falls back to local RGB histogram intersection + edge-texture heuristic if `ai-verify` fails or times out. Identical URLs are flagged `issue_persists` (`0.94`).

### 8.3 Multilingual Support (`en`, `hi`, `te`)

- **UI:** 100% key parity across `src/i18n/translations.ts`, `pagesCitizen.ts`, `pagesOperations.ts` (~475+ keys). Zero missing `t('...')` keys verified by Vitest. Fonts: `Inter`, `Noto Sans Devanagari`, `Noto Sans Telugu` with `html:lang(hi|te) { line-height: 1.62 }`.
- **Persistence:** `localStorage` (`civicpulse_lang`) + `updateProfile({ preferred_language })` when signed in. Syncs `<html lang>`.
- **AI Prompts:** Both `ai-analyze` and `ai-verify` inject `Hindi (हिन्दी)` or `Telugu (తెలుగు)` output instructions while keeping `aiSummary` in English for municipal officers on `ai-analyze`.
- **Assistant (`assistantService.ts`):** Local deterministic context-aware helper (does **not** call Gemini) supporting EN/HI/TE prompts & replies for all 3 role contexts.

---

## 9. DEPLOYMENT `[VERIFIED]`

### 9.1 Vercel Production (`rokkamsripoojitha/civic-pulse`)

- **Project ID:** `prj_0arW6RDoIACoUjJi5DnKE6zl3unZ`
- **Production Alias URL (verified HTTP `200`):** `https://civic-pulse-mu-mocha.vercel.app`
- **Latest Deployment URL (verified `● Ready`, `Production (Current)`, `20s`, 5d ago):** `https://civic-pulse-q4r8jlr1m-rokkamsripoojitha.vercel.app`
- **Vercel Production Env Var Names Configured (values NOT inspected):**
  - `VITE_DATA_MODE`
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
  - `VITE_ENABLE_EDGE_AI`
  *(Optional vars `VITE_APP_NAME`, `VITE_DEFAULT_CITY`, `VITE_DEFAULT_LAT`, `VITE_DEFAULT_LNG` are unset in Vercel and safely default inside `src/lib/constants.ts`.)*

### 9.2 Local `.env.local` Variable Names Only

- `VITE_DATA_MODE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_ENABLE_EDGE_AI`, `VITE_APP_NAME`, `VITE_DEFAULT_CITY`, `VITE_DEFAULT_LAT`, `VITE_DEFAULT_LNG`, `VERCEL_OIDC_TOKEN` *(added by Vercel link)*.

### 9.3 Supabase Production (`safgrlmtqgbmrqkdxquw`)

- **Edge Functions:** `ai-analyze` (**v5**, `ACTIVE`, `verify_jwt: true`), `ai-verify` (**v5**, `ACTIVE`, `verify_jwt: true`).
- **Configured Secret Names (values NOT inspected):** `ALLOWED_ORIGIN` (updated `2026-12-20T11:49:02.330Z`), `GEMINI_API_KEY` (updated `2026-12-20T08:19:54.446Z`), plus Supabase built-in runtime secrets.
- **Verified Live CORS Header:** Both `ai-analyze` and `ai-verify` return **`Access-Control-Allow-Origin: https://civic-pulse-mu-mocha.vercel.app`**.
- **CRITICAL LOCAL vs. PRODUCTION DIFFERENCE:**
  - `localhost:5173` and deployment-specific preview URLs (`https://civic-pulse-q4r8jlr1m-rokkamsripoojitha.vercel.app`) do **NOT** match `ALLOWED_ORIGIN` (`https://civic-pulse-mu-mocha.vercel.app`), so browser calls to `ai-analyze`/`ai-verify` from those origins will fail CORS and fall back to `local_fallback`!
- **Supabase Auth Site URL / Redirect URLs:** `[UNVERIFIED]` — Dashboard-only setting, not readable via CLI without Management API token. Must include `https://civic-pulse-mu-mocha.vercel.app` and `https://civic-pulse-mu-mocha.vercel.app/**`.

---

## 10. CURRENT PRODUCTION STATE

| Item | Status | Verification |
| --- | --- | --- |
| Vercel alias `https://civic-pulse-mu-mocha.vercel.app` | **Live (`HTTP 200`)** | `[VERIFIED]` |
| Edge Functions `ai-analyze` & `ai-verify` | **ACTIVE, v5, `verify_jwt: true`, unauth POST `401`, ACAO matches Vercel alias** | `[VERIFIED]` |
| Migrations 1–7 (`schema.sql` through `phase4`) | Listed as Applied in `supabase/migrations/README.md` | `[VERIFIED via ledger / prior runs]` |
| Existing test accounts & role assignments in `auth.users` / `profiles` | Cannot query read-only from local CLI (blocked to `anon`, no `service_role` / DB password used) | **`[UNVERIFIED]`** |
| Current `public.workers` rows & tasks assigned per worker | Blocked to `anon` by RLS | **`[UNVERIFIED]`** |
| Whether newly created demo worker has assigned tasks | Blocked to `anon` by RLS — check SQL query below in Supabase Dashboard | **`[UNVERIFIED]`** |
| Whether worker upload workflow works end-to-end live | Code is wired (`WorkerPortal.tsx` → `supabaseDataAdapter.submitEvidence` → `resolution-evidence` bucket + `ai-verify` v5), **NOT yet verified live with real staff accounts** | **`[UNVERIFIED / UNTESTED LIVE]`** |

**Read-only SQL for you to check live accounts, workers & task counts in Supabase SQL Editor (zero PII exposed in chat):**
```sql
SELECT p.role, d.code AS dept_code, (w.id IS NOT NULL) AS has_worker_row,
       COUNT(c.id) AS assigned_task_count
FROM public.profiles p
LEFT JOIN public.departments d ON d.id = p.department_id
LEFT JOIN public.workers w ON w.profile_id = p.id
LEFT JOIN public.complaints c ON c.assigned_worker_id = w.id
GROUP BY p.role, d.code, (w.id IS NOT NULL)
ORDER BY p.role, dept_code;
```

---

## 11. KNOWN ISSUES, BUGS & LIMITATIONS

### High Priority (Real Bugs Found in Code)
1. **`bulkUpdateComplaintStatus` ignores live Supabase (`src/services/dataStore.ts:951-991`):** Does NOT call `getLiveDataRepository()`. Clicking **"Mark Under Review"** in bulk actions on `AllComplaintsPage` in production silently mutates `localStorage` instead of PostgreSQL!
2. **Worker names show as designation in Live Mode (`src/services/repositories/supabaseDataAdapter.ts:242-248`):** `public.workers` has no `full_name` or `email` column, and `fetchSnapshot()` does not join `profiles`. Dropdowns and Worker Roster display `w.designation` instead of real name, and `email` is `""`.
3. **Unchecked DB errors in `supabaseDataAdapter.ts`:**
   - `submitEvidence()` lines `526-532`: `complaints.update({ status: 'resolution_submitted' })` and `complaint_status_history.insert(...)` do **not** check `{ error }`.
   - `updateStatus()` lines `445-450`: `complaint_status_history.insert(...)` does **not** check `{ error }`, and does not insert `notifications` or `audit_logs`.
   - `toggleConfirmation()` line `393`: `delete()` does not check `{ error }`.
4. **Demo sample photo buttons visible in Live Mode (`ReportIssuePage.tsx:354-370`, `WorkerPortal.tsx:247-259`):** Clicking `"Use matching sample repaired demo photo"` in production writes `/images/repaired_road.jpg` without uploading to Storage, and `resolveVerifyImageInput()` rejects relative paths (forcing `local_fallback`).
5. **CORS mismatch on preview / localhost URLs:** `ALLOWED_ORIGIN` is strictly `https://civic-pulse-mu-mocha.vercel.app`. Testing AI Edge Functions from `localhost:5173` or `civic-pulse-q4r8jlr1m-*.vercel.app` triggers CORS failures and silent fallback to `local_fallback`.

### Medium Priority (Incomplete Features / Inconsistencies)
6. **Unjoined snapshot display names in Live Mode (`supabaseDataAdapter.ts:250-264`):** `statusHistory` shows `'System'`/`'admin'`, `confirmations` shows `'Citizen'`, `resolutionReviews` shows `'Authority Reviewer'`, and `assignments` is hardcoded `[]`.
7. **Live `addWorker` modal (`WorkerManagement.tsx` + `supabaseDataAdapter.ts:577-592`):** Modal has no `profile_id` input, so submitting in live mode always throws an error requiring Auth creation first.
8. **Missing `SET search_path = ''` pins** on 4 older `SECURITY DEFINER` functions (`prevent_role_self_escalation`, `assign_complaint_secure`, `review_resolution_secure`, `submit_feedback_secure`) — functional because types/tables are resolved via default path, but should be pinned for defense-in-depth.
9. **`ai_analysis` table not populated live:** `createComplaint()` and `submitEvidence()` do not insert rows into `public.ai_analysis`.
10. **Minor UI/i18n items:** `formatHoursToReadable()` (`5.0 days`) and `timeAgo()` (`4 days ago`) emit English units; `AllComplaintsPage` table column headers / sort options / pagination are still hardcoded English; `ReportIssuePage` has a few hardcoded English strings (`Category (confirm or edit)`, success screen text, validation toasts); rapid language-switch toast (`Profile preferences saved.`) can reflect the previous render's `t` closure.
11. **Untested live security/workflow gap:** `submitEvidence` → `review_resolution_secure` → `submit_feedback_secure` has not yet been executed end-to-end against live hosted Supabase with all 4 roles.
12. **No Git remote (`origin`):** `git remote -v` is empty, so commit `9a5f56e` exists locally only.
13. **Security hygiene reminder:** Rotate the Citizen password shared in earlier chat turns.
14. **Build size advisory:** Main chunk (`index-*.js`) is 776.29 kB minified (`220.36 kB` gzipped), above Vite's 500 kB warning threshold (mostly `i18n` dictionaries + shared UI).
15. **`docs/SUPABASE_SETUP.md` is outdated:** Does not list Phase 3b–4 migrations (`phase3b_grants`, `phase3c_fix_handle_new_user`, `phase3d_initial_status_history`, `phase4_security_hardening`).

---

## 12. TESTING `[VERIFIED]`

### Commands
- `npm run typecheck` → `tsc --noEmit`
- `npm test` → `vitest run` (pinned to `VITE_DATA_MODE='demo'` in `vite.config.ts:10-12`)
- `npm run build` → `tsc -b && vite build`
- `npx playwright test` → Chromium E2E (`tests/e2e/civicpulse.spec.ts`, requires Demo Mode build in `dist/`)

### Coverage Matrix: Demo Mode vs. Live Supabase Production Mode

| Workflow / Area | Demo Mode (Automated) | Live Supabase Production |
| --- | --- | --- |
| Typecheck & Production Build | **Passed** (`0` errors, `776.29 kB` main chunk) | Same build deployed to Vercel (`HTTP 200`) |
| Unit & Regression Tests (`7` files) | **Passed `77/77`** (latest run) | Mocked contracts only (`phase3-supabase.test.ts`, etc.) |
| E2E `T1` Landing & Dark Mode | **Passed** | Visual/HTTP `200` only |
| E2E `T2` 4-role Route Guards & Dept Isolation | **Passed** | Citizen-only live check passed earlier; **Admin/Manager/Worker live NOT tested** |
| E2E `T3` Full 14-step Lifecycle | **Passed** | **NOT tested end-to-end live** |
| E2E `T4` Search, Confirm, Drawer Reset, Heatmap, Dark Charts | **Passed** | **NOT tested live** |
| E2E `T5` Responsive 375px / 768px | **Passed** | **NOT tested live** |
| E2E `T6` Reduced Motion | **Passed** | **NOT tested live** |
| E2E `T7` EN/HI/TE Switch, Reload Persistence, Mobile Overflow | **Passed** | **NOT tested live** |
| `ai-analyze` & `ai-verify` Gemini Edge | N/A (fallback) | **v3 verified live** (HTTP `200`, signed HTTPS URL test passed); **v5 deployed `ACTIVE`, auth `401` & CORS verified** (authenticated Gemini v5 call NOT re-run in this session) |
| Anonymous RLS / RPC / Storage isolation | N/A | **Verified blocked** (`401 / 42501`, `404 / PGRST202`, `400 Unauthorized`) |

---

## 13. RECENT CHANGES `[VERIFIED]`

- **Recent Code Commit (`9a5f56e` on `phase-3-supabase`):** Added modular typed EN/HI/TE dictionaries (`src/i18n/`), localized all 22 pages/components + `assistantService.ts` + Edge Function language prompts, added `language` forwarding to `verifyResolutionImages()`, added `React.lazy` route splitting + `supabase` vendor chunk (`-31%` main bundle), added `tests/i18n-multilingual.test.ts` (12 tests).
- **Local Uncommitted Changes:** `.gitignore` updated locally to add `.vercel` and `.env*`; `tsconfig.app.tsbuildinfo` modified by TypeScript build.
- **Staff Account Provisioning Procedure (previous turn):** No users or roles were changed by the assistant. Safe SQL guidance was provided to promote `admin`, `department_manager` (requiring `profiles.department_id` and optionally `departments.manager_id`/`manager_name`), and `worker` (requiring `profiles.department_id` **plus** a matching `public.workers` row). Whether the user executed that SQL in the Supabase Dashboard is **`[UNVERIFIED]`** from local CLI because RLS blocks `anon`.
- **External Deployments Since Commit `9a5f56e`:** Vercel project `civic-pulse` was linked and deployed (`https://civic-pulse-mu-mocha.vercel.app`), `ALLOWED_ORIGIN` was updated (`2026-12-20T11:49:02Z`), and both Edge Functions reached **version 5**.

---

## WHAT CHATGPT MUST KNOW BEFORE MODIFYING CIVICPULSE

1. **Do NOT assume `supabase/schema.sql` alone represents production.** Production has **7 ordered scripts applied** (see `supabase/migrations/README.md`): `schema.sql` → `phase3_alignment` → `phase3b_grants` → `phase3c_fix_handle_new_user` → `seed.sql` → `phase3d_initial_status_history` → `phase4_security_hardening`. Read the latest migration for any function/policy before editing it.
2. **Do NOT break explicit Demo/Live mode separation.** `src/lib/supabase.ts` intentionally refuses to fall back to Demo Mode when `VITE_DATA_MODE=supabase` is misconfigured, and refuses to boot if `service_role` or `sb_secret_` keys appear in `VITE_*` vars.
3. **Always route live mutations through `supabaseDataAdapter.ts`, never `mutateDb()`.** `dataStore.ts` is a dual-mode facade — watch for `bulkUpdateComplaintStatus()`, which currently forgets to check `getLiveDataRepository()`!
4. **Always test BOTH `profiles.department_id` AND `public.workers` for Field Workers.** `WorkerPortal.tsx` matches `workers.profile_id === user.id`, and RLS policies (`complaints_select_scope`, `evidence_worker_insert`, `storage_scoped_read`) require that exact row. Note `public.workers` has **no `full_name` or `email` column**.
5. **Respect `ALLOWED_ORIGIN` when testing Edge AI.** Both Edge Functions (`v5`, `verify_jwt: true`) allow **only `https://civic-pulse-mu-mocha.vercel.app`**. Preview hash URLs (`civic-pulse-q4r8jlr1m-...vercel.app`) and `localhost:5173` fail browser CORS and fall back silently to `local_fallback`.
6. **Never weaken RLS, `verify_jwt`, `SET search_path = ''`, or `handle_new_user()`.** Public registration must always hardcode `role = 'citizen'`, and `prevent_role_self_escalation()` must continue blocking non-admin edits to both `role` and `department_id`.
7. **Always check `{ error }` on Supabase client calls** (existing gaps in `submitEvidence`, `updateStatus`, and `toggleConfirmation`).
8. **Preserve `CP-2026-1001` untouched** and never seed demo complaints into production PostgreSQL.
9. **Keep `en`, `hi`, and `te` key parity 100%** — `tests/i18n-multilingual.test.ts` fails if any `t('...')` key in `src/` is missing in any of the 3 languages or has mismatched `{var}` placeholders.
10. **Playwright E2E runs against Demo Mode (`dist/`).** Always rebuild `dist/` with default `.env.local` (Supabase mode) after running E2E with `$env:VITE_DATA_MODE='demo'; npx vite build`, and remember `tsconfig.app.tsbuildinfo` / `.env.local` / `.vercel` must stay excluded from Git.
11. **Do NOT bump `ai-analyze` / `ai-verify` off `gemini-3.8-flash`** (older `gemini-2.0-flash` returned `404 NOT_FOUND`). Keep `thinkingConfig: { thinkingLevel: 'low' }` and bounded 1-retry logic for `429`/`503`.
12. **Do NOT put `GEMINI_API_KEY` or `service_role` in frontend code or `VITE_*` vars.** Secrets live exclusively in Supabase Edge Function secrets.
