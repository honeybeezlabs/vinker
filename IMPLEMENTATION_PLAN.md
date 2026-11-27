# וינקר (Winker, working name Hege) — implementation plan

A scheduling PWA for Israeli driving instructors and their students. Hebrew, RTL, Asia/Jerusalem, mobile first.

## Scope (MVP, 2026-11-16: historical; later sections supersede it)

| In | Out (later) |
|---|---|
| One instructor ↔ their students | Driving schools, multiple instructors per student |
| Weekly working hours, blocked periods, booking rules | Packages, payments, billing |
| Student self-booking, reschedule, cancel (within notice) | WhatsApp Business API, push infrastructure |
| Invitation links, WhatsApp share, ICS export | Google Calendar sync, driving-test tracking |

## Architecture

- **Vue 3 + TypeScript + Vite + Tailwind 4 + Pinia + Vue Router**, installable PWA (`vite-plugin-pwa`).
- **Supabase** is the whole backend: Postgres, Auth (email + password), RLS, Realtime on `lessons`. No Edge Functions needed — every scheduling write is a Postgres function.
- **The database owns the rules.** `available_slots`, `book_lesson`, `reschedule_lesson`, `cancel_lesson`, `accept_invitation`, `setup_instructor`, `set_availability` are `security definer` RPCs that check `auth.uid()` and raise `hege:<code>`; the UI maps codes to Hebrew (`src/lib/errors.ts`).
- **Double booking is impossible by construction**: an advisory lock per instructor serialises bookings, and two `EXCLUDE USING gist` constraints on `lessons` (instructor overlap, student overlap) are the final guard even for direct writes.
- **Time**: every computation in SQL uses `AT TIME ZONE 'Asia/Jerusalem'`; the client formats through `date-fns-tz` with the `he` locale. Sunday is weekday 0.

## Schema (`supabase/migrations/20261116000001_hege_mvp.sql`)

`profiles` → `instructors` (rules) → `instructor_availability` (one range per weekday), `blocked_times`, `students` (one instructor each; `profile_id` null until they join), `student_notes` (instructor-only table so RLS can hide it), `invitations` (server-generated token, single use, 30-day expiry), `lessons` (`scheduled` | `cancelled`; "completed" is a scheduled lesson whose end has passed).

## Screens

