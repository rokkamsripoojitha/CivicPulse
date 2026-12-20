-- ==============================================================================
-- CivicPulse — Production PostgreSQL Schema for Supabase
-- Includes: 14 core relational tables, indexes, triggers, views,
--           Row Level Security (RLS) policies, and Storage bucket setup.
-- ==============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- ENUMS
-- ------------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('citizen', 'admin', 'department_manager', 'worker');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE issue_category AS ENUM (
    'garbage', 'pothole', 'streetlight', 'water_leakage', 'drainage', 'infrastructure', 'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE issue_severity AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE complaint_status AS ENUM (
    'submitted', 'ai_analyzed', 'under_review', 'assigned', 'in_progress',
    'resolution_submitted', 'verified', 'resolved', 'rejected', 'withdrawn'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE supported_language AS ENUM ('en', 'hi', 'te');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ------------------------------------------------------------------------------
-- 1. DEPARTMENTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  categories issue_category[] NOT NULL DEFAULT '{}',
  manager_id UUID,
  sla_hours INTEGER NOT NULL DEFAULT 72 CHECK (sla_hours > 0),
  contact_email TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4F46E5',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 2. PROFILES (extends auth.users)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  -- SECURITY: Self-registration ALWAYS assigns 'citizen'. Authority roles require admin provisioning.
  role user_role NOT NULL DEFAULT 'citizen',
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  preferred_language supported_language NOT NULL DEFAULT 'en',
  locality TEXT,
  avatar_url TEXT,
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  nearby_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.departments
  ADD CONSTRAINT fk_departments_manager
  FOREIGN KEY (manager_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- ------------------------------------------------------------------------------
-- 3. WORKERS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  designation TEXT NOT NULL,
  zone TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'busy', 'off_duty')),
  completed_count INTEGER NOT NULL DEFAULT 0,
  avg_rating NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 4. COMPLAINTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_number TEXT NOT NULL UNIQUE,
  citizen_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) >= 5 AND char_length(title) <= 140),
  category issue_category NOT NULL,
  description TEXT NOT NULL CHECK (char_length(description) >= 10),
  original_language supported_language NOT NULL DEFAULT 'en',
  translated_description_en TEXT,
  ai_summary TEXT,
  latitude NUMERIC(10,7) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude NUMERIC(10,7) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  address TEXT NOT NULL,
  locality TEXT NOT NULL,
  landmark TEXT,
  severity issue_severity NOT NULL DEFAULT 'medium',
  priority_score INTEGER NOT NULL DEFAULT 50 CHECK (priority_score BETWEEN 0 AND 100),
  priority_level issue_severity NOT NULL DEFAULT 'medium',
  priority_reason TEXT NOT NULL DEFAULT '',
  priority_factors JSONB NOT NULL DEFAULT '[]'::jsonb,
  priority_override_reason TEXT,
  priority_overridden_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status complaint_status NOT NULL DEFAULT 'submitted',
  rejection_reason TEXT,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  assigned_worker_id UUID REFERENCES public.workers(id) ON DELETE SET NULL,
  deadline TIMESTAMPTZ,
  confirmation_count INTEGER NOT NULL DEFAULT 0,
  affected_estimate INTEGER NOT NULL DEFAULT 10,
  ai_confidence NUMERIC(4,3),
  ai_provider TEXT NOT NULL DEFAULT 'local_fallback' CHECK (ai_provider IN ('gemini_edge', 'local_fallback', 'manual')),
  is_duplicate_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  duplicate_of_id UUID REFERENCES public.complaints(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_complaints_status ON public.complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_category ON public.complaints(category);
CREATE INDEX IF NOT EXISTS idx_complaints_locality ON public.complaints(locality);
CREATE INDEX IF NOT EXISTS idx_complaints_department ON public.complaints(department_id);
CREATE INDEX IF NOT EXISTS idx_complaints_worker ON public.complaints(assigned_worker_id);
CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON public.complaints(citizen_id);
CREATE INDEX IF NOT EXISTS idx_complaints_priority ON public.complaints(priority_score DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_geo ON public.complaints(latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_complaints_created_at ON public.complaints(created_at DESC);

-- ------------------------------------------------------------------------------
-- 5. COMPLAINT IMAGES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaint_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  image_type TEXT NOT NULL DEFAULT 'initial' CHECK (image_type IN ('initial', 'evidence', 'reopen')),
  mime_type TEXT,
  file_size_bytes INTEGER,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 6. COMPLAINT STATUS HISTORY
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaint_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  status complaint_status NOT NULL,
  note TEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_history_complaint ON public.complaint_status_history(complaint_id, created_at);

-- ------------------------------------------------------------------------------
-- 7. COMPLAINT ASSIGNMENTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaint_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  worker_id UUID REFERENCES public.workers(id) ON DELETE SET NULL,
  assigned_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  deadline TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 8. COMMUNITY CONFIRMATIONS (anti-duplicate unique constraint!)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (complaint_id, user_id)
);

-- Automatically update complaint.confirmation_count
CREATE OR REPLACE FUNCTION public.update_confirmation_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.complaints SET confirmation_count = confirmation_count + 1, updated_at = NOW() WHERE id = NEW.complaint_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.complaints SET confirmation_count = GREATEST(confirmation_count - 1, 0), updated_at = NOW() WHERE id = OLD.complaint_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_confirmation_count ON public.community_confirmations;
CREATE TRIGGER trg_confirmation_count
AFTER INSERT OR DELETE ON public.community_confirmations
FOR EACH ROW EXECUTE FUNCTION public.update_confirmation_count();

-- ------------------------------------------------------------------------------
-- 9. RESOLUTION EVIDENCE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.resolution_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  worker_id UUID NOT NULL REFERENCES public.workers(id) ON DELETE CASCADE,
  before_image_url TEXT NOT NULL,
  after_image_url TEXT NOT NULL,
  worker_notes TEXT NOT NULL DEFAULT '',
  ai_assessment_status TEXT NOT NULL DEFAULT 'uncertain_manual_review'
    CHECK (ai_assessment_status IN ('likely_improved', 'uncertain_manual_review', 'issue_persists', 'unrelated_image')),
  ai_confidence NUMERIC(4,3),
  ai_summary TEXT,
  ai_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_provider TEXT NOT NULL DEFAULT 'local_fallback' CHECK (ai_provider IN ('gemini_edge', 'local_fallback')),
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 10. RESOLUTION REVIEWS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.resolution_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES public.resolution_evidence(id) ON DELETE CASCADE,
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  comments TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 11. COMPLAINT FEEDBACK
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaint_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  citizen_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  issue_persists BOOLEAN NOT NULL DEFAULT FALSE,
  evidence_image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (complaint_id, citizen_id)
);

-- ------------------------------------------------------------------------------
-- 12. NOTIFICATIONS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('status', 'alert', 'assignment', 'community', 'verification', 'feedback')),
  complaint_id UUID REFERENCES public.complaints(id) ON DELETE CASCADE,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, read, created_at DESC);

