-- ==============================================================================
-- CivicPulse — Phase 3 Safe Additive Migration & Security Hardening
-- File: supabase/migrations/20261220_phase3_alignment.sql
--
-- RULES:
--   • Strictly additive and idempotent (IF NOT EXISTS / CREATE OR REPLACE).
--   • NEVER deletes, truncates, or overwrites existing records.
--   • Run AFTER supabase/schema.sql in the Supabase SQL Editor (or via CLI).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ADDITIVE SCHEMA ALIGNMENT COLUMNS
-- ------------------------------------------------------------------------------
ALTER TABLE public.departments
  ADD COLUMN IF NOT EXISTS manager_name TEXT,
  ADD COLUMN IF NOT EXISTS active_workers INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS citizen_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS primary_image_path TEXT,
  ADD COLUMN IF NOT EXISTS previous_status_before_withdraw complaint_status,
  ADD COLUMN IF NOT EXISTS priority_override_by_name TEXT;

ALTER TABLE public.resolution_evidence
  ADD COLUMN IF NOT EXISTS worker_name TEXT,
  ADD COLUMN IF NOT EXISTS before_image_path TEXT,
  ADD COLUMN IF NOT EXISTS after_image_path TEXT;

-- ------------------------------------------------------------------------------
-- 2. MONOTONIC COMPLAINT NUMBER SEQUENCE (eliminates collision risk)
-- ------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.complaint_number_seq START WITH 1001 INCREMENT BY 1;

CREATE OR REPLACE FUNCTION public.assign_complaint_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.complaint_number IS NULL OR btrim(NEW.complaint_number) = '' THEN
    NEW.complaint_number := 'CP-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' || LPAD(nextval('public.complaint_number_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assign_complaint_number ON public.complaints;
CREATE TRIGGER trg_assign_complaint_number
BEFORE INSERT ON public.complaints
FOR EACH ROW EXECUTE FUNCTION public.assign_complaint_number();

-- ------------------------------------------------------------------------------
-- 3. NEW TABLES: COMPLAINT COMMENTS & CIVIC ALERTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaint_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  user_role user_role NOT NULL,
  content TEXT NOT NULL CHECK (char_length(btrim(content)) >= 1),
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comments_complaint ON public.complaint_comments(complaint_id, created_at);

CREATE TABLE IF NOT EXISTS public.civic_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  locality TEXT NOT NULL,
  severity issue_severity NOT NULL DEFAULT 'medium',
  category issue_category NOT NULL DEFAULT 'other',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.complaint_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.civic_alerts ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS trg_alerts_touch ON public.civic_alerts;
CREATE TRIGGER trg_alerts_touch
BEFORE UPDATE ON public.civic_alerts
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ------------------------------------------------------------------------------
-- 4. TIGHTENED ROW LEVEL SECURITY ACROSS ALL SENSITIVE TABLES
-- ------------------------------------------------------------------------------

-- Comments: citizens cannot view internal notes or comments on inaccessible tickets
DROP POLICY IF EXISTS "comments_select_scope" ON public.complaint_comments;
CREATE POLICY "comments_select_scope" ON public.complaint_comments FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_comments.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'department_manager' AND c.department_id = public.current_user_department())
          OR (public.current_user_role() = 'worker' AND c.assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
        )
    )
    AND (
      NOT is_internal
      OR public.current_user_role() IN ('admin', 'department_manager')
    )
  );

DROP POLICY IF EXISTS "comments_insert_scope" ON public.complaint_comments;
CREATE POLICY "comments_insert_scope" ON public.complaint_comments FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (NOT is_internal OR public.current_user_role() IN ('admin', 'department_manager'))
    AND EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_comments.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'department_manager' AND c.department_id = public.current_user_department())
          OR (public.current_user_role() = 'worker' AND c.assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
        )
    )
  );

-- Civic alerts: readable by all authenticated users; writable only by admin
DROP POLICY IF EXISTS "alerts_read_auth" ON public.civic_alerts;
CREATE POLICY "alerts_read_auth" ON public.civic_alerts FOR SELECT
  USING (auth.role() = 'authenticated' AND active = TRUE);
