<div align="center">

<img src="public/pwa-192.png" width="96" alt="Winker logo: a dashboard's pair of turn indicators" />

# וינקר · Winker

**לימוד נהיגה, בלי פקקים.** · *Driving lessons, no traffic jams.*

The app Israeli driving instructors run their whole business on, and their students book, practise and stay on track with.
Every licence class (car, motorcycle A2/A1/A, truck, bus, tractor), in Hebrew, Arabic and Russian.

[Screenshots](#screenshots) · [Features](#features) · [Run it locally](#run-it-locally) · [Quality](#quality) · [Deploy](#deploy)

<br />

<img src="docs/screenshots/01-splash.jpg" width="190" alt="Opening screen" />&nbsp;
<img src="docs/screenshots/03-dashboard.jpg" width="190" alt="Instructor dashboard" />&nbsp;
<img src="docs/screenshots/06-student-file.jpg" width="190" alt="Student file" />&nbsp;
<img src="docs/screenshots/09-join-page.jpg" width="190" alt="Public join page" />

</div>

<div dir="rtl">

**בעברית בקצרה:** וינקר היא אפליקציה למורי נהיגה ולתלמידים שלהם, לכל דרגות הרישיון. המורה מנהל יומן, תלמידים, דרישות לטסט, כלי רכב, כסף, מסמכים חתומים וצוות מורים. התלמיד קובע שיעורים לבד, מתרגל תיאוריה מהמאגר הרשמי ורואה את ההתקדמות שלו. בעברית, בערבית וברוסית.

</div>

---

## Screenshots

**The instructor's day**

| Today | Diary | Students | Student file |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/03-dashboard.jpg" width="200" alt="Dashboard" /> | <img src="docs/screenshots/04-diary.jpg" width="200" alt="Diary day view with summary" /> | <img src="docs/screenshots/05-students.jpg" width="200" alt="Student roster with progress lanes" /> | <img src="docs/screenshots/06-student-file.jpg" width="200" alt="Student file cockpit" /> |
| First steps, next lesson, what needs attention | Day summary, the road timeline, blocked time | Progress lanes, filters, join requests | Gauge, next lesson, balance, one-tap actions |

| Ready for the test | Team day | Sign in |
|:---:|:---:|:---:|
| <img src="docs/screenshots/07-readiness.jpg" width="200" alt="Pre-test requirements" /> | <img src="docs/screenshots/08-team-day.jpg" width="200" alt="Team day for a school owner" /> | <img src="docs/screenshots/02-sign-in.jpg" width="200" alt="Sign in" /> |
| Requirements, licence grades, age gate, theory | The owner's school at a glance | Every licence class on the opening board |

**The student's side**

| Home | Booking | Theory |
|:---:|:---:|:---:|
| <img src="docs/screenshots/10-student-home.jpg" width="200" alt="Student home" /> | <img src="docs/screenshots/11-booking.jpg" width="200" alt="Booking a lesson" /> | <img src="docs/screenshots/12-theory.jpg" width="200" alt="Theory practice" /> |
| Next lesson as a ticket, the road to the test | Only real free slots, nearest one first | The Ministry's official question bank |

**Public join page, three languages**

| עברית | Русский | العربية |
|:---:|:---:|:---:|
| <img src="docs/screenshots/09-join-page.jpg" width="200" alt="Join page in Hebrew" /> | <img src="docs/screenshots/13-join-page-ru.jpg" width="200" alt="Join page in Russian" /> | <img src="docs/screenshots/14-join-page-ar.jpg" width="200" alt="Join page in Arabic" /> |

---

## Features

**For the instructor**
- **Diary**: day road and week grid, lesson kinds (lesson, double, test prep, internal test, test), weekly series, blocked time, a vehicle per lesson, pick-up point, and a day summary (lessons, hours, expected income).
- **Students**: full file with photo, spoken language and restrictions; private notes; learning goals; lesson summaries; import a whole list by pasting from Excel or Google Sheets.
- **Every licence class**: 12 classes, licences already held, reduced minimums and seniority rules from the Ministry's data, moving a student to the next grade, and vehicles that must match the class.
- **Ready for the test**: requirements (green form, eye test, theory, lessons, internal test, fee, grade), the official age gate, a "who is ready" report and CSV export.
- **Vehicles**: plate lookup from data.gov.il, papers with expiry warnings, odometer and service book.
- **Money**: price per lesson, payments, discounts, balances, debts, a monthly report and CSV export.
- **One-tap messages**: payment request, lesson reminder, summary, running late, good luck. Written in the student's language, editable, sent in the app and/or WhatsApp. Automatic reminders X hours before each lesson.
- **Documents and signatures**: end-to-end encrypted files (the server holds ciphertext only) and remote signatures that keep the exact text and its hash.
- **Voice assistant**: "who's next?", "how many lessons today?", "call Noa".
- **A business page and digital business card** at `/<slug>` (e.g. `/dana-levi`): six looks (night, road, track, city, sunrise, paper), each with its own artwork when there is no cover photo, portrait and cover, services and prices, call / WhatsApp / save-contact / share, a card that flips to a QR code, and the join form (requests land on the roster). Built in a few minutes through a chat-style builder at `/i/page`; a draft previews only for its owner. The old `/t/<slug>` links redirect. A Cloudflare Pages function (`functions/[slug].js`) fills the page's name, headline and photo into the HTML so WhatsApp and Facebook link previews show the instructor.
- **Settings in categories**: `/i/settings` is a short list (profile, prices, booking, curriculum, reminders, business page, app, privacy), each opening on its own screen (`/i/settings/<section>`); the student account does the same (`/s/me/<section>`).
- **No price, no debt warning**: with a lesson price of 0, lessons carry no charge; Today says so, and after a price is set, Settings offers to apply it to the lessons recorded at 0.

- **Close a lesson in 15 seconds**: one sheet after the lesson: attended or not, skills that moved, a dictated summary that reaches the student, and the payment taken in the car.
- **Freed slots fill themselves**: students who want an earlier lesson hear about a cancellation at once, with booking opened on that time.
- **Quick search**: a student by name or any part of their phone, or any screen, from the search button or `/`.
- **Verified school**: link the licensed driving school you teach under from the Ministry of Transport registry; the server checks it and marks it verified when you are the listed manager.
- **Navigation**: one tap from a lesson to Waze or Google Maps at the pickup point; dictate lesson summaries and messages.

**For a driving school**
- Partners who share vehicles, and employed instructors whose diary, students and money the owner runs from a team switch.
- A team day across instructors, moving students between them, and a rule that one vehicle is never in two lessons at once.
- Per-employee permissions (money, adding students, settings), enforced in the database.

**For the student**
- Book, move and cancel within the instructor's rules; the next lesson as a ticket; progress toward the test.
- Theory practice and a 30-question mock exam on the official bank, read aloud, offline.
- Messages with the instructor and a translate button; sign documents on the phone.
- "On my way", "5 / 10 min late", "I'm here" in one tap before a lesson; the instructor sees it on the next-lesson card.
- "I want an earlier lesson": a switch that brings freed slots straight to the phone.

**Everywhere**
- A welcome tour over the live screens for instructors and students, once on first sign-in and again from settings.
- Hebrew, Arabic and Russian, right-to-left and left-to-right, every screen checked at 360, 390 and 430px.
- Installable PWA with an install button, push notifications that open the right screen, a device-permissions panel, offline banner, reduced motion.
- Security: row-level security everywhere, write throttles, Cloudflare Turnstile on sign-in/sign-up/reset, strict CSP, an accessibility statement.

## Tech

| | |
|---|---|
| App | Vue 3 + TypeScript, Vite, Tailwind 4, Pinia, Vue Router, `vite-plugin-pwa`, Lucide icons |
| Backend | Supabase: Postgres with row-level security on every table, SECURITY DEFINER RPCs that own the rules, Realtime, Storage, pg_cron, one Edge Function (`send-outbox`) |
| Open data | data.gov.il: licence rules, vehicle registries, the theory question bank in three languages |
| Tests | pgTAP, Vitest, Playwright, and a layout audit that checks every screen in three languages and three widths |

The database owns the rules: double booking, notice periods, limits, vehicle overlap and who may see what are enforced in Postgres, not only in the UI.

## Run it locally

```bash
npm install
npx supabase start -x imgproxy,studio,edge-runtime,logflare,vector,supavisor   # needs Docker
npx supabase db reset          # migrations + demo seed
cp .env.example .env.local     # paste the anon key from `npx supabase status`
npm run dev                    # http://localhost:5173
```

Demo accounts (password `Hege-demo-2026!`, local only):

| Account | Who |
|---|---|
| `dana@hege.test` | Instructor and school owner. Diary, students, vehicles, money; the team switch runs Avi's diary |
| `avi@hege.test` | Motorcycle instructor employed by Dana |
| `noa@hege.test` | Student, ready for the test, test booked |
| `omer@hege.test` | Student who just started and owes money |
| `itai@hege.test` | Student, manual car, paid ahead |
| `gal@hege.test` | Motorcycle student (A1, already holds A2) |

Public pages: `/dana-levi` (business page; `/t/dana-levi` redirects), `/join/demo-invite-yael-token` (student invite), `/school/demo-employee-invite` (employee invite).

Accounts on a hosted project: `npm run user:create -- --help` (instructors, employees, students; see [`DEPLOY.md`](DEPLOY.md) §13).

## Quality

```bash
npm run preflight              # typecheck, lint, unit tests, build, bundle secret check
npm run test:db                # pgTAP (security, booking, schools, team, documents, pilot…)
npm run test:e2e               # Playwright against the local stack (reset the seed first)
npm run screens                # screenshots + the three-language layout audit
```

At the time of writing: 344 database tests, 220 unit tests, 34 end-to-end tests, and 0 layout findings across every screen and every tour stop in Hebrew, Arabic and Russian at 360, 390 and 430px.

## Deploy

[`DEPLOY.md`](DEPLOY.md) is the step-by-step runbook: Supabase project, auth and SMTP, static hosting with security headers and a CSP, a smoke test, and the queries for feedback, errors and deletion requests. The service-role key never reaches the app; `npm run check:bundle` fails the build if it does.

Not yet connected: an SMS provider (the seam is `supabase/functions/send-outbox/sms.ts`), a custom SMTP sender for email, and the Google sign-in provider (the button appears with `VITE_GOOGLE_AUTH=1`).

## Project layout

```
src/
  views/          instructor, student, auth, public and legal screens
  components/     ui kit, calendar, platform (documents, theory, voice), pilot, team, quick messages
  lib/            data access, crypto, i18n helpers, templates
  i18n/           he / ar / ru strings, one file per area
supabase/
  migrations/     schema, rules and RPCs, in order
  tests/          pgTAP
  functions/      send-outbox (push / SMS)
e2e/              Playwright tests
scripts/          layout audit, screenshots, data.gov.il sync, deploy helpers
```

More: [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) for the architecture and the decisions behind it.
