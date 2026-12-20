-- ==============================================================================
-- CivicPulse — Phase 3d: Atomic Initial Complaint Status History Trigger
-- File: supabase/migrations/20261220_phase3d_initial_status_history.sql
--
-- PURPOSE:
--   Ensures every NEW complaint inserted into public.complaints atomically
--   receives its initial status-history milestone(s) inside the SAME transaction:
--     • Always inserts 'submitted' (at NEW.created_at).
--     • If NEW.status <> 'submitted' (e.g., 'ai_analyzed'), also inserts that
--       initial post-analysis status (at NEW.created_at + 1 microsecond so
--       timeline ordering is deterministic).
--
-- SAFETY:
--   • Strictly additive and idempotent (CREATE OR REPLACE + DROP TRIGGER IF EXISTS).
--   • Does NOT backfill or modify existing complaints (such as CP-2026-1001).
--   • Duplicate-proof via NOT EXISTS guards on (complaint_id, status).
--   • Pins `SET search_path = ''` and fully qualifies all types and tables.
--   • Keeps all RLS policies enabled and unchanged.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.record_initial_complaint_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ai_note TEXT;
BEGIN
  -- 1. Always record initial 'submitted' milestone once
  INSERT INTO public.complaint_status_history (
    complaint_id,
    status,
    note,
    changed_by,
    created_at
  )
  SELECT
    NEW.id,
    'submitted'::public.complaint_status,
    'Complaint submitted by citizen.',
    NEW.citizen_id,
    NEW.created_at
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.complaint_status_history h
    WHERE h.complaint_id = NEW.id
      AND h.status = 'submitted'::public.complaint_status
  );

  -- 2. Record initial analyzed/assigned status if distinct from 'submitted'
  IF NEW.status IS DISTINCT FROM 'submitted'::public.complaint_status THEN
    v_ai_note := CASE NEW.status
      WHEN 'ai_analyzed'::public.complaint_status THEN
        CASE NEW.ai_provider
          WHEN 'gemini_edge' THEN 'Analyzed by Gemini AI edge service (advisory).'
          WHEN 'local_fallback' THEN 'Analyzed by local fallback AI engine (advisory).'
          ELSE 'Initial manual classification recorded.'
        END
      ELSE
        'Initial status recorded: ' || NEW.status::TEXT
    END;

    INSERT INTO public.complaint_status_history (
      complaint_id,
      status,
      note,
      changed_by,
      created_at
    )
    SELECT
      NEW.id,
      NEW.status,
      v_ai_note,
      NEW.citizen_id,
      NEW.created_at + INTERVAL '1 microsecond'
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.complaint_status_history h
      WHERE h.complaint_id = NEW.id
        AND h.status = NEW.status
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_record_initial_complaint_status ON public.complaints;
CREATE TRIGGER trg_record_initial_complaint_status
AFTER INSERT ON public.complaints
FOR EACH ROW EXECUTE FUNCTION public.record_initial_complaint_status();

-- Least-privilege hygiene: trigger functions should not be directly callable by client roles
REVOKE ALL ON FUNCTION public.record_initial_complaint_status() FROM PUBLIC, anon, authenticated;