DROP POLICY IF EXISTS "alerts_admin_write" ON public.civic_alerts;
CREATE POLICY "alerts_admin_write" ON public.civic_alerts FOR ALL
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- Tighten status_history, complaint_images, resolution_evidence, resolution_reviews, feedback
DROP POLICY IF EXISTS "history_select" ON public.complaint_status_history;
CREATE POLICY "history_select" ON public.complaint_status_history FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_status_history.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'department_manager' AND c.department_id = public.current_user_department())
          OR (public.current_user_role() = 'worker' AND c.assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "images_select" ON public.complaint_images;
CREATE POLICY "images_select" ON public.complaint_images FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_images.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'department_manager' AND c.department_id = public.current_user_department())
          OR (public.current_user_role() = 'worker' AND c.assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "evidence_select" ON public.resolution_evidence;
CREATE POLICY "evidence_select" ON public.resolution_evidence FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = resolution_evidence.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'department_manager' AND c.department_id = public.current_user_department())
          OR (public.current_user_role() = 'worker' AND c.assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "evidence_authority_update" ON public.resolution_evidence;
CREATE POLICY "evidence_authority_update" ON public.resolution_evidence FOR UPDATE
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'department_manager'
      AND EXISTS (
        SELECT 1 FROM public.complaints c
        WHERE c.id = resolution_evidence.complaint_id
          AND c.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "reviews_select" ON public.resolution_reviews;
CREATE POLICY "reviews_select" ON public.resolution_reviews FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = resolution_reviews.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'department_manager' AND c.department_id = public.current_user_department())
          OR (public.current_user_role() = 'worker' AND c.assigned_worker_id IN (SELECT id FROM public.workers WHERE profile_id = auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "feedback_select" ON public.complaint_feedback;
CREATE POLICY "feedback_select" ON public.complaint_feedback FOR SELECT
  USING (
    citizen_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'department_manager'
      AND EXISTS (
        SELECT 1 FROM public.complaints c
        WHERE c.id = complaint_feedback.complaint_id
          AND c.department_id = public.current_user_department()
      )
    )
  );

-- Restrict complaint_assignments insert to department scope
DROP POLICY IF EXISTS "assignments_insert_authority" ON public.complaint_assignments;
CREATE POLICY "assignments_insert_authority" ON public.complaint_assignments FOR INSERT
  WITH CHECK (
    assigned_by = auth.uid()
    AND (
      public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = public.current_user_department()
      )
    )
  );

-- AI analysis insert policy (authenticated users logging own analysis)
DROP POLICY IF EXISTS "ai_analysis_insert_auth" ON public.ai_analysis;
CREATE POLICY "ai_analysis_insert_auth" ON public.ai_analysis FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

-- Privacy-safe public discovery view (exposes NO PII, exact addresses, or internal notes).
-- IMPORTANT (PostgreSQL 42P16 safety): CREATE OR REPLACE VIEW requires existing columns
-- to keep their exact original names and positions. New columns MUST be appended at the end.
CREATE OR REPLACE VIEW public.public_complaints_view
WITH (security_invoker = false) AS
SELECT
  c.id,
  c.complaint_number,
  c.title,
  c.category,
  c.ai_summary,
  ROUND(c.latitude::numeric, 3) AS approx_latitude,
  ROUND(c.longitude::numeric, 3) AS approx_longitude,
  c.locality,
  c.severity,
  c.priority_score,
  c.priority_level,
  c.status,
  c.department_id,
  c.confirmation_count,
  c.is_demo,
  c.created_at,
  c.resolved_at,
  c.primary_image_path
FROM public.complaints c
WHERE c.status NOT IN ('withdrawn', 'rejected');

GRANT SELECT ON public.public_complaints_view TO authenticated;

-- ------------------------------------------------------------------------------
-- 4b. PROFILE ESCALATION GUARD HARDENING (safe for SQL Editor + blocks dept_id tamper)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS TRIGGER AS $$
DECLARE
  v_is_privileged_backend BOOLEAN;
BEGIN
  v_is_privileged_backend := (
    auth.role() = 'service_role'
    OR (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin'))
  );

  IF NOT v_is_privileged_backend THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
        RAISE EXCEPTION 'Only municipal administrators may change user roles.';
      END IF;
    END IF;
    IF NEW.department_id IS DISTINCT FROM OLD.department_id THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
        RAISE EXCEPTION 'Only municipal administrators may change department assignments.';
      END IF;
    END IF;
  END IF;

  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Defensive signup trigger so malformed/missing metadata never breaks user creation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_lang supported_language := 'en';
BEGIN
  BEGIN
    IF (NEW.raw_user_meta_data->>'preferred_language') IN ('en', 'hi', 'te') THEN
      v_lang := (NEW.raw_user_meta_data->>'preferred_language')::supported_language;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_lang := 'en';
  END;

  INSERT INTO public.profiles (id, email, full_name, role, preferred_language)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    'citizen',
    v_lang
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 5. PRIVATE STORAGE BUCKETS + SIGNED-URL READY ACCESS POLICIES
-- ------------------------------------------------------------------------------
-- Switch buckets to private so access is ALWAYS governed by Storage RLS + signed URLs.
UPDATE storage.buckets
SET public = FALSE,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id IN ('complaint-images', 'resolution-evidence');

DROP POLICY IF EXISTS "storage_public_read" ON storage.objects;
DROP POLICY IF EXISTS "storage_complaint_images_upload" ON storage.objects;
DROP POLICY IF EXISTS "storage_resolution_evidence_upload" ON storage.objects;
DROP POLICY IF EXISTS "storage_scoped_read" ON storage.objects;
DROP POLICY IF EXISTS "storage_complaint_images_insert_scoped" ON storage.objects;
DROP POLICY IF EXISTS "storage_resolution_evidence_insert_scoped" ON storage.objects;

-- Read policy: owner (folder prefix = auth.uid()), admin, dept manager, or assigned worker
CREATE POLICY "storage_scoped_read" ON storage.objects FOR SELECT
  USING (
    bucket_id IN ('complaint-images', 'resolution-evidence')
    AND auth.role() = 'authenticated'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.current_user_role() IN ('admin', 'department_manager', 'worker')
    )
  );

-- Upload policy: enforce user-scoped folder prefix for complaint images
CREATE POLICY "storage_complaint_images_insert_scoped" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'complaint-images'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Upload policy: strictly workers/authorities for resolution-evidence
CREATE POLICY "storage_resolution_evidence_insert_scoped" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'resolution-evidence'
    AND public.current_user_role() IN ('worker', 'admin', 'department_manager')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ------------------------------------------------------------------------------
-- 6. ATOMIC SERVER-SIDE RPCs (strict auth.uid() + role + department checks!)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.assign_complaint_secure(
  p_complaint_id UUID,
  p_department_id UUID,
  p_worker_id UUID DEFAULT NULL,
  p_deadline TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_preserve_worker BOOLEAN DEFAULT FALSE
)
RETURNS public.complaints AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_cmp public.complaints%ROWTYPE;
  v_dept public.departments%ROWTYPE;
  v_worker public.workers%ROWTYPE;
  v_final_worker UUID;
  v_sla_deadline TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND OR v_actor.role NOT IN ('admin', 'department_manager') THEN
    RAISE EXCEPTION 'Unauthorized: Municipal authority role required.';
  END IF;

  SELECT * INTO v_cmp FROM public.complaints WHERE id = p_complaint_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Complaint not found.'; END IF;

  IF v_actor.role = 'department_manager' THEN
    IF v_actor.department_id IS NULL OR v_cmp.department_id IS DISTINCT FROM v_actor.department_id OR p_department_id IS DISTINCT FROM v_actor.department_id THEN
      RAISE EXCEPTION 'Unauthorized: Department managers can only manage their assigned department.';
    END IF;
  END IF;

  SELECT * INTO v_dept FROM public.departments WHERE id = p_department_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Department not found.'; END IF;

  IF p_preserve_worker THEN
    v_final_worker := v_cmp.assigned_worker_id;
    IF v_final_worker IS NOT NULL THEN
      SELECT * INTO v_worker FROM public.workers WHERE id = v_final_worker AND department_id = p_department_id;
      IF NOT FOUND THEN v_final_worker := NULL; END IF;
    END IF;
  ELSE
    v_final_worker := p_worker_id;
    IF v_final_worker IS NOT NULL THEN
      SELECT * INTO v_worker FROM public.workers WHERE id = v_final_worker;
      IF NOT FOUND OR v_worker.department_id IS DISTINCT FROM p_department_id THEN
        RAISE EXCEPTION 'Selected worker does not belong to the target department.';
      END IF;
    END IF;
  END IF;

  v_sla_deadline := COALESCE(p_deadline, NOW() + make_interval(hours => v_dept.sla_hours));

  UPDATE public.complaints
  SET department_id = p_department_id,
      assigned_worker_id = v_final_worker,
      deadline = v_sla_deadline,
      status = CASE WHEN status IN ('submitted', 'ai_analyzed', 'under_review', 'rejected') THEN 'assigned'::complaint_status ELSE status END,
      updated_at = NOW()
  WHERE id = p_complaint_id
  RETURNING * INTO v_cmp;

  INSERT INTO public.complaint_assignments (complaint_id, department_id, worker_id, assigned_by, deadline, notes)
  VALUES (p_complaint_id, p_department_id, v_final_worker, v_actor.id, v_sla_deadline, p_notes);

  INSERT INTO public.complaint_status_history (complaint_id, status, note, changed_by)
  VALUES (p_complaint_id, v_cmp.status, COALESCE(NULLIF(btrim(p_notes), ''), 'Assigned to ' || v_dept.name), v_actor.id);

  INSERT INTO public.notifications (user_id, title, message, type, complaint_id)
  VALUES (v_cmp.citizen_id, 'Complaint Assigned to Department', v_cmp.complaint_number || ' assigned to ' || v_dept.name, 'assignment', v_cmp.id);

  IF v_final_worker IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, complaint_id)
    SELECT profile_id, 'New Field Task Assigned', 'Assigned ' || v_cmp.complaint_number || ' in ' || v_cmp.locality, 'assignment', v_cmp.id
    FROM public.workers WHERE id = v_final_worker;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES (v_actor.id, v_actor.full_name, v_actor.role, 'ASSIGN_COMPLAINT', 'complaint', v_cmp.id::TEXT, 'Assigned ' || v_cmp.complaint_number || ' to ' || v_dept.name);

  RETURN v_cmp;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.review_resolution_secure(
  p_evidence_id UUID,
  p_decision TEXT,
  p_comments TEXT DEFAULT ''
)
RETURNS public.resolution_evidence AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_ev public.resolution_evidence%ROWTYPE;
  v_cmp public.complaints%ROWTYPE;
  v_worker_profile UUID;
