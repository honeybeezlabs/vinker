# וינקר — Winker

Scheduling for Israeli driving instructors and their students, for every licence class (car, motorcycle A2/A1/A, truck, bus, tractor). A mobile-first PWA on Vue 3 + Supabase, in Hebrew, Arabic and Russian. (The repo and internal identifiers still say `hege`, the working name.)

## Run it locally

```bash
npm install
npx supabase start          # local Postgres, Auth, Realtime (needs Docker)
npx supabase db reset       # applies the migration and the demo seed
cp .env.example .env.local  # paste the anon key printed by `npx supabase status`
npm run dev                 # http://localhost:5173
```

Demo accounts (password `Hege-demo-2026!`):

| Account | Who | What you see |
|---|---|---|
| `dana@hege.test` | Instructor, three vehicles | The whole desk: diary, students, tests, vehicles, money, reports |
| `noa@hege.test` | Student, 28 lessons done | Ready for the test, test booked in five days, summaries from the instructor |
| `omer@hege.test` | Student, just started | Owes money, theory still missing |
| `itai@hege.test` | Student, mid-course, manual car | Paid for a block up front, so a credit balance |
| `avi@hege.test` | Motorcycle instructor in Dana's school | Gal (A1, already holds A2, so the minimum is 8), the shared Kia tomorrow |
| `gal@hege.test` | Student, A1 | Theory practice in the motorcycle bank |

Avi is Dana's **employee**: signed in as Dana, use the team switch to run Avi's diary; signed in as Avi, see it as the employed instructor.

Dana owns the school "בית הספר לנהיגה לוי"; the instructor invite is `/school/demo-school-invite`. Omer has a health declaration waiting for his signature; Noa signed her service agreement.

The invite link for the not-yet-joined motorcycle student is `/join/demo-invite-yael-token`.

## What it does

- **Diary**: day road and week grid, lesson kinds (lesson, double, test prep, internal test, licence test), weekly series, vehicle per lesson, pick-up point, vehicle filter.
- **Students**: full file (ID number, birth date, address, licence category, transmission, status, own price and lesson target), private notes timeline, learning goals, lesson summaries.
- **Tests**: the pre-test requirements report ("who is ready"), test list, results, pass rate, CSV export.
- **Vehicles**: plate, papers with expiry warnings, odometer, service book, the week's lessons per vehicle.
- **Money**: price per lesson, payments/charges/discounts, balance per student, debts with a WhatsApp nudge, monthly report, CSV export. No invoices or card processing.
- **Alerts and notifications**: papers about to expire, results to enter, students ready with no test booked, debts, birthdays; an in-app feed when the other side books, moves or cancels; WhatsApp reminders for tomorrow.
- **Student app**: book (single or double, with pick-up), progress toward the test, requirements, goals, summaries, rating, balance.
- **Every licence class**: 12 classes; licences already held, reduced minimums and seniority preconditions from the Ministry's rules; moving a student to the next grade; vehicles must match the class; a curriculum per vehicle type.
- **Driving school**: several instructors, shared vehicles, a vehicle board, and a database rule that one vehicle is never in two lessons at once.
- **Documents and signatures**: files are end-to-end encrypted. A file key (AES-256-GCM) is wrapped for exactly two public keys, the student's and their instructor's; private keys are made in the browser and stay on the device, with a one-time paper recovery code for a new device. The server holds only ciphertext, wrapped keys and a backup that is useless without the code. Remote signatures store the exact text, its SHA-256 and the drawn signature.
- **Theory**: the Ministry's official question bank (he/ar/ru, `public/theory/`, refreshed by `node scripts/sync-theory.mjs`), practice and a 30-question mock exam, read-aloud, offline; the instructor sees the results.
- **Student profile and messages**: photo (private `avatars` bucket, resized in the browser), spoken language, restrictions ("automatic only" warns when a manual vehicle is booked); an instructor ↔ student chat, live, with a notification per message. A "translate" action on messages and lesson summaries uses the browser's on-device Translator API (Chrome desktop) or, elsewhere, opens Google Translate's free page; text leaves the device only on that tap.
- **Voice assistant** for the instructor (Web Speech): next lesson, today's count, a student's next lesson, call, pinned notes.
- **Languages**: Hebrew, Arabic, Russian (LTR). Strings live in `src/i18n/<locale>/<namespace>.json`; `tests/unit/i18n.spec.ts` fails when a key is missing.

- **Pilot**: a first-steps card and one-tap sample data for a new instructor; student import from Excel/CSV; a public join page per instructor (`/t/<slug>`, with a QR sticker) and join requests on the roster; in-app feedback and error reports; privacy and terms drafts with consent at sign-up; data export and deletion requests.

- **One-tap messages**: payment request, lesson reminder, lesson summary, running late, good luck: generated in the student's language, editable, sent in the app and/or WhatsApp. Automatic reminders X hours before each lesson (pg_cron every 5 minutes, students in the app).
- **Team**: a school owner employs instructors and runs their diaries, students and money from a team switch, with a team day view and moving students between instructors. Employed instructors cannot change the prices the school sets. Partners (the other role) stay independent.

## Checks

```bash
npm run typecheck && npm run lint && npm run build
npm run test:unit    # Vitest
npm run test:db      # pgTAP: booking, school layer, platform, profile + messages (supabase test db)
npm run test:e2e     # Playwright, runs against the local stack (reset the seed first: the document-key test needs accounts with no keys yet)
npm run screens      # screenshots + the layout audit (every screen, he/ar/ru, 360/390/430 → /tmp/hege-audit.json)
```

## Deploying

The full runbook is `DEPLOY.md` (Supabase project, auth settings, static hosting with security headers, smoke test, owner queries for feedback and errors). The short version:

1. Create a Supabase project, `npx supabase link`, `npx supabase db push`.
2. In Auth settings enable email confirmations and set the site URL to the app's origin.
3. Build with `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` and host `dist/` on any static host over HTTPS (required for install prompts).

The service role key is never used by the app.

### Turning on push and SMS (not done yet)

1. VAPID keys, once: `npx web-push generate-vapid-keys` (never commit them).
2. App: `VITE_VAPID_PUBLIC_KEY=<public>` in the build env. Until then the settings card says push is not configured.
3. Function secrets: `supabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… APP_URL=https://…`, then `supabase functions deploy send-outbox`.
4. Run it every minute with `pg_cron` + `pg_net` (a POST to `/functions/v1/send-outbox` with the service role key from Vault).
5. SMS: implement `SmsProvider` in `supabase/functions/send-outbox/sms.ts`. Until then SMS rows are marked `skipped`.

See `IMPLEMENTATION_PLAN.md` for the architecture and scope.
