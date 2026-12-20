-- ==============================================================================
-- CivicPulse — Phase 4: Comprehensive RLS, Storage & SECURITY DEFINER Hardening
-- File: supabase/migrations/20261220_phase4_security_hardening.sql
--
-- PURPOSE:
--   1. Tighten history_insert_auth (verify complaint ownership/role/department).
--   2. Tighten ai_analysis_insert_auth (scope inserts to accessible complaints).
--   3. Tighten storage_scoped_read (scope department_manager to own dept &
--      worker to assigned complaints, instead of broad cross-dept read).
--   4. Pin `SET search_path = ''` on remaining SECURITY DEFINER helper functions.
--   5. Automatically save `previous_status_before_withdraw` on citizen withdrawal
--      and add atomic `public.restore_complaint_secure(UUID)` RPC so citizens can
--      safely undo withdrawals without weakening status update guards.
--   6. Revoke default EXECUTE from PUBLIC/anon on privileged helper functions.
--
-- SAFETY:
--   • Strictly additive and idempotent.
--   • Does NOT delete, truncate, or modify any existing production records.
--   • Does NOT backfill CP-2026-1001.
--   • Keeps RLS enabled on EVERY table.
-- ==============================================================================

-- 1. Pin search_path = '' on core SECURITY DEFINER helpers
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_department()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT department_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.update_confirmation_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.complaints
    SET confirmation_count = confirmation_count + 1, updated_at = pg_catalog.now()
    WHERE id = NEW.complaint_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.complaints
    SET confirmation_count = GREATEST(confirmation_count - 1, 0), updated_at = pg_catalog.now()
    WHERE id = OLD.complaint_id;
  END IF;
  RETURN NULL;
END;
$$;

-- 2. Harden citizen update guard & automatically capture previous_status_before_withdraw
CREATE OR REPLACE FUNCTION public.enforce_citizen_complaint_update_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.current_user_role() = 'citizen'::public.user_role THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'withdrawn'::public.complaint_status
         AND OLD.status IN ('submitted'::public.complaint_status, 'ai_analyzed'::public.complaint_status, 'under_review'::public.complaint_status) THEN
        NEW.previous_status_before_withdraw := OLD.status;
      ELSIF OLD.status = 'withdrawn'::public.complaint_status
            AND NEW.status = COALESCE(OLD.previous_status_before_withdraw, 'under_review'::public.complaint_status)
            AND pg_catalog.current_setting('civicpulse.allow_restore', true) = 'on' THEN
        -- Permitted strictly inside atomic restore_complaint_secure() RPC
        NULL;
      ELSE
        RAISE EXCEPTION 'Citizens cannot change official complaint status.';
      END IF;
    END IF;
    IF NEW.priority_score IS DISTINCT FROM OLD.priority_score
       OR NEW.priority_level IS DISTINCT FROM OLD.priority_level
       OR NEW.department_id IS DISTINCT FROM OLD.department_id
       OR NEW.assigned_worker_id IS DISTINCT FROM OLD.assigned_worker_id THEN
      RAISE EXCEPTION 'Citizens cannot modify official priority or assignment fields.';
    END IF;
  END IF;
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

-- 3. Atomic RPC for citizen undo-withdrawal (restores exact previous status safely)
CREATE OR REPLACE FUNCTION public.restore_complaint_secure(p_complaint_id UUID)
RETURNS public.complaints
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cmp public.complaints%ROWTYPE;
  v_restore_status public.complaint_status;
