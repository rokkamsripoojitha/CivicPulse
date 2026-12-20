-- ==============================================================================
-- CivicPulse — Demo Seed Data (Hyderabad, Telangana)
-- NOTICE: All records below are ILLUSTRATIVE DEMO DATA for evaluation only.
-- They do NOT represent actual verified municipal complaints.
-- ==============================================================================

INSERT INTO public.departments (id, name, code, description, categories, sla_hours, contact_email, color)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Sanitation', 'SAN', 'Waste collection, overflowing dustbins, illegal dumping, and public cleanliness.', ARRAY['garbage']::issue_category[], 24, 'sanitation@civicpulse.demo', '#10B981'),
  ('11111111-1111-4111-8111-111111111102', 'Roads & Infrastructure', 'RDI', 'Pothole repair, resurfacing, footpath repairs, and road safety signage.', ARRAY['pothole', 'infrastructure']::issue_category[], 48, 'roads@civicpulse.demo', '#4F46E5'),
  ('11111111-1111-4111-8111-111111111103', 'Water Supply', 'WTR', 'Pipeline leakages, broken valves, pressure issues, and water conservation.', ARRAY['water_leakage']::issue_category[], 24, 'water@civicpulse.demo', '#0EA5E9'),
  ('11111111-1111-4111-8111-111111111104', 'Drainage', 'DRN', 'Blocked storm drains, open manhole covers, and waterlogging prevention.', ARRAY['drainage']::issue_category[], 36, 'drainage@civicpulse.demo', '#F59E0B'),
  ('11111111-1111-4111-8111-111111111105', 'Electrical Maintenance', 'ELC', 'Faulty streetlights, dark corridors, exposed cables, and LED upgrades.', ARRAY['streetlight']::issue_category[], 36, 'electrical@civicpulse.demo', '#8B5CF6'),
  ('11111111-1111-4111-8111-111111111106', 'General Maintenance', 'GEN', 'Public parks, benches, community halls, and miscellaneous civic issues.', ARRAY['other']::issue_category[], 96, 'general@civicpulse.demo', '#64748B')
ON CONFLICT (code) DO NOTHING;

-- Note: For live Supabase auth deployments, create user accounts via Supabase Auth Dashboard
-- or Admin API (never via public registration for staff roles), then insert matching rows into
-- public.profiles, public.workers, and public.complaints using those auth UUIDs.
-- In Local Demo Mode, CivicPulse automatically seeds 18 rich Hyderabad complaints across
-- Kukatpally, Miyapur, Gachibowli, Madhapur, Ameerpet, Secunderabad, LB Nagar, and Kondapur.