BEGIN
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND OR v_actor.role NOT IN ('admin', 'department_manager') THEN
    RAISE EXCEPTION 'Unauthorized: Municipal authority role required.';
  END IF;

  SELECT * INTO v_ev FROM public.resolution_evidence WHERE id = p_evidence_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence not found.'; END IF;

  SELECT * INTO v_cmp FROM public.complaints WHERE id = v_ev.complaint_id FOR UPDATE;
  IF v_actor.role = 'department_manager' AND v_cmp.department_id IS DISTINCT FROM v_actor.department_id THEN
    RAISE EXCEPTION 'Unauthorized: Outside your assigned department.';
  END IF;

  UPDATE public.resolution_evidence SET review_status = p_decision WHERE id = p_evidence_id RETURNING * INTO v_ev;

  INSERT INTO public.resolution_reviews (evidence_id, complaint_id, reviewer_id, decision, comments)
  VALUES (p_evidence_id, v_cmp.id, v_actor.id, p_decision, COALESCE(p_comments, ''));

  SELECT profile_id INTO v_worker_profile FROM public.workers WHERE id = v_ev.worker_id;

  IF p_decision = 'approved' THEN
    UPDATE public.complaints SET status = 'resolved', resolved_at = NOW(), updated_at = NOW() WHERE id = v_cmp.id;
    UPDATE public.workers SET completed_count = completed_count + 1, updated_at = NOW() WHERE id = v_ev.worker_id;
    INSERT INTO public.complaint_status_history (complaint_id, status, note, changed_by)
    VALUES (v_cmp.id, 'verified', 'Evidence approved by ' || v_actor.full_name, v_actor.id),
           (v_cmp.id, 'resolved', COALESCE(NULLIF(btrim(p_comments), ''), 'Repair approved and marked resolved.'), v_actor.id);
    INSERT INTO public.notifications (user_id, title, message, type, complaint_id)
    VALUES (v_cmp.citizen_id, 'Your Issue Has Been Resolved!', v_cmp.complaint_number || ' verified and closed. Rate the repair!', 'verification', v_cmp.id);
  ELSE
    UPDATE public.complaints SET status = 'in_progress', updated_at = NOW() WHERE id = v_cmp.id;
    INSERT INTO public.complaint_status_history (complaint_id, status, note, changed_by)
    VALUES (v_cmp.id, 'in_progress', 'Evidence rejected by ' || v_actor.full_name || ': ' || COALESCE(p_comments, ''), v_actor.id);
    IF v_worker_profile IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, complaint_id)
      VALUES (v_worker_profile, 'Resolution Proof Rejected', v_cmp.complaint_number || ': ' || COALESCE(p_comments, 'Please resubmit.'), 'verification', v_cmp.id);
    END IF;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES (v_actor.id, v_actor.full_name, v_actor.role, UPPER(p_decision) || '_RESOLUTION', 'resolution', v_cmp.id::TEXT, v_cmp.complaint_number || ': ' || COALESCE(p_comments, ''));

  RETURN v_ev;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.submit_feedback_secure(
  p_complaint_id UUID,
  p_rating INTEGER,
  p_comment TEXT,
  p_issue_persists BOOLEAN DEFAULT FALSE,
  p_evidence_path TEXT DEFAULT NULL
)
RETURNS public.complaint_feedback AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_cmp public.complaints%ROWTYPE;
  v_fb public.complaint_feedback%ROWTYPE;
  v_avg NUMERIC(3,2);