- **Auth**: `/auth` sign in / sign up, `/join/:token` invitation landing, `/onboarding` instructor setup (name, lesson length, hours).
- **Instructor** `/i`: today (next lesson, today's list, this week), `/i/calendar` (day list + week grid, block time, reschedule, cancel), `/i/students` (+ add, invite link), `/i/students/:id` (notes, history, invite), `/i/settings` (profile, rules, hours, blocks, general invite link).
- **Student** `/s`: next lesson ticket + "קביעת שיעור", `/s/book` (day → time → confirm, live slots only), `/s/lessons` (upcoming / past, ICS, reschedule, cancel within notice).

## Brand

**Now (2026-11-27):** the app is **וינקר / Winker** (Arabic وينكر, Russian Винкер). The mark is a black tile with two turn-signal arrows, the start one lit plate yellow, blinking at an indicator's rhythm (`AppLogo.vue`); the opening scene is a board of licence classes (`OpeningScene.vue`). Everything is vehicle-neutral. Hebrew copy avoids slash-gendered forms. The paragraph below is the original MVP brand.

Originally: the mark is the ל learner plate: a yellow plate with a keyline and a ל that writes itself once on load (`src/components/ui/AppLogo.vue`). The yellow is a brand colour, not a replica of the official plate. Login and invite screens open on a short scene: a learner car with the ל on its roof drives the road once and parks (`src/components/ui/DrivingScene.vue`, SMIL so it runs on iOS Safari; reduced motion shows it parked). Hebrew copy avoids slash-gendered forms.

## The road (design concept)

Every screen carries one motif: **the day is a road.** Asphalt surfaces with a yellow lane line are the brand's dark surface (the next-lesson ticket, the odometer strip, the nearest-slot card). Lists of lessons are a vertical road (`RoadTimeline.vue`): stops are lessons, hatched stretches are blocked time, and on today a small car marks "now". Students appear on learner plates (`PlateAvatar.vue`), progress to the test is a ring (`ProgressRing.vue`, target per instructor, default 28), and the selected state everywhere is plate yellow. Motion: one easing, three durations, entrances staggered 60ms, a count-up on numbers, a drag-to-close sheet with a blurred backdrop, a floating dock whose pill slides, and direction-aware page transitions. Data is cached stale-while-revalidate (`useAsync.ts`), so a screen never skeletons twice.

## Steps done

1. Repo initialised; prior over-scoped schema moved aside.
2. Migration + seed + pgTAP (`supabase/tests/booking.test.sql`).
3. Auth store, router guards by role, invitation flow.
4. Instructor onboarding, dashboard, calendar, students, settings.
5. Student home, booking, lessons, ICS.
6. PWA manifest, icons, offline shell (Supabase responses are never cached).
7. Vitest (helpers), Playwright (full flow, race on one slot, instructor calendar) against the local stack.
8. UX round (2026-11-16): sheets drag to close, booking marks full days and offers the nearest free slot (`available_days`), student account tab (`update_my_details`), legible week grid with a now line, readable past rows, neutral copy, new logo and login scene.
9. Uplift (2026-11-19): the road concept across every screen, floating dock, SWR cache, haptics, count-ups, route transitions, `target_lessons` and the progress ring.
10. Driving school (2026-11-26): vehicles, full student file, lesson kinds and outcomes, weekly series, learning goals, pre-test requirements report, money ledger, monthly report, alerts, notifications, student progress screen.

## The driving-school layer (2026-11-26)

Built after reviewing ADI Mobile, the incumbent. Migration `20261126000002_driving_school.sql`.

| Area | Tables | Rules live in |
|---|---|---|
| Vehicles | `vehicles`, `vehicle_logs` (a reading moves the odometer by trigger) | RLS; `private.place_lesson` picks the vehicle |
| Student file | new columns on `students`, `student_licensing`, `notes` (replaces `student_notes`) | RLS; notes are instructor-only |
| Lessons | `kind`, `units`, `price`, `vehicle_id`, `pickup_location`, `summary`, `result`, `student_rating`; status gains `no_show` | `book_lesson`, `book_series`, `edit_lesson`, `rate_lesson` |
| Learning goals | `skills` (seeded curriculum, editable), `student_skills` | RLS |
| Readiness | none stored: `private.readiness()` computes it | `readiness_report()`, `student_overview()` |
| Money | `transactions`; lesson charges are the price on each lesson that took place | `private.account()`, `accounts()`, `monthly_report()` |
| Notifications | `notifications`, written by a trigger on `lessons` | RLS (recipient only), realtime |

Decisions worth knowing:
- **A lesson counts toward the test** when it is `scheduled`, over, and not a licence test. A double is two units; a no-show is zero.
- **Ready for the test** = form, eye test, theory, fee (dates the instructor ticks) + lesson count + a passed internal test (both read from the diary).
- **Balance** = payments + discounts − (price of lessons that took place + one-off charges). Cancelled lessons are never charged; a no-show is charged unless waived.
- **Student limits**: `max_per_day`, `max_per_week`, `allow_double`, `can_book` are enforced in `slot_problem` / `book_lesson`, so the app cannot be talked round.
- **One vehicle per instructor at a time** follows from one instructor per lesson, so there is no separate vehicle-overlap constraint. A multi-instructor school would need one.

Deliberately out at the time: invoices and receipts, card payment links, the licensing office's data. (Schools, documents, signatures, theory, push/SMS plumbing and Arabic/Russian were added on 2026-11-27, below.)

## Government open data (2026-11-26)

- **Licence rules** (`licence_rules`): minimum lessons and ages per category from data.gov.il dataset `driving_license_ranks`. `scripts/sync-licence-rules.mjs` regenerates `20261126000004_licence_rules_data.sql`. Readiness takes the target from the student, then the instructor (category B only), then this table. Ages are written by the ministry as years.months (16.9 = 16 years 9 months).
- **Plate lookup** (`src/lib/govdata.ts`): the vehicle form reads the car and motorcycle registries straight from the browser (public API, CORS open, no key) and fills make, model, year and annual-test date. Nothing is stored from the registry except what the instructor saves.
- Not available as open data: anything about a person (theory result, green form, test results). Those stay manual.

## Look: "the cockpit" (2026-11-26)

Cool grey ground, white cards with a hairline, instrument-black panels for what matters, plate yellow for selection and the main call, traffic green for done. Rubik throughout. Signature: a half-dial gauge (`ProgressRing.vue`) whose needle sweeps on load; the instructor's day opens on a cockpit panel with the next lesson and today's gauge. Titles wrap to two lines instead of being cut; nothing scrolls sideways except the day strip. Directions board: `hege-directions-v2.html` in the chat files.

## Known limits

- Email confirmation is off in `supabase/config.toml` for local dev; turn it on in the hosted project and the sign-up screen already handles the "check your inbox" state.
- Notifications: in-app, plus push once VAPID keys are set (see README); SMS waits for a provider.
- Auth emails need a real SMTP provider in the hosted project, and there is no password-reset screen yet (DEPLOY.md).
- One availability range per weekday; split days (morning + evening) would need a second row per weekday.

## Platform layer (2026-11-27)

Migrations `20261127000001`–`000004`, tests `supabase/tests/platform.test.sql`, `e2e/platform.spec.ts`.

| Area | Tables / functions | Notes |
|---|---|---|
| Every licence class | `student_licences`, `licence_paths`, `lessons.licence_category`, `upgrade_licence`, `private.grade_ok`, `private.reduced_minimum` | Paths are transcribed by hand from the Ministry dataset text; confirm with an instructor. A passed test records the held licence. |
| Vehicles by class | `private.pick_vehicle`, `place_lesson` raises `vehicle_category` | Default vehicle is used only when it fits the class. |
| Schools | `schools`, `school_members`, `school_invites`, `vehicles.school_id`, `vehicle_board`, `school_overview` | Exclusion constraint `lessons_no_vehicle_overlap`; members see each other's names, never each other's students. |
| Documents | `documents` + private bucket `documents`, `doc_public_keys`, `doc_key_backups`, `publish_document_keys`, `document_recipients` (migration `…000005`) | End-to-end: per-file AES-256-GCM key wrapped (RSA-OAEP) for the student and their instructor only. Private keys stay in the browser's IndexedDB (non-extractable); a 128-bit paper recovery code unlocks an encrypted backup for a new device. Keys are published once and never replaced. Files saved before the change keep a server-readable `key` until the instructor opens them (best-effort re-wrap; not covered by a test). Not solved: nobody can reset a lost code, and a hostile server could still swap a public key before the first upload (no key fingerprint check yet). |
| Signatures | `sign_requests`, `sign_document` | Body hash checked on insert and at signing; rows are immutable once signed. |
| Language and delivery | `profiles.locale/notify_push/notify_sms`, `push_subscriptions`, `outbox`, `claim_outbox`, edge function `send-outbox` | Push needs VAPID keys + a schedule; SMS needs a provider (`sms.ts`). |
| Theory | `theory_attempts`, `public/theory/{he,ar,ru}.json` | Exam constants (30 / 26 / 40 min) are the commonly cited values, not verified against a primary source. |

i18n: `src/i18n/index.ts` (no dependency). Hebrew is the source; ar/ru fall back to Hebrew; `labels()` keeps the old `LICENCE_CATEGORIES[x]` style working. Direction flips at runtime (`html[dir]`); directional icons carry `.dir-icon`. Never select on the document direction through `:global()` or `:dir()` in a scoped style: it compiled to a bare `[dir=rtl]{transform:scaleX(-1)}` once and mirrored the whole app (`tests/unit/styles.spec.ts`).

## Pilot layer (2026-11-27)

Migrations `20261127000007_pilot.sql` and `20261127000008_hardening.sql`; tests `supabase/tests/{demo_data,import,join,pilot_ops,security,invite}.test.sql`, `e2e/pilot.spec.ts`.

| Area | Where | Notes |
|---|---|---|
| First day | `GettingStarted.vue`, `load_demo_data()` / `clear_demo_data()` (`is_demo` on students and vehicles) | Steps are derived from real data. Sample data uses a price of 180 when the instructor has none yet. |
| Import | `ImportStudentsSheet.vue`, `src/lib/importStudents.ts`, `import_students(jsonb)` | Paste from Excel/Sheets or CSV (UTF-8 or Windows-1255); duplicates by phone or ID are skipped. A general invite link now attaches to the imported row by phone. |
| Public join page | `/t/:slug`, `instructor_pages`, `public_instructor_page`, `request_to_join` (rate-limited), `join_requests`, `accept_join_request` | QR sticker from `src/lib/qr.ts` (own encoder). WhatsApp previews need server-side meta tags (not done). |
| Pilot ops | `FeedbackSheet.vue`, `src/lib/errorReporting.ts` → `feedback`, `client_errors` (30/hour per user) | |
| Privacy | `/privacy`, `/terms` (drafts pending legal review), consent at sign-up (`accept_terms`), `PrivacyCard.vue` (JSON export, deletion request) | Deletion is completed by the operator by hand. |
| Hardening | `20261127000008_hardening.sql` | PUBLIC no longer executes functions; anon executes exactly four entry points and reads no table; `students.profile_id` is writable only by `accept_invitation`. `security.test.sql` guards all of it. |
| Deploy | `DEPLOY.md`, `public/_headers`, `public/_redirects`, `vercel.json`, `npm run build:deploy`, `npm run preflight`, `npm run check:bundle` | CSP origin is filled at build time. |

## Team and one-tap messages (2026-11-27)

Migrations `20261127000009_team.sql`, `20261127000010_reminders.sql`; tests `supabase/tests/team.test.sql`, `e2e/team.spec.ts`, `e2e/quick-messages.spec.ts`.

- **Acting**: the client sends `x-acting-instructor` on REST/RPC calls (`src/lib/supabase.ts`); `private.acting_instructor()` honours it only for a school owner acting for their own `employee`. A migration-time rewrite turned every `instructor_id = auth.uid()` policy and the instructor RPCs into "the acting instructor", so nothing changes without the header and the owner sees one instructor at a time. Not covered: realtime (refetch instead), storage (student photos), documents and signatures (end-to-end keys stay with instructor + student).
- **Employees** cannot change their own prices (trigger, `hege:managed_by_school`). The owner can release an employee to partner; becoming an employee needs an employee invite (consent).
- **Team views**: `my_team()`, `team_day(date)`, `assign_student()` (future lessons move; a clash raises `slot_taken`).
- **Reminders**: `instructors.auto_reminder_hours`, `lessons.reminder_sent_at`, `private.send_due_reminders()` on pg_cron every 5 minutes, text in the student's language (`private.reminder_text`). Manual sends call `mark_reminder_sent`. Templates for one-tap messages live client-side in `src/lib/quickMessages.ts`, matching the server wording.
