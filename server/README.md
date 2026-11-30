# Mochi Social Study & Accountability — Backend & Database Architecture

## Overview

The backend is an Express.js REST + SSE (Server-Sent Events) API designed with a **dual-mode persistence architecture**:

1. **Local JSON Store (`server/data/study_db.json`)**: Zero-config local persistence for development, offline-first testing, and standalone Node deployments.
2. **Supabase PostgreSQL (`server/migrations/001_initial_schema.sql` + `server/services/supabaseClient.js`)**: Full relational PostgreSQL schema with Row-Level Security (RLS), foreign keys, check constraints, indexes, and `updated_at` triggers.

## Relational Entities (`server/migrations/001_initial_schema.sql`)

1. `profiles` — User accounts, bio, avatar, preferred study location, daily/weekly goals.
2. `user_preferences` — Theme (`sakura` / `crimson`), privacy toggles, sound preferences, default timer mode.
3. `friendships` — Directed social connections with self-friend guard.
4. `live_presence` — Current study status, location, subject, and break state.
5. `subjects` — User-defined academic subjects and weekly hour targets.
6. `topics` — Topics, completion status, `carried_forward_count`, and planned dates.
7. `study_techniques` — Custom and preset Pomodoro configurations.
8. `study_sessions` — Verified sessions with server-computed timestamps, `initial_verified_study_seconds`, and `(user_id, client_session_id)` deduplication constraint.
9. `session_breaks` — Editable break records (edits can never inflate `verified_study_seconds`).
10. `study_streaks` — Persisted current & longest streaks.
11. `daily_statistics` & `weekly_statistics` — Aggregated daily/weekly study totals + `leaderboard_records` view.
12. `achievements` & `user_achievements` — Milestone catalog and unlocked badges.
13. `study_reminders` — Scheduled study reminders.

## Setup & Migrations

1. Copy `.env.example` to `.env` and fill in `AUTH_SECRET` (and `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` if using Supabase).
2. In Supabase SQL Editor, run `server/migrations/001_initial_schema.sql`.
3. Optionally seed initial demo/peer records:
   ```bash
   node server/scripts/seed.js
   ```
4. Start the app:
   ```bash
   npm run build
   npm start
   ```
5. Run automated backend tests:
   ```bash
   node --test server/tests/study.test.js
   ```
