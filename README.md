# CivicPulse

**Smarter Cities. Faster Solutions. Better Communities.**

CivicPulse is a full-stack civic technology SaaS platform connecting citizens, municipal authorities, department managers, and field crews through AI-powered issue detection, duplicate clustering, explainable priority scoring, live geospatial heatmaps, and verified before-and-after resolution proof.

---

## Features

### Two Distinct Role-Based Portals (+ Field Crew Portal)
1. **Citizen Portal (`/citizen`)**
   - Friendly, mobile-first layout with bottom navigation & prominent **Report an Issue** button.
   - **Dashboard**: Animated KPI counters, interactive Hyderabad issue map paired with nearby service requests feed, personal recent complaints, local civic alerts, and resolution explainer.
   - **Report an Issue (`/citizen/report`)**: Upload or camera capture, animated AI scanning preview, skeleton handoff into structured AI recommendations, EN/HI/TE multilingual reporting, interactive Leaflet GPS/manual location picker, live duplicate detection prompt, button-to-progress, and checkmark draw confirmation.
   - **My Complaints (`/citizen/complaints`)**: Status filter tabs with sliding pill indicator, 8-stage tracking timeline, edit/withdraw early reports with **Undo**, post-resolution star rating & incomplete-repair reopening.
   - **Nearby Issues (`/citizen/nearby`)**: Filterable map + list with distance calculation and anti-duplicate community confirmation (`I also see this issue`).
   - **Community Hub (`/citizen/community`)**: Most-confirmed reports with avatar fan-out and active neighborhood advisories.
   - **Notifications & Profile**: Unread badge center, language switch (`English`, `हिन्दी`, `తెలుగు`), light/dark theme toggle, notification & privacy preferences.

2. **Municipal Authority Portal (`/authority`)**
   - Operational sidebar with live badge counts and executive visual hierarchy.
   - **Overview**: Soft pastel-tinted KPI cards, live clustered/heatmap Issues Map, active field officers & coverage area panels, Recharts trend/workload/category graphs, and highest-priority queue.
   - **Live Issue Map (`/authority/map`)**: Clustering toggle, heatmap density overlay, category vs severity pin colors, locality fly-to, department/status filters, and side ticket inspector.
   - **All Complaints (`/authority/complaints`)**: Searchable, sortable, paginated table (mobile card fallback), bulk assign & review actions, CSV export, and full detail drawer with **audited priority override**.
   - **AI Insights (`/authority/ai-insights`)**: Duplicate-match review queue, recurring spatial hotspot clusters, trend indicators, and preventive maintenance recommendations.
   - **Departments & Workers**: 6 municipal departments (Sanitation, Roads & Infrastructure, Water Supply, Drainage, Electrical Maintenance, General Maintenance) + crew roster management.
   - **Resolution Verification (`/authority/verification`)**: Side-by-side before/after repair proof review with AI visual comparison breakdown and approve/reject workflow.
   - **Analytics & Public Accountability**: Recharts analytics suite, CSV exports, and transparent department scorecards (explicitly labeled as demo data).
   - **Settings & Audit Logs**: Integration status, demo database reset, and immutable authority action trail.

3. **Field Worker Portal (`/worker`)**
   - Assigned field tasks sorted by priority, Start Work progression, and after-repair photo upload with automatic AI pre-check.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Motion (`motion/react`), React Router v7, Recharts, Lucide React
- **Maps**: Leaflet + React-Leaflet + OpenStreetMap + Browser Geolocation API (with explicit consent)
- **Forms & Validation**: React Hook Form, Zod
- **Notifications**: Sonner accessible toast stack
- **Backend / Database**: Supabase PostgreSQL (`supabase/schema.sql`, 14 relational tables + RLS + Storage + triggers), Edge Functions (`supabase/functions/`) for secure server-side Gemini API calls
- **Demo Persistence**: Dual-mode architecture — works immediately out-of-the-box with a persistent `localStorage` relational store seeded with 18 illustrative Hyderabad demo complaints and realistic demo photos (`public/images/`).

---

## Quick Start (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template (optional for Demo Mode)
cp .env.example .env.local

# 3. Start development server
npm run dev
```

Open `http://localhost:5173`.

### Useful Commands

```bash
npm run typecheck   # TypeScript verification
npm test            # Run Vitest unit & integration tests
npm run build       # Production Vite bundle
npm run preview     # Preview built production bundle locally
```

