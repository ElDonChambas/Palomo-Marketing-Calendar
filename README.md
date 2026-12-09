# PALOMO 1953 | 2027 Marketing Calendar

Collaborative, Airtable-style marketing planning web application for **PALOMO 1953** (US · El Salvador · International Trade), built with Angular 21, Tailwind CSS, Angular CDK, and Supabase.

## Overview

- **Annual 12 × 31 Matrix & Responsive Views**: Desktop 12×31 executive editorial grid with dynamic day-of-week headers, season bars (`Winter`, `Spring`, `Summer`, `Fall`), category color coding (`Weekend`, `Holiday`, `Retail moment`, `Campaign ideas`, `Trade Show / Event`), and content micro-indicators; automatically switches to touch-friendly 7-column Month Grid and Vertical Agenda List on tablet/mobile.
- **Year Rules (`2026` – `2028`)**: Defaults to `2027`. Authenticated users can edit **December 2026** and **all of 2027**; **January–November 2026** and **all of 2028** render in locked `Read-Only Preview` mode.
- **Shopify-Style Date Range Picker & Filters**: Dual-calendar popover with `Full Year`, `Today`, `This Month`, `This Week`, `Quarters` (`Q1`–`Q4`), and `Custom Range`, plus Season, Category, and Key Events / Trade Shows filters.
- **Full-Screen Day Detail View**: Five independently saved sections (**Public Day Overview**, **Meta Posts**, **Paid Ads**, **Newsletter**, **Notes & Action Log**) with `@angular/cdk/drag-drop` reordering, client-side `.webp` image compression (`<= 1000px` width, `0.65` quality), Supabase Realtime Presence soft-locks, optimistic locking conflict detection, and Change History audit drawer.
- **Dynamic Bottom Summary Drawer**: Live counts and expandable tabs (`Meta Posts`, `Paid Ads`, `Newsletters`, `Notes Feed`) synchronized with the active date and filter selection.

---

## Supabase Setup (Database Permissions & Team Users)

1. Open your Supabase project (`https://aosjiqqjwnhbibmewtby.supabase.co`) and go to **SQL Editor → New query**.
2. Paste and run the full contents of [`supabase-schema.sql`](./supabase-schema.sql).
   - The script is idempotent and configures:
     - Storage bucket `marketing-previews` (public read, authenticated write/delete)
     - Tables: `calendar_days`, `meta_posts`, `ad_campaigns`, `newsletters`, `day_notes`, `audit_logs`
     - `updated_at` triggers, server-side authenticated user attribution triggers (`updated_by`, `audit_logs.user_name`, `day_notes.author_name`), and the automatic `prune_audit_logs()` trigger (retains the last 45 days and at most 150 entries)
     - Explicit schema/table `GRANT`s and Row Level Security policies (`anon` read-only preview; all `authenticated` users can read and modify records regardless of job title)
     - All **54 pre-seeded 2027 marketing calendar rows** (covering 44 events/spans, preserving any rows already modified by users)
3. Create team member accounts (with email, password, full name, and job title such as `Creative & Brand Director`) by following the step-by-step instructions in **[`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md)**.
4. Verify `src/environments/environment.ts` and `src/environments/environment.development.ts` match your Supabase URL, publishable key, and `marketing-previews` bucket.

---

## Authentication

- Anyone with the URL can browse the calendar and inspect Day Detail Views in **Read-Only Preview** mode.
- Team members sign in via **Log In** using their real Supabase Authentication email and password.
- Each user's display name (`name` / `full_name`) and job title (`job_title`) come from Supabase `user_metadata` and are used for header identity, Realtime Presence indicators, and Change History attribution.
- See [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) for instructions on adding or updating team member accounts.

---

## Local Development & Testing

Requires **Node.js `v24.22.1+`** and **npm `11.x`**. On Windows PowerShell, invoke `npm.cmd`, `npx.cmd`, and `ng.cmd`.

```powershell
# Install dependencies
npm.cmd install

# Start local dev server (http://localhost:4200)
npx.cmd ng serve

# TypeScript strict check (app & specs)
npx.cmd tsc --noEmit -p tsconfig.app.json
npx.cmd tsc --noEmit -p tsconfig.spec.json

# Production build
npx.cmd ng build --configuration production

# Run unit & component tests (Vitest)
npx.cmd ng test --watch=false
```

---

## Vercel & GitHub Deployment

1. **Vercel**:
   - Connect this repository to Vercel.
   - Framework Preset: **Angular** (Build Command: `npm run build`, Output Directory: `dist/palomo-calendar/browser`).
   - [`vercel.json`](./vercel.json) provides the SPA rewrite rule (`/(.*) -> /index.html`) so deep links like `/day/2027-01-21` work directly.
2. **Keep Supabase Alive (GitHub Actions)**:
   - [`keep-supabase-alive.yml`](./.github/workflows/keep-supabase-alive.yml) pings `${SUPABASE_URL}/rest/v1/calendar_days?select=id&limit=1` every 3 days (`0 9 */3 * *`) and supports manual `workflow_dispatch`.
   - In GitHub **Settings → Secrets and variables → Actions**, add repository secrets:
     - `SUPABASE_URL`: `https://aosjiqqjwnhbibmewtby.supabase.co`
     - `SUPABASE_ANON_KEY`: `sb_publishable_Pg9hOxNyhB6xE4oWYWxM0w_-HLNns-1`
