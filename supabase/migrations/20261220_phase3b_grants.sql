-- ==============================================================================
-- CivicPulse — Phase 3b: Least-Privilege Data API Grants (Supabase 2025/2026 Defaults)
-- File: supabase/migrations/20261220_phase3b_grants.sql
--
-- WHY THIS IS NEEDED:
--   New Supabase projects revoke automatic Data API GRANTs on `public` objects.
--   Without explicit GRANTs, even authenticated users receive HTTP 403 / PG 42501
--   ("permission denied for table ...").
--
-- SECURITY:
--   • `anon` receives ZERO access to sensitive tables, views, or private RPCs.
--   • `authenticated` receives ONLY the operations CivicPulse uses.
--   • Row Level Security (RLS) STILL strictly enforces ownership, role, and
--     department_id isolation on EVERY row.
--   • Strictly idempotent and non-destructive.
-- ==============================================================================

-- Schema usage
GRANT USAGE ON SCHEMA public TO authenticated;

-- Sequence used by trg_assign_complaint_number on citizen complaint INSERT
GRANT USAGE, SELECT ON SEQUENCE public.complaint_number_seq TO authenticated;

-- Least-privilege table grants for authenticated users (all gated by RLS!)
GRANT SELECT ON TABLE public.departments TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.departments TO authenticated; -- RLS: admin only

GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated; -- RLS: own/scoped; trigger blocks role & dept_id escalation

GRANT SELECT, INSERT, UPDATE ON TABLE public.workers TO authenticated; -- RLS: own / admin / same dept

GRANT SELECT, INSERT, UPDATE ON TABLE public.complaints TO authenticated; -- RLS: own / admin / same dept / assigned worker
GRANT SELECT ON public.public_complaints_view TO authenticated;

GRANT SELECT, INSERT ON TABLE public.complaint_images TO authenticated; -- RLS: scoped
GRANT SELECT, INSERT ON TABLE public.complaint_status_history TO authenticated; -- RLS: scoped
GRANT SELECT, INSERT ON TABLE public.complaint_assignments TO authenticated; -- RLS: authority / dept scoped
GRANT SELECT, INSERT, DELETE ON TABLE public.community_confirmations TO authenticated; -- RLS: own write/delete
GRANT SELECT, INSERT, UPDATE ON TABLE public.resolution_evidence TO authenticated; -- RLS: worker insert, authority update
GRANT SELECT, INSERT ON TABLE public.resolution_reviews TO authenticated; -- RLS: authority insert
GRANT SELECT, INSERT, UPDATE ON TABLE public.complaint_feedback TO authenticated; -- RLS: citizen owner
GRANT SELECT, UPDATE ON TABLE public.notifications TO authenticated; -- RLS: own user_id only
GRANT SELECT, INSERT ON TABLE public.complaint_comments TO authenticated; -- RLS: scoped + internal notes staff-only
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.civic_alerts TO authenticated; -- RLS: read active, admin write
GRANT SELECT, INSERT ON TABLE public.ai_analysis TO authenticated; -- RLS: read staff, insert auth
GRANT SELECT, INSERT ON TABLE public.audit_logs TO authenticated; -- RLS: read admin, insert own actor_id

-- Lock down SECURITY DEFINER RPCs: block PUBLIC & anon, allow authenticated only
REVOKE ALL ON FUNCTION public.assign_complaint_secure(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_complaint_secure(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.review_resolution_secure(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_resolution_secure(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_feedback_secure(UUID, INTEGER, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_feedback_secure(UUID, INTEGER, TEXT, BOOLEAN, TEXT) TO authenticated;

-- Ensure anon stays explicitly revoked from private tables and views
REVOKE ALL ON TABLE
  public.profiles,
  public.workers,
  public.complaints,
  public.complaint_images,
  public.complaint_status_history,
  public.complaint_assignments,
  public.community_confirmations,
  public.resolution_evidence,
  public.resolution_reviews,
  public.complaint_feedback,
  public.notifications,
  public.complaint_comments,
  public.civic_alerts,
  public.ai_analysis,
  public.audit_logs
FROM anon;
REVOKE ALL ON public.public_complaints_view FROM anon;

-- Force PostgREST to reload schema & privilege cache immediately
NOTIFY pgrst, 'reload schema';
