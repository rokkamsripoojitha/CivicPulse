-- ==============================================================================
-- CivicPulse — REVIEW-ONLY Idempotent Demo Complaints Seed Template
-- Status: NOT EXECUTED. Requires explicit user approval before running in
--         Supabase SQL Editor (or psql).
--
-- SAFETY GUARANTEES:
--   • Strictly idempotent (ON CONFLICT (complaint_number) DO NOTHING).
--   • Sets is_demo = TRUE on every seeded complaint so demo records remain
--     clearly distinguishable from genuine citizen complaints.
--   • Reuses ONE existing confirmed citizen profile UUID (no fake auth users).
--   • Never creates fake AI repair evidence, fake passwords, or modifies
--     existing genuine complaints (e.g., CP-2026-1001 is never touched).
--   • Uses exact department UUIDs seeded by supabase/seed.sql.
--
-- HOW TO RUN AFTER APPROVAL:
--   1. Confirm UUID 2cf36d46-5cb5-4a90-bef4-470f33641f9a is an existing
--      citizen profile in Supabase Authentication -> Users / public.profiles.
--   2. Run inside Supabase SQL Editor. Re-running safely skips existing numbers.
--   3. Optionally replace NULL assigned_worker_id values ONLY after creating
--      real Field Worker Auth users + profiles + workers rows.
-- ==============================================================================

DO $$
DECLARE
  v_citizen_id UUID := '2cf36d46-5cb5-4a90-bef4-470f33641f9a'::uuid;
  v_dept_san UUID;
  v_dept_rdi UUID;
  v_dept_wtr UUID;
  v_dept_drn UUID;
  v_dept_elc UUID;
  v_dept_gen UUID;
