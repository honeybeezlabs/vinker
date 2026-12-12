# Deploying וינקר (Winker) for the pilot

A copy-paste runbook: an empty Supabase project, a static host, a domain, a smoke test. Budget: under an hour.
Commands run from the repo root. Supabase CLI flags were checked against the CLI in `node_modules` (v3.1.0).

> **Read this first.** In this CLI version `db push`, `migration list`, `db dump` and `db query` target the
> **local** stack by default. Every command below that must hit the real project carries `--remote`.
> Never pass `--include-seed`: `supabase/seed.sql` creates demo accounts with a public password.

You need: a Supabase account, a Cloudflare account (or Netlify), a domain you control (optional for day one),
an SMTP provider for auth emails (see step 6), and a password manager for the database password.

---

## 0. Preflight (2 min)

```bash
npm ci
npm run preflight          # typecheck, lint, unit tests, build, bundle secret scan: must end with PREFLIGHT PASS
npm run preflight -- --db  # optional: also the pgTAP suite against the local stack
```

Do not deploy on a FAIL. The two hardening items found before the pilot (anon EXECUTE through the PUBLIC default;
`students.profile_id` writable by an instructor) are closed by `20261127000008_hardening.sql`, which `db push` applies
with the rest; section 7 of `supabase/tests/security.test.sql` guards them.

## 1. Create the Supabase project (5 min)

1. https://supabase.com/dashboard → **New project**.
2. Name: `winker`. Region: an EU region; Frankfurt (`eu-central-1`) is the nearest to Israel.
3. Generate a strong database password and store it in your password manager. You need it for `link` and `db push`.
4. Wait until the project is ready, then copy the **project ref** (the `<ref>` in `https://<ref>.supabase.co`).

CLI alternative (same result):

```bash
npx supabase login
npx supabase projects create winker --region eu-central-1 --org-id <org-id> --db-password '<db-password>'
```

## 2. Link and push the schema (5 min)

```bash
npx supabase login
npx supabase link --project-ref <ref>                  # may ask for the database password
npx supabase db push --remote --dry-run                # lists the migrations it would apply: all of supabase/migrations
npx supabase db push --remote                          # applies them (add -p '<db-password>' if it asks)
npx supabase migration list --remote                   # every local migration shows a remote version too
```

Do **not** run `supabase config push`: `supabase/config.toml` is the local dev config (site URL `localhost`,
email confirmations off) and would overwrite the production auth settings.

## 3. Verify the database (3 min)

Dashboard → **SQL Editor**, run each query. Every one must return what the comment says.

```sql
-- No table without row level security (expect 0 rows)
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;

-- Storage buckets come from the migrations: expect avatars | false, documents | false and pages | true (business-page photos are public by design)
select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id;

-- No demo data leaked into production (expect 0)
select count(*) from auth.users where email like '%@hege.test';

-- Every SECURITY DEFINER function pins search_path (expect 0 rows)
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private') and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
```

Then Dashboard → **Advisors → Security Advisor**, run it, read anything marked as an error.
Dashboard → **Project Settings → Data API**: exposed schemas are `public` and `graphql_public`. `private` must **not** be listed.

### pg_cron (automatic lesson reminders)

`20261127000010_reminders.sql` runs `create extension if not exists pg_cron` and schedules `winker-lesson-reminders`
every 5 minutes. On a hosted project, check it after `db push`: `select jobname, schedule from cron.job;` should list it.
If the extension is not allowed on your plan, enable it under Database → Extensions and rerun that migration's last line.

## 4. Copy the browser key (1 min)

Dashboard → **Project Settings → API Keys**. Copy:

- the project URL `https://<ref>.supabase.co`;
- the **anon** key (legacy JWT tab) or the **publishable** key (`sb_publishable_…`). Both are browser-safe.

Never copy the `service_role` key or an `sb_secret_…` key anywhere near the app. `npm run check:bundle` fails the
build if one ends up in `dist/`.

## 5. Auth URL settings (3 min)

Dashboard → **Authentication → URL Configuration**:

- **Site URL**: `https://<your-domain>` (until the domain is live: `https://winker.pages.dev`, the Pages URL from step 8).
  Confirmation emails link back here, so it must be the real app origin.
- **Redirect URLs**: add `https://<your-domain>/**` and `https://winker.pages.dev/**` (this covers `/reset`, where the "forgot password" email lands).

## 6. Auth provider, email and rate limits (8 min)

Dashboard → **Authentication → Sign In / Providers → Email**:

