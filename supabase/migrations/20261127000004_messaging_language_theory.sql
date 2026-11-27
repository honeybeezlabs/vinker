-- Language, push / SMS delivery, and theory practice.
--
-- * Each user picks the app language (Hebrew, Arabic, Russian).
-- * Every in-app notification can also go out by push and/or SMS. Delivery is an outbox:
--   a trigger queues a row per channel the recipient enabled; the `send-outbox` edge function
--   drains it. Push is free (Web Push, VAPID); SMS needs a paid provider, plugged in there.
-- * Theory practice runs on the Ministry's official question bank in the browser; each finished
--   round is saved so the instructor sees how ready the student is for the theory exam.

alter table public.profiles
  add column locale text not null default 'he' check (locale in ('he', 'ar', 'ru')),
  add column notify_push boolean not null default true,
  add column notify_sms boolean not null default false;

-- A new account keeps the language it signed up in (sent as user metadata `locale`).
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, phone, locale)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    case when new.raw_user_meta_data ->> 'locale' in ('he', 'ar', 'ru') then new.raw_user_meta_data ->> 'locale' else 'he' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- ============================================================== outbox

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%'),
  p256dh text not null,
  auth text not null,
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "push_subscriptions: own" on public.push_subscriptions
  for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
grant select, insert, update, delete on public.push_subscriptions to authenticated;

create table public.outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references public.notifications (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('push', 'sms')),
  locale text not null default 'he',
  payload jsonb not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index outbox_queued_idx on public.outbox (created_at) where status = 'queued';
-- Service role only: no policies, no grants to app users.
alter table public.outbox enable row level security;

create or replace function private.enqueue_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  v_payload jsonb;
begin
  select * into p from public.profiles where id = new.recipient_id;
  if not found then return new; end if;
  v_payload := jsonb_build_object('kind', new.kind, 'title', new.title, 'body', new.body, 'params', new.params,
                                  'lesson_id', new.lesson_id, 'student_id', new.student_id, 'phone', p.phone);
  if p.notify_push and exists (select 1 from public.push_subscriptions where profile_id = p.id) then
    insert into public.outbox (notification_id, profile_id, channel, locale, payload) values (new.id, p.id, 'push', p.locale, v_payload);
  end if;
  if p.notify_sms and p.phone is not null then
    insert into public.outbox (notification_id, profile_id, channel, locale, payload) values (new.id, p.id, 'sms', p.locale, v_payload);
  end if;
  return new;
end $$;
create trigger notifications_enqueue after insert on public.notifications
  for each row execute function private.enqueue_notification();

-- The edge function claims a batch atomically, so two runs never send the same message.
create function public.claim_outbox(p_limit int default 50)
returns setof public.outbox
language sql security definer set search_path = '' as $$
  update public.outbox o set attempts = o.attempts + 1
  where o.id in (select id from public.outbox where status = 'queued' and attempts < 5 order by created_at limit p_limit for update skip locked)
  returning o.*;
$$;
revoke execute on function public.claim_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_outbox(int) to service_role;

-- Lesson notifications now carry their facts as params too.
create or replace function private.notify_lesson() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  s public.students;
  v_to uuid;
  v_to_student boolean;
  v_when text;
  v_kind text;
  v_title text;
begin
  if v_actor is null then return new; end if;
  select * into s from public.students where id = new.student_id;
  v_to_student := (v_actor = new.instructor_id);
  v_to := case when v_to_student then s.profile_id else new.instructor_id end;
  if v_to is null then return new; end if;
  v_when := to_char(new.starts_at at time zone 'Asia/Jerusalem', 'DD.MM') || ' בשעה ' ||
            to_char(new.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI');

  if tg_op = 'INSERT' then
    v_kind := 'lesson_booked';
    v_title := case when v_to_student then 'נקבע לך שיעור' else s.full_name || ' · שיעור חדש' end;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    v_kind := 'lesson_cancelled';
    v_title := case when v_to_student then 'השיעור בוטל' else s.full_name || ' · ביטול שיעור' end;
  elsif new.starts_at <> old.starts_at then
    v_kind := 'lesson_moved';
    v_title := case when v_to_student then 'השיעור הועבר' else s.full_name || ' · העברת שיעור' end;
  elsif v_to_student and new.result is distinct from old.result and new.result is not null then
    v_kind := 'test_result';
    v_title := case when new.result = 'pass' then 'עברת! כל הכבוד' else 'תוצאת המבחן עודכנה' end;
  elsif v_to_student and new.summary is distinct from old.summary and new.summary is not null then
    v_kind := 'lesson_summary';
    v_title := 'סיכום שיעור חדש';
  else
    return new;
  end if;

  insert into public.notifications (recipient_id, kind, title, body, lesson_id, student_id, params)
  values (v_to, v_kind, v_title, v_when, new.id, new.student_id,
          jsonb_build_object('to_student', v_to_student, 'student_name', s.full_name, 'starts_at', new.starts_at, 'result', new.result));
  return new;
end $$;

-- ======================================================== theory practice

create table public.theory_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  category text not null,
  total int not null check (total between 1 and 100),
  correct int not null check (correct between 0 and 100),
  exam boolean not null default false,  -- a full 30-question timed mock exam
  seconds int check (seconds is null or seconds between 0 and 7200),
  created_at timestamptz not null default now(),
  check (correct <= total)
);
create index theory_attempts_student_idx on public.theory_attempts (student_id, created_at desc);
alter table public.theory_attempts enable row level security;
create policy "theory_attempts: student own" on public.theory_attempts
  for all to authenticated
  using (student_id = (private.my_student()).id)
  with check (student_id = (private.my_student()).id);
create policy "theory_attempts: instructor reads" on public.theory_attempts
  for select to authenticated using (student_id in (select id from public.students where instructor_id = auth.uid()));
grant select, insert on public.theory_attempts to authenticated;