BEGIN
  -- Strictly require an existing profile with role = 'citizen'
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_citizen_id
      AND role = 'citizen'::public.user_role
  ) THEN
    RAISE EXCEPTION 'UUID % does not belong to an existing citizen profile in public.profiles.', v_citizen_id;
  END IF;

  SELECT id INTO v_dept_san FROM public.departments WHERE code = 'SAN';
  SELECT id INTO v_dept_rdi FROM public.departments WHERE code = 'RDI';
  SELECT id INTO v_dept_wtr FROM public.departments WHERE code = 'WTR';
  SELECT id INTO v_dept_drn FROM public.departments WHERE code = 'DRN';
  SELECT id INTO v_dept_elc FROM public.departments WHERE code = 'ELC';
  SELECT id INTO v_dept_gen FROM public.departments WHERE code = 'GEN';

  IF v_dept_san IS NULL OR v_dept_rdi IS NULL OR v_dept_wtr IS NULL
     OR v_dept_drn IS NULL OR v_dept_elc IS NULL OR v_dept_gen IS NULL THEN
    RAISE EXCEPTION 'One or more required departments (SAN, RDI, WTR, DRN, ELC, GEN) are missing.';
  END IF;

  INSERT INTO public.complaints (
    complaint_number, citizen_id, citizen_name_snapshot, title, category, description,
    original_language, latitude, longitude, address, locality, severity,
    priority_score, priority_level, priority_reason, status, department_id,
    deadline, confirmation_count, affected_estimate, ai_confidence, ai_provider,
    is_demo, created_at, updated_at, resolved_at
  )
  VALUES
    ('CP-DEMO-2001', v_citizen_id, 'Demo Citizen', 'Deep pothole near Continental Hospital junction', 'pothole',
      'Large water-filled pothole forcing two-wheelers into oncoming lane near IT Corridor.', 'en',
      17.4418, 78.3489, 'Financial District Main Road, Gachibowli', 'Gachibowli', 'critical',
      92, 'critical', 'Critical severity near hospital corridor', 'in_progress', v_dept_rdi,
      NOW() - INTERVAL '4 hours', 8, 120, 0.910, 'manual', TRUE, NOW() - INTERVAL '2 days', NOW() - INTERVAL '4 hours', NULL),

    ('CP-DEMO-2002', v_citizen_id, 'Demo Citizen', 'Overflowing garbage bin beside KPHB Metro exit', 'garbage',
      'Waste overflowing onto pedestrian walkway for over 48 hours attracting stray animals.', 'en',
      17.4933, 78.3996, 'KPHB Metro Station Road, Kukatpally', 'Kukatpally', 'high',
      78, 'high', 'High footfall metro transit point', 'assigned', v_dept_san,
      NOW() - INTERVAL '2 hours', 6, 85, 0.880, 'manual', TRUE, NOW() - INTERVAL '3 days', NOW() - INTERVAL '6 hours', NULL),

    ('CP-DEMO-2003', v_citizen_id, 'Demo Citizen', 'Dark streetlight stretch on Madhapur 100 Feet Road', 'streetlight',
      'Five consecutive LED streetlights non-functional causing unsafe evening commute.', 'en',
      17.4486, 78.3908, '100 Feet Road, Madhapur', 'Madhapur', 'high',
      76, 'high', 'Night safety hazard on arterial road', 'resolution_submitted', v_dept_elc,
      NOW() + INTERVAL '6 hours', 5, 95, 0.840, 'manual', TRUE, NOW() - INTERVAL '4 days', NOW() - INTERVAL '2 hours', NULL),

    ('CP-DEMO-2004', v_citizen_id, 'Demo Citizen', 'Clean water pipeline leaking continuously at Ameerpet', 'water_leakage',
      'Pressurized drinking water gushing from cracked main joint wasting thousands of litres.', 'en',
      17.4375, 78.4482, 'SR Nagar Crossroad, Ameerpet', 'Ameerpet', 'high',
      72, 'high', 'Active clean water wastage near market', 'under_review', v_dept_wtr,
      NOW() + INTERVAL '10 hours', 4, 60, 0.870, 'manual', TRUE, NOW() - INTERVAL '1 day', NOW() - INTERVAL '3 hours', NULL),

    ('CP-DEMO-2005', v_citizen_id, 'Demo Citizen', 'Blocked storm drain overflowing near Kamineni Hospital', 'drainage',
      'Sewage backup pooling across turning lane during peak traffic hours.', 'en',
      17.3457, 78.5522, 'LB Nagar Inner Ring Road', 'LB Nagar', 'critical',
      90, 'critical', 'Health and traffic hazard near hospital', 'assigned', v_dept_drn,
      NOW() - INTERVAL '6 hours', 7, 140, 0.900, 'manual', TRUE, NOW() - INTERVAL '2 days', NOW() - INTERVAL '5 hours', NULL),

    ('CP-DEMO-2006', v_citizen_id, 'Demo Citizen', 'Damaged footpath railing near Secunderabad subway', 'infrastructure',
      'Broken steel guardrail bending outward onto busy pedestrian ramp.', 'en',
      17.4399, 78.4983, 'Gandhi Hospital Subway Approach, Secunderabad', 'Secunderabad', 'critical',
      85, 'critical', 'Pedestrian fall risk near transit hub', 'in_progress', v_dept_rdi,
      NOW() + INTERVAL '3 hours', 4, 110, 0.860, 'manual', TRUE, NOW() - INTERVAL '1 day', NOW() - INTERVAL '2 hours', NULL),

    ('CP-DEMO-2007', v_citizen_id, 'Demo Citizen', 'Repeated garbage dumping near Kondapur market lane', 'garbage',
      'Mixed commercial waste dumped nightly beside residential compound wall.', 'en',
      17.4698, 78.3612, 'Botanical Garden Road, Kondapur', 'Kondapur', 'medium',
      58, 'medium', 'Recurring sanitation hotspot', 'under_review', v_dept_san,
      NOW() + INTERVAL '22 hours', 3, 45, 0.810, 'manual', TRUE, NOW() - INTERVAL '5 days', NOW() - INTERVAL '1 day', NULL),

    ('CP-DEMO-2008', v_citizen_id, 'Demo Citizen', 'Waterlogging after rain at Miyapur crossroad', 'drainage',
      'Clogged storm grate trapping knee-deep water along bus bay.', 'en',
      17.4969, 78.3548, 'Bollaram Road Junction, Miyapur', 'Miyapur', 'high',
      74, 'high', 'Recurring drainage blockage', 'assigned', v_dept_drn,
      NOW() + INTERVAL '8 hours', 5, 90, 0.850, 'manual', TRUE, NOW() - INTERVAL '3 days', NOW() - INTERVAL '10 hours', NULL),

    ('CP-DEMO-2009', v_citizen_id, 'Demo Citizen', 'Burst valve spraying water at Miyapur bus depot', 'water_leakage',
      'Distribution valve cap dislodged flooding side street.', 'en',
      17.4952, 78.3585, 'Miyapur Depot Lane, Miyapur', 'Miyapur', 'critical',
      82, 'critical', 'Severe water loss and slippery road', 'in_progress', v_dept_wtr,
      NOW() - INTERVAL '3 hours', 3, 75, 0.890, 'manual', TRUE, NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 hour', NULL),

    ('CP-DEMO-2010', v_citizen_id, 'Demo Citizen', 'Flickering streetlight pole near Jubilee Checkpost', 'streetlight',
      'Intermittent LED pole causing blinding flicker for night drivers.', 'en',
      17.4319, 78.4071, 'Road No. 36, Jubilee Hills', 'Madhapur', 'medium',
      52, 'medium', 'Moderate night visibility issue', 'submitted', v_dept_elc,
      NOW() + INTERVAL '36 hours', 1, 30, 0.780, 'manual', TRUE, NOW() - INTERVAL '10 hours', NOW() - INTERVAL '10 hours', NULL),

    ('CP-DEMO-2011', v_citizen_id, 'Demo Citizen', 'Cracked concrete pavers outside school gate', 'infrastructure',
      'Uneven sidewalk slabs posing tripping hazard for students.', 'en',
      17.4622, 78.3680, 'Chirec Avenue, Kondapur', 'Kondapur', 'high',
      79, 'high', 'School zone pedestrian safety', 'verified', v_dept_rdi,
      NOW() + INTERVAL '12 hours', 4, 100, 0.880, 'manual', TRUE, NOW() - INTERVAL '4 days', NOW() - INTERVAL '3 hours', NULL),

    ('CP-DEMO-2012', v_citizen_id, 'Demo Citizen', 'Roadside pothole cluster near Gachibowli flyover', 'pothole',
      'Three adjacent potholes causing sudden braking below flyover ramp.', 'en',
      17.4402, 78.3504, 'ORR Service Road, Gachibowli', 'Gachibowli', 'high',
      75, 'high', 'Recurring road wear cluster', 'resolved', v_dept_rdi,
      NOW() - INTERVAL '2 days', 6, 80, 0.900, 'manual', TRUE, NOW() - INTERVAL '7 days', NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days'),

    ('CP-DEMO-2013', v_citizen_id, 'Demo Citizen', 'Minor park bench damage in Kukatpally lane', 'other',
      'Broken wooden slats on two seating benches inside neighbourhood park.', 'en',
      17.4910, 78.3955, 'Phase 3 Park, Kukatpally', 'Kukatpally', 'low',
      28, 'low', 'Low urgency public amenity maintenance', 'submitted', v_dept_gen,
      NOW() + INTERVAL '60 hours', 1, 15, 0.720, 'manual', TRUE, NOW() - INTERVAL '6 hours', NOW() - INTERVAL '6 hours', NULL),

    ('CP-DEMO-2014', v_citizen_id, 'Demo Citizen', 'Garbage bin lid broken near Ameerpet hostel zone', 'garbage',
      'Missing lid causing foul odour during afternoon heat.', 'en',
      17.4391, 78.4458, 'Maitrivanam Lane, Ameerpet', 'Ameerpet', 'low',
      34, 'low', 'Routine sanitation maintenance', 'resolved', v_dept_san,
      NOW() - INTERVAL '3 days', 2, 25, 0.790, 'manual', TRUE, NOW() - INTERVAL '8 days', NOW() - INTERVAL '4 days', NOW() - INTERVAL '4 days'),

    ('CP-DEMO-2015', v_citizen_id, 'Demo Citizen', 'Minor seepage near residential water meter box', 'water_leakage',
      'Slow trickle along kerb stone indicating loose meter gasket.', 'en',
      17.4428, 78.4960, 'East Marredpally, Secunderabad', 'Secunderabad', 'low',
      31, 'low', 'Preventive water supply check', 'resolved', v_dept_wtr,
      NOW() - INTERVAL '1 day', 1, 10, 0.750, 'manual', TRUE, NOW() - INTERVAL '6 days', NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days'),

    ('CP-DEMO-2016', v_citizen_id, 'Demo Citizen', 'Desilting required at LB Nagar storm culvert', 'drainage',
      'Plastic debris narrowing culvert opening before upcoming rain spell.', 'en',
      17.3490, 78.5555, 'Mansoorabad Link Road, LB Nagar', 'LB Nagar', 'medium',
      55, 'medium', 'Preventive drainage upkeep', 'resolved', v_dept_drn,
      NOW() - INTERVAL '4 days', 3, 50, 0.820, 'manual', TRUE, NOW() - INTERVAL '9 days', NOW() - INTERVAL '5 days', NOW() - INTERVAL '5 days'),

    ('CP-DEMO-2017', v_citizen_id, 'Demo Citizen', 'Unlit lane behind Madhapur bus stop', 'streetlight',
      'Single dead LED luminaire near pedestrian alley.', 'en',
      17.4472, 78.3882, 'Kavuri Hills Cross, Madhapur', 'Madhapur', 'medium',
      48, 'medium', 'Localized street lighting fault', 'resolved', v_dept_elc,
      NOW() - INTERVAL '2 days', 2, 20, 0.810, 'manual', TRUE, NOW() - INTERVAL '5 days', NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days'),

    ('CP-DEMO-2018', v_citizen_id, 'Demo Citizen', 'Open debris pile near Kukatpally market backgate', 'garbage',
      'Uncollected vegetable market waste blocking side lane access.', 'en',
      17.4945, 78.4012, 'Rythu Bazaar Backgate, Kukatpally', 'Kukatpally', 'high',
      71, 'high', 'Second sanitation hotspot in locality', 'in_progress', v_dept_san,
      NOW() + INTERVAL '5 hours', 4, 70, 0.860, 'manual', TRUE, NOW() - INTERVAL '2 days', NOW() - INTERVAL '3 hours', NULL)
  ON CONFLICT (complaint_number) DO NOTHING;

  RAISE NOTICE 'Idempotent CivicPulse demo seed completed for citizen UUID %.', v_citizen_id;
END $$;