BEGIN
  SELECT * INTO v_cmp FROM public.complaints WHERE id = p_complaint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Complaint not found.';
  END IF;
  IF v_cmp.citizen_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Only the complaint owner may restore a withdrawn complaint.';
  END IF;
  IF v_cmp.status IS DISTINCT FROM 'withdrawn'::public.complaint_status THEN
    RAISE EXCEPTION 'Only withdrawn complaints can be restored.';
  END IF;

  v_restore_status := COALESCE(v_cmp.previous_status_before_withdraw, 'under_review'::public.complaint_status);

  PERFORM pg_catalog.set_config('civicpulse.allow_restore', 'on', true);

  UPDATE public.complaints
  SET status = v_restore_status,
      previous_status_before_withdraw = NULL,
      updated_at = pg_catalog.now()
  WHERE id = p_complaint_id
  RETURNING * INTO v_cmp;

  INSERT INTO public.complaint_status_history (complaint_id, status, note, changed_by)
  VALUES (p_complaint_id, v_restore_status, 'Complaint restored by citizen.', auth.uid());

  RETURN v_cmp;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_complaint_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_complaint_secure(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.update_confirmation_count() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_citizen_complaint_update_guard() FROM PUBLIC, anon, authenticated;

-- 4. Tighten complaint_status_history INSERT policy (closes cross-complaint insert gap)
DROP POLICY IF EXISTS "history_insert_auth" ON public.complaint_status_history;
CREATE POLICY "history_insert_auth" ON public.complaint_status_history FOR INSERT
  WITH CHECK (
    changed_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_status_history.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR public.current_user_role() = 'admin'::public.user_role
          OR (
            public.current_user_role() = 'department_manager'::public.user_role
            AND c.department_id = public.current_user_department()
          )
          OR (
            public.current_user_role() = 'worker'::public.user_role
            AND c.assigned_worker_id IN (
              SELECT w.id FROM public.workers w WHERE w.profile_id = auth.uid()
            )
          )
        )
    )
  );

-- 5. Tighten ai_analysis INSERT policy (scope non-null complaint_id to accessible complaints)
DROP POLICY IF EXISTS "ai_analysis_insert_auth" ON public.ai_analysis;
CREATE POLICY "ai_analysis_insert_auth" ON public.ai_analysis FOR INSERT
  WITH CHECK (
    auth.role() = 'authenticated'
    AND (
      complaint_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.complaints c
        WHERE c.id = ai_analysis.complaint_id
          AND (
            c.citizen_id = auth.uid()
            OR public.current_user_role() = 'admin'::public.user_role
            OR (
              public.current_user_role() = 'department_manager'::public.user_role
              AND c.department_id = public.current_user_department()
            )
            OR (
              public.current_user_role() = 'worker'::public.user_role
              AND c.assigned_worker_id IN (
                SELECT w.id FROM public.workers w WHERE w.profile_id = auth.uid()
              )
            )
          )
      )
    )
  );

-- 6. Tighten Storage SELECT policy (department & worker scoped — no cross-dept image reads!)
DROP POLICY IF EXISTS "storage_scoped_read" ON storage.objects;
CREATE POLICY "storage_scoped_read" ON storage.objects FOR SELECT
  USING (
    bucket_id IN ('complaint-images', 'resolution-evidence')
    AND auth.role() = 'authenticated'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.current_user_role() = 'admin'::public.user_role
      OR (
        public.current_user_role() = 'citizen'::public.user_role
        AND EXISTS (
          SELECT 1 FROM public.resolution_evidence re
          JOIN public.complaints c ON c.id = re.complaint_id
          WHERE c.citizen_id = auth.uid()
            AND (re.before_image_path = storage.objects.name OR re.after_image_path = storage.objects.name)
        )
      )
      OR (
        public.current_user_role() = 'department_manager'::public.user_role
        AND (
          EXISTS (
            SELECT 1 FROM public.complaints c
            WHERE c.department_id = public.current_user_department()
              AND c.primary_image_path = storage.objects.name
          )
          OR EXISTS (
            SELECT 1 FROM public.resolution_evidence re
            JOIN public.complaints c ON c.id = re.complaint_id
            WHERE c.department_id = public.current_user_department()
              AND (re.before_image_path = storage.objects.name OR re.after_image_path = storage.objects.name)
          )
        )
      )
      OR (
        public.current_user_role() = 'worker'::public.user_role
        AND (
          EXISTS (
            SELECT 1 FROM public.complaints c
            JOIN public.workers w ON w.id = c.assigned_worker_id
            WHERE w.profile_id = auth.uid()
              AND c.primary_image_path = storage.objects.name
          )
          OR EXISTS (
            SELECT 1 FROM public.resolution_evidence re
            JOIN public.complaints c ON c.id = re.complaint_id
            JOIN public.workers w ON w.id = c.assigned_worker_id
            WHERE w.profile_id = auth.uid()
              AND (re.before_image_path = storage.objects.name OR re.after_image_path = storage.objects.name)
          )
        )
      )
    )
  );

-- 7. Reload PostgREST schema cache cleanly
NOTIFY pgrst, 'reload schema';