- Email provider **on**, **Confirm email on**, **Secure email change on**.
- Minimum password length: 8, the same as the app (the sign-up hint and the reset screen say 8).
- **Allow new users to sign up: on.** Instructors sign up themselves and students sign up through their invitation link.
- Anonymous sign-ins **off**; phone provider **off** (SMS is not built yet).

Dashboard → **Authentication → Emails → SMTP Settings**: set up a custom SMTP sender (any transactional email
provider; sender like `no-reply@<your-domain>`, with SPF/DKIM set at the provider). Supabase's built-in sender is
meant for testing: it is heavily rate-limited and may only deliver to your own team's addresses. With confirmations
on and no working SMTP, nobody can finish signing up. Send yourself a test sign-up before the pilot.
Optionally translate the "Confirm signup" template into Hebrew (Authentication → Emails → Templates).

Dashboard → **Authentication → Rate Limits**: review each limit for a pilot of a few instructors and their students.
Keep sign-up/sign-in and verification limits modest (they stop password guessing and signup spam); raise "emails sent
per hour" only as far as your SMTP plan allows. Auth also has its own CAPTCHA option (Attack Protection) if spam shows up.

Database → **Settings**: if offered, turn on **Enforce SSL** for database connections.

## 7. Build (3 min)

```bash
cat > .env.production.local <<'EOF'
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-or-publishable-key>
VITE_VAPID_PUBLIC_KEY=
EOF
npm run build:deploy
```

`build:deploy` = typecheck + `vite build` → `scripts/write-headers.mjs` (fills the Supabase origin into the CSP in
`dist/_headers`, refuses a non-https URL) → `scripts/check-bundle.mjs` (fails on any service-role key, JWT secret,
`sb_secret_` key, private key or connection string). `.env.production.local` is git-ignored; it holds no secret anyway.
Push notifications stay off until `VITE_VAPID_PUBLIC_KEY` is set (README, "Turning on push and SMS").

## 8. Deploy to Cloudflare Pages (preferred, 8 min)

**Option A, direct upload from this machine** (no Git remote needed):

```bash
npx wrangler login
npx wrangler pages project create winker --production-branch master
npx wrangler pages deploy dist --project-name winker --branch master
```

The project is served at `https://winker.pages.dev` (if the name is taken, Cloudflare gives another subdomain:
use that one in step 5). Redeploy = steps 7 and the last command again.

**Option B, Git integration** (builds on every push): Dashboard → **Workers & Pages → Create → Pages → Connect to Git**.

- Build command: `npm run build:deploy`
- Build output directory: `dist`
- Environment variables (Production): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Node 22 comes from `.node-version`).

Cloudflare reads `dist/_headers` and `dist/_redirects`. It may log "infinite loop detected" for the `_redirects` line
and ignore it: harmless, Pages already serves `index.html` for unknown paths when there is no `404.html`.

**Netlify instead**: app.netlify.com → **Add new site → Import an existing project** (build command
`npm run build:deploy`, publish directory `dist`, the same two environment variables), or **Deploy manually** and drop the
`dist/` folder built in step 7. Netlify reads the same `_headers` and `_redirects`.

**Vercel instead**: `vercel.json` carries the same headers, but Vercel reads them from the repo, not from the build, so
fill the placeholder once and commit: `VITE_SUPABASE_URL=https://<ref>.supabase.co node scripts/write-headers.mjs --vercel`.

## 9. Custom domain and HTTPS (5 min + DNS time)

Cloudflare: **Workers & Pages → winker → Custom domains → Set up a custom domain** → `app.<your-domain>`.
If the domain's DNS is on Cloudflare the record is created for you; otherwise add the `CNAME app → winker.pages.dev`
it shows at your DNS provider. The certificate is issued automatically; wait until the domain shows **Active**.
(Netlify: Domain management → Add a domain; same idea.)

Then go back to step 5 and make the custom domain the **Site URL**.

The app sends `Strict-Transport-Security: max-age=31536000; includeSubDomains`: once a browser has seen it, that host
and its subdomains are HTTPS-only for a year. Serve the app on its own subdomain (`app.…`), not on an apex that has
plain-HTTP subdomains.

## 10. Smoke test (10 min)

Headers first:

```bash
curl -sI https://app.<your-domain>/ | grep -iE 'content-security-policy|strict-transport|x-content-type|referrer-policy|permissions-policy|cache-control'
curl -sI https://app.<your-domain>/i/students | head -1     # 200 (SPA fallback), not 404
curl -sI https://app.<your-domain>/sw.js | grep -i cache-control         # no-cache
```

The CSP must show `https://<ref>.supabase.co` and `wss://<ref>.supabase.co`, never `__SUPABASE_ORIGIN__`.

