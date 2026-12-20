# CivicPulse — Production Supabase Setup Guide

CivicPulse now includes a **complete, explicit dual-mode repository layer**:
- `VITE_DATA_MODE=demo` (default) → Runs local `localStorage` + `IndexedDB` Demo Mode (explicitly labelled; zero cloud data modified).
- `VITE_DATA_MODE=supabase` → Runs live **Supabase Auth + PostgreSQL + Private Storage (Signed URLs) + Realtime + Server RPCs**. Never silently falls back to Demo Mode if misconfigured.

> **Important Status Note**: Live Supabase integration code is implemented and contract-tested with mocked clients in `tests/phase3-supabase.test.ts`. It has **NOT** yet been tested against a real hosted Supabase project because no project URL or anon key exist in this environment. Follow the steps below to provision and verify live execution.

---

## 1. Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a new project (choose a region near India, e.g., **South Asia / Mumbai (`ap-south-1`)**).
2. In **Project Settings → API**, copy:
   - **Project URL** (`https://<ref>.supabase.co`)
   - **anon / publishable key**
3. **NEVER copy `service_role` into `.env.local` or any `VITE_*` variable.** CivicPulse explicitly blocks booting if a `service_role` JWT is detected in `VITE_SUPABASE_ANON_KEY`.

---

## 2. Run Schema & Safe Additive Migration

In the **Supabase SQL Editor**, run these scripts **in order**:

1. [`supabase/schema.sql`](../supabase/schema.sql) — Creates the 14 base tables, enums, indexes, base RLS policies, and triggers.
2. [`supabase/migrations/20261220_phase3_alignment.sql`](../supabase/migrations/20261220_phase3_alignment.sql) — Strictly additive migration (zero data deletion!):
   - Adds missing columns (`previous_status_before_withdraw`, `primary_image_path`, `citizen_name_snapshot`, `priority_override_by_name`, `worker_name`, etc.)
   - Creates `complaint_number_seq` + auto-number trigger
   - Creates `complaint_comments` and `civic_alerts` with RLS enabled
   - Tightens RLS across `status_history`, `complaint_images`, `resolution_evidence`, `resolution_reviews`, `complaint_feedback`, `complaint_assignments`
   - Switches `complaint-images` and `resolution-evidence` buckets to **private** (`public = FALSE`, 5 MB, JPG/PNG/WebP only) with user-folder-scoped read/upload policies
   - Creates atomic `SECURITY DEFINER` RPCs:
     - `public.assign_complaint_secure`
     - `public.review_resolution_secure`
     - `public.submit_feedback_secure`
   - Enables **Supabase Realtime** on `public.complaints` and `public.notifications`
3. [`supabase/seed.sql`](../supabase/seed.sql) — Seeds the 6 municipal departments (`SAN`, `RDI`, `WTR`, `DRN`, `ELC`, `GEN`). Local browser demo complaints are **NOT** automatically uploaded into production.

---

## 3. Provision Role Accounts Safely

Public registration (`/register`) **always assigns `'citizen'`** via the `on_auth_user_created` database trigger.

To provision staff roles safely:
1. Create users in **Authentication → Users → Add User** (e.g., admin, department manager, field worker).
2. Promote them **only** from the Supabase SQL Editor (running as postgres/admin):

```sql
-- 1. Municipal Administrator
UPDATE public.profiles SET role = 'admin' WHERE email = 'admin@yourdomain.gov.in';

-- 2. Department Manager (scoped to Roads & Infrastructure)
UPDATE public.profiles
SET role = 'department_manager',
    department_id = (SELECT id FROM public.departments WHERE code = 'RDI')
WHERE email = 'roads.manager@yourdomain.gov.in';

-- 3. Field Worker
UPDATE public.profiles
SET role = 'worker',
    department_id = (SELECT id FROM public.departments WHERE code = 'RDI')
WHERE email = 'vikram.worker@yourdomain.gov.in';

INSERT INTO public.workers (profile_id, department_id, designation, zone, phone, status)
SELECT id, department_id, 'Senior Road Supervisor', 'IT Corridor', '+91 97012 33445', 'available'
FROM public.profiles
WHERE email = 'vikram.worker@yourdomain.gov.in'
ON CONFLICT (profile_id) DO NOTHING;
```

---

## 4. Deploy Secure Edge Functions (Optional Gemini AI)

Never expose `GEMINI_API_KEY` in frontend env vars.

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase secrets set GEMINI_API_KEY=<your-gemini-key>
supabase secrets set ALLOWED_ORIGIN=https://your-production-domain.com
supabase functions deploy ai-analyze
supabase functions deploy ai-verify
```

*(Keep JWT verification enabled — the default in Supabase Edge Functions.)*

---

## 5. Configure `.env.local` (or Vercel Environment Variables)

```env
VITE_DATA_MODE=supabase
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-publishable-key>
VITE_ENABLE_EDGE_AI=true
```

To stay safely in local evaluation mode, omit these or set `VITE_DATA_MODE=demo`.

---

## 6. Post-Deployment Live Verification Checklist

Once connected to a real Supabase project, verify manually:
- [ ] Register a new citizen account → confirm `profiles.role = 'citizen'` in DB.
- [ ] Confirm unauthenticated & citizen REST queries to `/rest/v1/complaints` return **zero** other citizens' private rows (while `/rest/v1/public_complaints_view` returns only masked summary fields).
- [ ] Attempt to PATCH `status = 'resolved'` as a citizen → blocked by `enforce_citizen_complaint_update_guard` trigger.
- [ ] Upload a complaint photo → confirm object lives under `<user_id>/...` in private bucket `complaint-images` and loads via signed URL.
- [ ] Log in as Department Manager (`RDI`) → confirm Sanitation rows cannot be read or modified via UI or RPC.
- [ ] Open two browser tabs (Citizen + Admin) → submit a complaint and confirm Realtime updates appear without manual refresh.
- [ ] Test password recovery email delivery from `/login`.