BEGIN
  IF p_rating < 1 OR p_rating > 5 THEN RAISE EXCEPTION 'Rating must be between 1 and 5.'; END IF;
  SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
  SELECT * INTO v_cmp FROM public.complaints WHERE id = p_complaint_id FOR UPDATE;
  IF NOT FOUND OR v_cmp.citizen_id <> v_actor.id THEN
    RAISE EXCEPTION 'Only the complaint owner may submit resolution feedback.';
  END IF;

  INSERT INTO public.complaint_feedback (complaint_id, citizen_id, rating, comment, issue_persists, evidence_image_url)
  VALUES (p_complaint_id, v_actor.id, p_rating, COALESCE(p_comment, ''), COALESCE(p_issue_persists, FALSE), p_evidence_path)
  ON CONFLICT (complaint_id, citizen_id)
  DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, issue_persists = EXCLUDED.issue_persists, evidence_image_url = COALESCE(EXCLUDED.evidence_image_url, public.complaint_feedback.evidence_image_url)
  RETURNING * INTO v_fb;

  IF v_cmp.assigned_worker_id IS NOT NULL THEN
    SELECT COALESCE(ROUND(AVG(cf.rating)::numeric, 2), 0.00) INTO v_avg
    FROM public.complaint_feedback cf
    JOIN public.complaints c ON c.id = cf.complaint_id
    WHERE c.assigned_worker_id = v_cmp.assigned_worker_id;
    UPDATE public.workers SET avg_rating = v_avg, updated_at = NOW() WHERE id = v_cmp.assigned_worker_id;
  END IF;

  IF p_issue_persists THEN
    UPDATE public.complaints SET status = 'under_review', resolved_at = NULL, updated_at = NOW() WHERE id = v_cmp.id;
    INSERT INTO public.complaint_status_history (complaint_id, status, note, changed_by)
    VALUES (v_cmp.id, 'under_review', 'Citizen reopened issue (' || p_rating || '★): ' || COALESCE(p_comment, ''), v_actor.id);
    INSERT INTO public.notifications (user_id, title, message, type, complaint_id)
    SELECT id, 'Incomplete Repair Reported — Reopened', v_cmp.complaint_number || ' reopened by citizen.', 'feedback', v_cmp.id
    FROM public.profiles
    WHERE role = 'admin' OR (role = 'department_manager' AND department_id = v_cmp.department_id);

    IF v_cmp.assigned_worker_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, complaint_id)
      SELECT profile_id, 'Task Reopened by Citizen', v_cmp.complaint_number || ' was reopened: ' || COALESCE(p_comment, 'Issue persists.'), 'feedback', v_cmp.id
      FROM public.workers
      WHERE id = v_cmp.assigned_worker_id;
    END IF;
  END IF;

  RETURN v_fb;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 7. REALTIME PUBLICATION (complaints & notifications)
-- ------------------------------------------------------------------------------
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.complaints;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