Then on a phone (and with the desktop browser console open: **any CSP violation in the console is a bug**):

- [ ] Sign up as an instructor with a real address → the confirmation email arrives → the link lands on the app, signed in.
- [ ] Onboarding: hours, price, a vehicle (try the plate lookup: it calls `data.gov.il`).
- [ ] "Load sample data", look around, "Clear sample data".
- [ ] Add a student → copy the invitation → open it in a private window → sign up as the student → linked.
- [ ] Book a lesson from the student; it appears in the instructor diary live (Realtime over `wss://`).
- [ ] A message both ways; the student profile photo shows.
- [ ] Documents: set up the document key, upload a photo (camera permission) and a PDF; the PDF preview opens.
- [ ] Theory: practice a few questions, including one with a picture (`www.gov.il`).
- [ ] Voice assistant: the microphone permission prompt appears and it answers.
- [ ] Public page: set a slug, open `/t/<slug>` signed out, send a join request, accept it as the instructor.
- [ ] Send feedback from the app; it shows in the query in step 12.
- [ ] Reload on a deep link (`/i/students`), install to the home screen, switch to Arabic and to Russian.
- [ ] `select count(*) from public.client_errors;` is 0, or each row is understood.

Delete the test accounts afterwards (step 12, deletion).

If a CSP violation blocks something you cannot fix in time, temporarily rename the header to
`Content-Security-Policy-Report-Only` in `public/_headers`, redeploy, and fix the cause before widening the policy.

## 11. Backups

Dashboard → **Database → Backups** shows what your plan includes: scheduled daily backups and/or Point-in-Time Recovery
(an add-on). Check which one is active for this project before the pilot starts; do not assume. What is listed there can be
restored from the dashboard (PITR also from the CLI: `npx supabase backups restore --timestamp <unix-seconds>`).

Keep your own copy as well, e.g. weekly and before every migration:

```bash
npx supabase db dump --remote -f backups/$(date +%F)-schema.sql
npx supabase db dump --remote --data-only --use-copy -f backups/$(date +%F)-data.sql
```

These files contain the pilot's personal data (names, phones, ID numbers). Keep them on an encrypted disk, never in
Git (`backups/` is git-ignored), and delete old ones. Database backups do not contain the files in Storage; the
`documents` bucket holds only ciphertext that is useless without the users' keys, but the `avatars` bucket holds photos.

## 12. Running the pilot: where things show up

Dashboard → **SQL Editor** (runs as the owner, bypasses RLS). Dashboard → **Table Editor** shows the same tables.

```sql
-- Who signed up, confirmed, and how far they got
select u.created_at, u.email, u.email_confirmed_at is not null as confirmed, p.role, p.full_name,
       p.terms_version, (select count(*) from public.students s where s.instructor_id = u.id and not s.is_demo) as students
from auth.users u left join public.profiles p on p.id = u.id
order by u.created_at desc;

-- Feedback, newest first
select f.created_at, p.full_name, f.role, f.screen, f.mood, f.message, f.locale, f.app_version
from public.feedback f join public.profiles p on p.id = f.profile_id
order by f.created_at desc limit 100;

-- Client errors in the last 7 days, grouped
select left(message, 160) as message, count(*) as times, count(distinct profile_id) as users,
       max(created_at) as last_seen, min(url) as example_url, min(app_version) as version
from public.client_errors where created_at > now() - interval '7 days'
group by 1 order by times desc;

-- Deletion requests waiting for you
select d.requested_at, d.profile_id, u.email, p.full_name, p.role, d.reason
from public.deletion_requests d join public.profiles p on p.id = d.profile_id join auth.users u on u.id = d.profile_id
order by d.requested_at;

-- Join requests per instructor (spam check on the public pages)
select i.instructor_id, count(*) filter (where jr.created_at > now() - interval '1 day') as last_day, count(*) as total
from public.join_requests jr join public.instructor_pages i on i.instructor_id = jr.instructor_id
group by 1 order by 2 desc;
```

**Handling a deletion request** (look the person up with the query above first):

- *An instructor*: Dashboard → **Storage** → delete the folder named after their `profile_id` in `documents` and in
  `avatars`. Then **Authentication → Users** → the user → **Delete user**. That cascades to every row they own
  (students, lessons, money, notes, documents, messages, school, public page, the request itself).
- *A student*: **Authentication → Users → Delete user** removes their account, profile, keys, push subscriptions and the
  messages they sent. The instructor's record of them (name, phone, lessons, payments) stays with the instructor,
  unlinked. If that should go too, the instructor deletes the student in the app, and you delete the
  `<instructor_id>/<student_id>/` folder in `documents` and `<instructor_id>/<student_id>.*` in `avatars`.