-- ------------------------------------------------------------------------------
-- 13. AI ANALYSIS LOGS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID REFERENCES public.complaints(id) ON DELETE CASCADE,
  analysis_type TEXT NOT NULL CHECK (analysis_type IN ('image_detection', 'duplicate_check', 'priority_score', 'summary', 'resolution_verify')),
  provider TEXT NOT NULL CHECK (provider IN ('gemini_edge', 'local_fallback')),
  input_summary TEXT NOT NULL,
  output_json JSONB NOT NULL,
  confidence NUMERIC(4,3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 14. AUDIT LOGS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role user_role NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- ------------------------------------------------------------------------------
-- SECURITY HELPER: Prevent self-role escalation on profiles
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
      RAISE EXCEPTION 'Only municipal administrators may change user roles.';
    END IF;
  END IF;
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_role_self_escalation();

-- Auto-create citizen profile on auth.users signup (never allows authority self-assign)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lang public.supported_language := 'en'::public.supported_language;
  v_full_name TEXT;
  v_phone TEXT;
  v_locality TEXT;
BEGIN
  BEGIN
    IF (NEW.raw_user_meta_data->>'preferred_language') IN ('en', 'hi', 'te') THEN
      v_lang := (NEW.raw_user_meta_data->>'preferred_language')::public.supported_language;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_lang := 'en'::public.supported_language;
  END;

  v_full_name := COALESCE(
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(pg_catalog.split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Citizen'
  );
  v_phone := NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'phone'), '');
  v_locality := NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'locality'), '');

  INSERT INTO public.profiles (id, email, full_name, phone, locality, role, department_id, preferred_language)
  VALUES (
    NEW.id,
    NEW.email,
    v_full_name,
    v_phone,
    v_locality,
    'citizen'::public.user_role,
    NULL,
    v_lang
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- PUBLIC PRIVACY-SAFE VIEW (strips citizen PII & exact personal home addresses)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_complaints_view AS
SELECT
  id,
  complaint_number,
  title,
  category,
  ai_summary,
  ROUND(latitude::numeric, 3) AS approx_latitude,
  ROUND(longitude::numeric, 3) AS approx_longitude,
  locality,
  severity,
  priority_score,
  priority_level,
  status,
  department_id,
  confirmation_count,
  is_demo,
  created_at,
  resolved_at
FROM public.complaints
WHERE status NOT IN ('withdrawn', 'rejected');

-- ------------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS)
-- ------------------------------------------------------------------------------
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resolution_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resolution_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_analysis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to fetch caller role safely
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.current_user_department()
RETURNS UUID AS $$
  SELECT department_id FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Departments: readable by all authenticated, writable only by admin