---

## Demo Accounts (Local/Demo Evaluation Only)

When Supabase environment variables are omitted, CivicPulse runs in **Demo Mode** with illustrative Hyderabad data across **Kukatpally, Miyapur, Gachibowli, Madhapur, Ameerpet, Secunderabad, LB Nagar, and Kondapur**.

| Role | Email | Password | Portal |
|---|---|---|---|
| **Citizen** | `citizen@civicpulse.demo` | `Demo@1234` | `/citizen` |
| **Municipal Admin** | `admin@civicpulse.demo` | `Demo@1234` | `/authority` |
| **Department Manager** | `manager@civicpulse.demo` | `Demo@1234` | `/authority/departments` |
| **Field Worker** | `worker@civicpulse.demo` | `Demo@1234` | `/worker` |

> **Security Note:** Self-registration (`/register`) ALWAYS assigns the `citizen` role. Staff accounts cannot be self-assigned and must be provisioned administratively. Demo credentials are shown only in Demo Mode.

---

## Connecting Production Supabase & Secure Gemini AI

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) followed by [`supabase/seed.sql`](supabase/seed.sql) in the SQL Editor.
2. Deploy the secure Edge Functions (keeps `GEMINI_API_KEY` off the client):
   ```bash
   supabase secrets set GEMINI_API_KEY=your_gemini_api_key
   supabase functions deploy ai-analyze
   supabase functions deploy ai-verify
   ```
3. Set the frontend variables in `.env.local` (or Vercel Environment Variables):
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your_anon_key
   VITE_ENABLE_EDGE_AI=true
   ```
   **Never** prefix a Gemini API key with `VITE_`.

---

## Project Structure

```
CivicPulse/
├── public/images/              # Realistic Hyderabad demo photographs
├── supabase/
│   ├── schema.sql              # 14 tables, indexes, triggers, views, RLS, Storage
│   ├── seed.sql                # Departments seed script
│   └── functions/              # Secure Gemini Edge Functions (ai-analyze, ai-verify)
├── src/
│   ├── components/
│   │   ├── assistant/          # Role-scoped floating AI assistant
│   │   ├── common/             # BrandLogo, badges, controls, empty states
│   │   ├── complaints/         # ComplaintDetailDrawer w/ timeline & priority breakdown
│   │   ├── map/                # InteractiveMap (Leaflet + clusters + heatmap + picker)
│   │   ├── motion/             # OdometerCounter, SpotlightCard, TabPillGroup, CheckmarkDraw
│   │   └── ui/                 # Accessible UI primitives
│   ├── contexts/               # AuthContext, DataContext, LanguageContext, ThemeContext
│   ├── layouts/                # CitizenLayout, AuthorityLayout, WorkerLayout
│   ├── lib/                    # constants, utils, animations, supabase client
│   ├── pages/                  # Landing, Auth, 7 Citizen, 10 Authority, Worker Portal
│   ├── services/               # aiEngine, assistantService, dataStore, seedData
│   └── types/                  # Database & AI TypeScript types
└── tests/
    └── civicpulse.test.ts      # Vitest test suite
```

---

## Testing End-to-End Lifecycle

1. Sign in as **Citizen** (`citizen@civicpulse.demo`).
2. Go to **Report an Issue**, pick a sample photo (e.g., *Pothole*) or upload your own, review the AI analysis, check nearby duplicates, pin a location, and submit.
3. Sign out and sign in as **Municipal Admin** (`admin@civicpulse.demo`).
4. Inspect the new complaint in **Overview**, **Live Issue Map**, or **All Complaints**, assign it to **Roads & Infrastructure** + **Vikram Naik** (`worker@civicpulse.demo`).
5. Sign in as **Field Worker** (`worker@civicpulse.demo`), click **Start Work**, and upload an after-repair photo (or click the sample repaired-road photo).
6. Return as **Municipal Admin**, open **Resolution Verify**, review the side-by-side before/after AI comparison, and **Approve & Mark Resolved**.
7. Return as **Citizen** to see the notification, view the completed 8-stage timeline, and submit a star rating!

---

## License & Disclaimer

All seeded Hyderabad complaints, metrics, and accountability scores are **illustrative demo data** for evaluation purposes and do not represent official government records.