## 13. Creating the first instructor accounts

Recommended: send each pilot instructor `https://app.<your-domain>/auth` and let them sign up with their own email and
password. They confirm the email and land in onboarding. Check them in the first query of step 12
(`role = instructor` once onboarding is done).

**Ready-made accounts, from this machine.** `npm run user:create` makes a confirmed account that is ready to sign in
(no email needed), through the same database functions the app uses:

```bash
# an instructor (default hours Sun-Thu 08:00-20:00, Fri 08:00-13:00; they change it in settings)
npm run user:create -- --env <keys file> --role instructor --email dana@example.com --name "דנה לוי" --phone 0521234567 --price 180 --business-id 123456782
# an employed instructor or a partner in an existing school
npm run user:create -- --env <keys file> --role instructor --email avi@example.com --name "אבי גולן" --school-owner dana@example.com --as employee
# a student of an instructor
npm run user:create -- --env <keys file> --role student --email noa@example.com --name "נועה כהן" --instructor dana@example.com --class B
```

The keys file holds the project URL (or `supabase_project_id`), the browser key and the **server key**
(`SUPABASE_SECRET_KEY` / `supabase_secret_key`). Keep that file on your own machine; it is never part of the app.
The password is typed twice and never shown, or `--generate` prints a strong one once on the terminal. Nothing is
saved. If a step fails, the half-made account is deleted, so the command can simply run again. `--business-id` (ח.פ / עוסק מורשה) is checked against the Israeli check digit before anything is created and is
stored in `instructor_business`, readable by that instructor only. The person accepts the
terms on first sign-in, and the welcome tour starts on their home screen.

Prefer self sign-up over the dashboard's **Invite user**. If you do invite or create someone, they set their own password
with "שכחתי סיסמה" on the sign-in screen: the email links to `/reset` (needs working SMTP, step 6, and the redirect URLs,
step 5). Password minimum is 8 characters in the app; set the same in step 6.

## 14. Rollback

- **Frontend**: Cloudflare → Workers & Pages → winker → **Deployments** → a previous deployment → **Rollback to this
  deployment** (Netlify: Deploys → a previous deploy → **Publish deploy**; Vercel: **Instant Rollback**). `index.html`,
  `sw.js` and the manifest are served `no-cache`, so phones pick the rolled-back version up on their next launch.
- **Database**: migrations are forward-only. To undo a bad migration, write a new migration that reverses it, test it
  locally (`npx supabase db reset` + `npx supabase test db`), then `npx supabase db push --remote`. If the history table
  disagrees with reality, `npx supabase migration repair <version> --status reverted --remote` fixes only the history,
  not the schema.
- **Data loss or corruption**: restore from Database → Backups (or PITR to a moment before the incident). A restore
  replaces everything written since, so export what you need first (`db dump --remote --data-only`).

## 15. What runs where (hosted, 2026-12-01)

- **Push**: the `send-outbox` edge function (deployed with `--no-verify-jwt`) holds `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `APP_URL` and `OUTBOX_TOKEN` as function secrets. pg_cron job
  `winker-send-outbox` runs `private.kick_outbox()` every minute; it reads `project_url` and `outbox_token`
  from Vault and calls the function through pg_net only when something is queued. The app gets the public
  key as `VITE_VAPID_PUBLIC_KEY`. Rotating: generate a new pair (`npx web-push generate-vapid-keys`), set
  both secrets, rebuild with the new public key; existing subscriptions must re-subscribe.
- **Registry check**: the `verify-school` edge function (JWT required) reads the Ministry of Transport's
  driving-school registry on data.gov.il and writes `instructor_registry`.
- **Bot check**: Cloudflare Turnstile widget "Winker sign-in" (managed, domains vinker.honeybeez.io and
  vinker-a31.pages.dev). The site key is `VITE_TURNSTILE_SITE_KEY`; the secret is in Supabase
  (Authentication → Attack Protection, provider Turnstile). To switch it off in an emergency:
  `PATCH /v1/projects/<ref>/config/auth {"security_captcha_enabled": false}` or the dashboard toggle.
  `npm run user:create` is unaffected (it signs the new account in with a one-time link).

## 16. Turning on Google sign-in

1. Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** (Web application).
   Authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → Sign In / Providers → **Google**: paste the client ID and secret, enable.
3. Add `VITE_GOOGLE_AUTH=1` to `.env.production.local`, `npm run build:deploy`, deploy.