CREATE POLICY "departments_read_all" ON public.departments FOR SELECT USING (TRUE);
CREATE POLICY "departments_admin_write" ON public.departments FOR ALL
  USING (public.current_user_role() = 'admin');

-- Profiles: users read/update own; admins read all; department managers see own dept only
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'department_manager' AND department_id = public.current_user_department())
  );
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Workers: readable by authorities within scope; worker sees self
DROP POLICY IF EXISTS "workers_select_scope" ON public.workers;
CREATE POLICY "workers_select_scope" ON public.workers FOR SELECT
  USING (
    profile_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'department_manager' AND department_id = public.current_user_department())
  );
DROP POLICY IF EXISTS "workers_admin_manage" ON public.workers;
CREATE POLICY "workers_admin_manage" ON public.workers FOR ALL
  USING (
    public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'department_manager' AND department_id = public.current_user_department())
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'department_manager' AND department_id = public.current_user_department())
  );

-- Complaints: strict scoped access on base table (NO public PII leak!)
-- Public anonymous/citizen discovery MUST query public.public_complaints_view instead.
DROP POLICY IF EXISTS "complaints_select_scope" ON public.complaints;
CREATE POLICY "complaints_select_scope" ON public.complaints FOR SELECT
  USING (
    citizen_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'department_manager' AND department_id = public.current_user_department())
    OR (public.current_user_role() = 'worker' AND assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
  );

-- Prevent citizens from mutating official workflow fields directly via REST API
CREATE OR REPLACE FUNCTION public.enforce_citizen_complaint_update_guard()
RETURNS TRIGGER AS $$
BEGIN
  IF public.current_user_role() = 'citizen' THEN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'withdrawn' THEN
      RAISE EXCEPTION 'Citizens cannot change official complaint status.';
    END IF;
    IF NEW.priority_score IS DISTINCT FROM OLD.priority_score
       OR NEW.priority_level IS DISTINCT FROM OLD.priority_level
       OR NEW.department_id IS DISTINCT FROM OLD.department_id
       OR NEW.assigned_worker_id IS DISTINCT FROM OLD.assigned_worker_id THEN
      RAISE EXCEPTION 'Citizens cannot modify official priority or assignment fields.';
    END IF;
  END IF;
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_citizen_complaint_guard ON public.complaints;
CREATE TRIGGER trg_citizen_complaint_guard
BEFORE UPDATE ON public.complaints
FOR EACH ROW EXECUTE FUNCTION public.enforce_citizen_complaint_update_guard();

-- Auto-update timestamps on departments & workers
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_departments_touch ON public.departments;
CREATE TRIGGER trg_departments_touch BEFORE UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_workers_touch ON public.workers;
CREATE TRIGGER trg_workers_touch BEFORE UPDATE ON public.workers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "complaints_citizen_insert" ON public.complaints FOR INSERT
  WITH CHECK (citizen_id = auth.uid());

