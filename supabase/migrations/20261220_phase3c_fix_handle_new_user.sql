-- ==============================================================================
-- CivicPulse — Phase 3c: Fix "Database error saving new user" in handle_new_user()
-- File: supabase/migrations/20261220_phase3c_fix_handle_new_user.sql
--
-- ROOT CAUSE:
--   When Supabase Auth (GoTrue / supabase_auth_admin) inserts into auth.users,
--   the active search_path does NOT include `public`. The previous
--   handle_new_user() omitted `SET search_path` and used the unqualified type
--   `supported_language` inside its DECLARE block (outside BEGIN...EXCEPTION),
--   causing PostgreSQL error 42704 ("type supported_language does not exist")
--   and surfacing to users as "Database error saving new user".
--
-- FIX:
--   1. Pin `SET search_path = ''` (Supabase security & reliability standard).
--   2. Fully schema-qualify all types, tables, and functions
--      (`public.supported_language`, `public.user_role`, `public.profiles`,
--       `pg_catalog.btrim`, `pg_catalog.split_part`).
--   3. Persist optional `phone` and `locality` from signup metadata directly
--      in the trigger so they are never lost when email confirmation is enabled.
--   4. SECURITY: Always hardcode `role = 'citizen'::public.user_role` and
--      `department_id = NULL` — never read role/department from user metadata.
--   5. Keep RLS enabled and untouched. Strictly idempotent and non-destructive.
-- ==============================================================================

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
  -- Safely parse preferred_language (defaults to 'en' if absent or unexpected)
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

  -- SECURITY: Public registration ALWAYS creates Citizen accounts only.
  -- Any role or department_id supplied in raw_user_meta_data is strictly ignored.
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    phone,
    locality,
    role,
    department_id,
    preferred_language
  )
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

-- Re-attach trigger cleanly without altering existing table data or RLS
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
