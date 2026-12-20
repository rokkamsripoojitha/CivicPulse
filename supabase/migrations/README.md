# CivicPulse Supabase Migration Execution Plan

Run these SQL scripts **in order** inside the **Supabase Dashboard → SQL Editor**. Every migration is additive and idempotent (no `DROP TABLE`, `TRUNCATE`, `DELETE FROM`, or `CASCADE` drops).

| Order | File | Purpose | Production Status |
| --- | --- | --- | --- |
| 1 | `../schema.sql` | 14 base tables, enums, indexes, base RLS policies & triggers | Applied |
| 2 | `20261220_phase3_alignment.sql` | Alignment columns, `complaint_number_seq`, `complaint_comments`, `civic_alerts`, private Storage buckets, atomic RPCs, Realtime publication, `public_complaints_view` (18 columns in PG-safe order) | Applied |
| 3 | `20261220_phase3b_grants.sql` | Least-privilege Data API `GRANT`s for `authenticated` + `REVOKE` from `PUBLIC`/`anon` on RPCs | Applied |
| 4 | `20261220_phase3c_fix_handle_new_user.sql` | Fixes `42704` signup error (`SET search_path = ''`, qualified types, saves optional `phone` & `locality`, hardcodes `citizen`) | Applied |
| 5 | `../seed.sql` | Seeds 6 municipal departments (`SAN`, `RDI`, `WTR`, `DRN`, `ELC`, `GEN`) — zero demo complaints uploaded | Applied |
| 6 | `20261220_phase3d_initial_status_history.sql` | Atomic `AFTER INSERT` trigger recording initial `submitted` + `ai_analyzed` history rows (no backfill of `CP-2026-1001`) | Applied & Verified |
| 7 | `20261220_phase4_security_hardening.sql` | Tightens `history_insert_auth`, `ai_analysis_insert_auth`, `storage_scoped_read` (dept/worker/owner scoped), pins `search_path = ''` on remaining `SECURITY DEFINER` helpers, adds `restore_complaint_secure` RPC | Applied & Verified |

## Post-Migration Notes
- Never enable `VITE_DATA_MODE=supabase` without `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`). Never place `sb_secret_...` or `service_role` keys in frontend env vars.
- Staff accounts (`admin`, `department_manager`, `worker`) must be created in **Authentication → Users** and promoted only via the SQL Editor (see `docs/SUPABASE_SETUP.md`).