CREATE POLICY "complaints_update_scope" ON public.complaints FOR UPDATE
  USING (
    (citizen_id = auth.uid() AND status IN ('submitted', 'ai_analyzed', 'under_review'))
    OR public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'department_manager' AND department_id = public.current_user_department())
    OR (public.current_user_role() = 'worker' AND assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
  );

-- Community confirmations: authenticated users can confirm once per complaint
CREATE POLICY "confirmations_read" ON public.community_confirmations FOR SELECT USING (TRUE);
CREATE POLICY "confirmations_insert_own" ON public.community_confirmations FOR INSERT
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "confirmations_delete_own" ON public.community_confirmations FOR DELETE
  USING (user_id = auth.uid());

-- Complaint images
CREATE POLICY "images_select" ON public.complaint_images FOR SELECT USING (TRUE);
CREATE POLICY "images_insert_own" ON public.complaint_images FOR INSERT
  WITH CHECK (uploaded_by = auth.uid());

-- Status history
CREATE POLICY "history_select" ON public.complaint_status_history FOR SELECT USING (TRUE);
CREATE POLICY "history_insert_auth" ON public.complaint_status_history FOR INSERT
  WITH CHECK (changed_by = auth.uid());

-- Assignments: authority only
CREATE POLICY "assignments_select_auth" ON public.complaint_assignments FOR SELECT
  USING (public.current_user_role() IN ('admin', 'department_manager', 'worker'));
CREATE POLICY "assignments_insert_authority" ON public.complaint_assignments FOR INSERT
  WITH CHECK (public.current_user_role() IN ('admin', 'department_manager'));

-- Resolution evidence: workers upload, authorities review
CREATE POLICY "evidence_select" ON public.resolution_evidence FOR SELECT USING (TRUE);
CREATE POLICY "evidence_worker_insert" ON public.resolution_evidence FOR INSERT
  WITH CHECK (worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()));
CREATE POLICY "evidence_authority_update" ON public.resolution_evidence FOR UPDATE
  USING (public.current_user_role() IN ('admin', 'department_manager'));

-- Resolution reviews: authorities only write
CREATE POLICY "reviews_select" ON public.resolution_reviews FOR SELECT USING (TRUE);
CREATE POLICY "reviews_authority_insert" ON public.resolution_reviews FOR INSERT
  WITH CHECK (public.current_user_role() IN ('admin', 'department_manager'));

-- Feedback: citizen writes own
CREATE POLICY "feedback_select" ON public.complaint_feedback FOR SELECT USING (TRUE);
CREATE POLICY "feedback_insert_own" ON public.complaint_feedback FOR INSERT
  WITH CHECK (citizen_id = auth.uid());

-- Notifications: private to recipient
CREATE POLICY "notifications_own" ON public.notifications FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- AI Analysis & Audit logs: admin / manager read
CREATE POLICY "ai_analysis_read" ON public.ai_analysis FOR SELECT
  USING (public.current_user_role() IN ('admin', 'department_manager'));
-- AI Analysis & Audit logs: admin reads all; managers read scoped
DROP POLICY IF EXISTS "audit_logs_admin_read" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_read" ON public.audit_logs FOR SELECT
  USING (public.current_user_role() = 'admin');
CREATE POLICY "audit_logs_service_insert" ON public.audit_logs FOR INSERT
  WITH CHECK (actor_id = auth.uid());

-- ------------------------------------------------------------------------------
-- STORAGE BUCKETS (Images with MIME + 5MB size limit)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('complaint-images', 'complaint-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('resolution-evidence', 'resolution-evidence', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storage_public_read" ON storage.objects;
CREATE POLICY "storage_public_read" ON storage.objects FOR SELECT
  USING (bucket_id IN ('complaint-images', 'resolution-evidence'));

-- Storage upload scope: citizens may upload complaint-images; only workers/authorities upload resolution-evidence
DROP POLICY IF EXISTS "storage_auth_upload" ON storage.objects;
CREATE POLICY "storage_complaint_images_upload" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'complaint-images' AND auth.role() = 'authenticated');
CREATE POLICY "storage_resolution_evidence_upload" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'resolution-evidence'
    AND public.current_user_role() IN ('worker', 'admin', 'department_manager')
  );
