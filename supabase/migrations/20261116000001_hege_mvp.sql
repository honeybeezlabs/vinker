-- Hege MVP schema. One instructor, their students, their lessons.
-- Scheduling writes go through the RPCs at the bottom; the exclusion
-- constraints on lessons are the last line of defence against double booking.

create extension if not exists btree_gist with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

create type public.user_role as enum ('instructor', 'student');
create type public.lesson_status as enum ('scheduled', 'cancelled');

-- ---------------------------------------------------------------- people

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or phone ~ '^\+972[0-9]{8,9}$'),
  role public.user_role,
  created_at timestamptz not null default now()
);

create table public.instructors (
  id uuid primary key references public.profiles (id) on delete cascade,
  lesson_minutes int not null default 40 check (lesson_minutes between 20 and 180),
  buffer_minutes int not null default 0 check (buffer_minutes between 0 and 60),
  min_notice_hours int not null default 12 check (min_notice_hours between 0 and 168),
  max_days_ahead int not null default 21 check (max_days_ahead between 1 and 90),
  cancel_notice_hours int not null default 24 check (cancel_notice_hours between 0 and 168),
  created_at timestamptz not null default now()
);

create table public.instructor_availability (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time time not null,
  end_time time not null,
  unique (instructor_id, weekday),
  check (end_time > start_time)
);

create table public.blocked_times (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text check (reason is null or char_length(reason) <= 120),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index blocked_times_range_idx on public.blocked_times
  using gist (instructor_id, tstzrange(starts_at, ends_at, '[)'));

-- A student record belongs to one instructor. profile_id is null until the
-- student accepts an invitation; the instructor can schedule for them before that.
create table public.students (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  profile_id uuid unique references public.profiles (id) on delete set null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  phone text check (phone is null or phone ~ '^\+972[0-9]{8,9}$'),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now()
);
create index students_instructor_idx on public.students (instructor_id, created_at desc);

-- Instructor-only notes live in their own table so row security can hide them
-- from the student entirely.
create table public.student_notes (
  student_id uuid primary key references public.students (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 4000),
  updated_at timestamptz not null default now()
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  student_id uuid references public.students (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index invitations_instructor_idx on public.invitations (instructor_id, created_at desc);

-- --------------------------------------------------------------- lessons

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.lesson_status not null default 'scheduled',
  note text check (note is null or char_length(note) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Final guard: an instructor never holds two live lessons that overlap.
  constraint lessons_no_instructor_overlap exclude using gist (
    instructor_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status = 'scheduled'),
  -- A student cannot sit in two lessons at once.
  constraint lessons_no_student_overlap exclude using gist (
    student_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status = 'scheduled')
);
create index lessons_instructor_time_idx on public.lessons (instructor_id, starts_at);
create index lessons_student_time_idx on public.lessons (student_id, starts_at);

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger lessons_touch before update on public.lessons
  for each row execute function private.touch_updated_at();

-- Realtime: the instructor calendar listens for lesson changes.
alter publication supabase_realtime add table public.lessons;

-- ------------------------------------------------------- auth → profile

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    nullif(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- -------------------------------------------------------------- helpers

create or replace function private.is_instructor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.instructors where id = auth.uid());
$$;

create or replace function private.my_student() returns public.students
language sql stable security definer set search_path = '' as $$
  select s from public.students s where s.profile_id = auth.uid();
$$;

create or replace function private.my_instructor_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select instructor_id from public.students where profile_id = auth.uid();
$$;

-- ------------------------------------------------------------------ RLS

alter table public.profiles enable row level security;
alter table public.instructors enable row level security;
alter table public.instructor_availability enable row level security;
alter table public.blocked_times enable row level security;
alter table public.students enable row level security;
alter table public.student_notes enable row level security;
alter table public.invitations enable row level security;
alter table public.lessons enable row level security;

create policy "profiles: own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles: own update" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles: students see their instructor" on public.profiles
  for select to authenticated using (id = private.my_instructor_id());
create policy "profiles: instructor sees linked students" on public.profiles
  for select to authenticated using (
    id in (select profile_id from public.students where instructor_id = auth.uid())
  );

create policy "instructors: own" on public.instructors
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "instructors: students read rules" on public.instructors
  for select to authenticated using (id = private.my_instructor_id());

create policy "availability: instructor" on public.instructor_availability
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
create policy "availability: students read" on public.instructor_availability
  for select to authenticated using (instructor_id = private.my_instructor_id());

create policy "blocked: instructor" on public.blocked_times
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());

create policy "students: instructor" on public.students
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
create policy "students: self" on public.students
  for select to authenticated using (profile_id = auth.uid());

create policy "notes: instructor" on public.student_notes
  for all to authenticated
  using (student_id in (select id from public.students where instructor_id = auth.uid()))
  with check (student_id in (select id from public.students where instructor_id = auth.uid()));

create policy "invitations: instructor" on public.invitations
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());

create policy "lessons: instructor reads" on public.lessons
  for select to authenticated using (instructor_id = auth.uid());
create policy "lessons: student reads own" on public.lessons
  for select to authenticated using (student_id = (private.my_student()).id);
-- No insert/update/delete policies: every write goes through the RPCs below.

-- ------------------------------------------------------------ scheduling

-- Free working time for an instructor between two instants, in Asia/Jerusalem,
-- minus blocked periods. Returns a multirange so callers can intersect cheaply.
create or replace function private.free_windows(p_instructor uuid, p_from timestamptz, p_to timestamptz)
returns tstzmultirange
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hours tstzmultirange;
  v_blocked tstzmultirange;
  v_first date := (p_from at time zone 'Asia/Jerusalem')::date - 1;
  v_last date := (p_to at time zone 'Asia/Jerusalem')::date + 1;
begin
  -- d.day is a plain date: date + time is a wall-clock timestamp, and AT TIME ZONE
  -- then resolves it to an instant. (A timestamptz here would shift twice.)
  select coalesce(range_agg(tstzrange(
           (d.day + a.start_time) at time zone 'Asia/Jerusalem',
           (d.day + a.end_time) at time zone 'Asia/Jerusalem', '[)')), '{}'::tstzmultirange)
    into v_hours
  from (select g::date as day from generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') as g) as d
  join public.instructor_availability a
    on a.instructor_id = p_instructor and a.weekday = extract(dow from d.day)::int;

  select coalesce(range_agg(tstzrange(starts_at, ends_at, '[)')), '{}'::tstzmultirange)
    into v_blocked
  from public.blocked_times
  where instructor_id = p_instructor
    and tstzrange(starts_at, ends_at, '[)') && tstzrange(p_from, p_to, '[)');

  return (v_hours - v_blocked) * tstzmultirange(tstzrange(p_from, p_to, '[)'));
end $$;

-- Why a start time cannot be booked, or null when it can.
-- p_student_rules: enforce notice / booking window / working hours (student booking).
-- Instructors scheduling by hand only get the overlap and past checks.
create or replace function private.slot_problem(
  p_instructor uuid,
  p_starts timestamptz,
  p_student_rules boolean,
  p_ignore_lesson uuid default null
) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.instructors;
  v_end timestamptz;
begin
  select * into i from public.instructors where id = p_instructor;
  if not found then return 'not_found'; end if;
  v_end := p_starts + make_interval(mins => i.lesson_minutes);

  if p_student_rules then
    if p_starts < now() + make_interval(hours => i.min_notice_hours) then return 'too_soon'; end if;
    if p_starts > now() + make_interval(days => i.max_days_ahead) then return 'too_far'; end if;
    if not (private.free_windows(p_instructor, p_starts - interval '1 day', v_end + interval '1 day')
            @> tstzrange(p_starts, v_end, '[)')) then
      return 'outside_hours';
    end if;
  elsif p_starts < now() - interval '1 day' then
    return 'in_the_past';
  end if;

  if exists (
    select 1 from public.lessons l
    where l.instructor_id = p_instructor
      and l.status = 'scheduled'
      and l.id is distinct from p_ignore_lesson
      and tstzrange(l.starts_at - make_interval(mins => i.buffer_minutes),
                    l.ends_at + make_interval(mins => i.buffer_minutes), '[)')
          && tstzrange(p_starts, v_end, '[)')
  ) then return 'slot_taken'; end if;

  return null;
end $$;

-- Bookable start times on a calendar day (Asia/Jerusalem). Students get their
-- instructor's rules; an instructor sees their own working hours minus lessons.
create or replace function public.available_slots(p_date date, p_instructor uuid default null)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.instructors;
  v_student boolean;
  v_day_start timestamptz := (p_date::timestamp) at time zone 'Asia/Jerusalem';
  v_day_end timestamptz := ((p_date + 1)::timestamp) at time zone 'Asia/Jerusalem';
  v_lower timestamptz;
  v_upper timestamptz;
  v_step int;
begin
  if p_instructor is not null and p_instructor = auth.uid() then
    v_student := false;
  else
    p_instructor := private.my_instructor_id();
    v_student := true;
    if p_instructor is null then raise exception 'hege:forbidden'; end if;
  end if;

  select * into i from public.instructors where id = p_instructor;
  if not found then raise exception 'hege:not_found'; end if;

  v_lower := greatest(v_day_start, case when v_student then now() + make_interval(hours => i.min_notice_hours) else now() end);
  v_upper := case when v_student then least(v_day_end, now() + make_interval(days => i.max_days_ahead)) else v_day_end end;
  if v_lower >= v_upper then return; end if;

  -- Slots step by the lesson length (plus buffer) from the start of each free window.
  v_step := i.lesson_minutes + i.buffer_minutes;

  return query
  select c.s, c.s + make_interval(mins => i.lesson_minutes)
  from unnest(private.free_windows(p_instructor, v_lower - interval '1 day', v_upper)) as r(w)
  cross join lateral generate_series(
    lower(r.w),
    upper(r.w) - make_interval(mins => i.lesson_minutes),
    make_interval(mins => v_step)
  ) as c(s)
  where c.s >= v_lower
    and c.s + make_interval(mins => i.lesson_minutes) <= v_upper
    and c.s + make_interval(mins => i.lesson_minutes) <= upper(r.w)
    and not exists (
      select 1 from public.lessons l
      where l.instructor_id = p_instructor
        and l.status = 'scheduled'
        and tstzrange(l.starts_at - make_interval(mins => i.buffer_minutes),
                      l.ends_at + make_interval(mins => i.buffer_minutes), '[)')
            && tstzrange(c.s, c.s + make_interval(mins => i.lesson_minutes), '[)')
    )
  order by c.s;
end $$;

-- Book a lesson. A student books for themselves; an instructor passes p_student_id.
-- Serialised per instructor with an advisory lock so two phones tapping the same
-- slot in the same second get one lesson and one clean "slot_taken".
create or replace function public.book_lesson(
  p_starts_at timestamptz,
  p_student_id uuid default null,
  p_note text default null
) returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  i public.instructors;
  s public.students;
  v_student_rules boolean;
  v_problem text;
  v_lesson public.lessons;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;

  if private.is_instructor() then
    if p_student_id is null then raise exception 'hege:student_required'; end if;
    select * into s from public.students where id = p_student_id and instructor_id = auth.uid();
    if not found then raise exception 'hege:forbidden'; end if;
    v_student_rules := false;
  else
    s := private.my_student();
    if s.id is null then raise exception 'hege:forbidden'; end if;
    v_student_rules := true;
  end if;

  select * into i from public.instructors where id = s.instructor_id;
  if date_trunc('minute', p_starts_at) <> p_starts_at then raise exception 'hege:invalid_time'; end if;

  perform pg_advisory_xact_lock(hashtext('hege:lessons:' || i.id::text));

  v_problem := private.slot_problem(i.id, p_starts_at, v_student_rules);
  if v_problem is not null then raise exception 'hege:%', v_problem; end if;

  begin
    insert into public.lessons (instructor_id, student_id, starts_at, ends_at, note, created_by)
    values (i.id, s.id, p_starts_at, p_starts_at + make_interval(mins => i.lesson_minutes),
            nullif(left(p_note, 500), ''), auth.uid())
    returning * into v_lesson;
  exception when exclusion_violation then
    raise exception 'hege:slot_taken';
  end;

  return v_lesson;
end $$;

-- Move a scheduled lesson. Students may only move a lesson still outside the
-- cancellation notice, and only to a slot that passes the student rules.
create or replace function public.reschedule_lesson(p_lesson_id uuid, p_starts_at timestamptz)
returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  i public.instructors;
  l public.lessons;
  v_student_rules boolean;
  v_problem text;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  select * into l from public.lessons where id = p_lesson_id;
  if not found then raise exception 'hege:not_found'; end if;
  if l.status <> 'scheduled' then raise exception 'hege:not_scheduled'; end if;
  select * into i from public.instructors where id = l.instructor_id;

  if l.instructor_id = auth.uid() then
    v_student_rules := false;
  elsif l.student_id = (private.my_student()).id then
    v_student_rules := true;
    if l.starts_at < now() + make_interval(hours => i.cancel_notice_hours) then
      raise exception 'hege:notice_passed';
    end if;
  else
    raise exception 'hege:forbidden';
  end if;

  if date_trunc('minute', p_starts_at) <> p_starts_at then raise exception 'hege:invalid_time'; end if;

  perform pg_advisory_xact_lock(hashtext('hege:lessons:' || i.id::text));

  v_problem := private.slot_problem(i.id, p_starts_at, v_student_rules, l.id);
  if v_problem is not null then raise exception 'hege:%', v_problem; end if;

  begin
    update public.lessons
       set starts_at = p_starts_at,
           ends_at = p_starts_at + make_interval(mins => i.lesson_minutes)
     where id = l.id
     returning * into l;
  exception when exclusion_violation then
    raise exception 'hege:slot_taken';
  end;

  return l;
end $$;

create or replace function public.cancel_lesson(p_lesson_id uuid)
returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  i public.instructors;
  l public.lessons;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  select * into l from public.lessons where id = p_lesson_id;
  if not found then raise exception 'hege:not_found'; end if;
  if l.status <> 'scheduled' then raise exception 'hege:not_scheduled'; end if;
  select * into i from public.instructors where id = l.instructor_id;

  if l.instructor_id = auth.uid() then
    null;
  elsif l.student_id = (private.my_student()).id then
    if l.starts_at < now() + make_interval(hours => i.cancel_notice_hours) then
      raise exception 'hege:notice_passed';
    end if;
  else
    raise exception 'hege:forbidden';
  end if;

  update public.lessons
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
   where id = l.id
   returning * into l;
  return l;
end $$;

-- --------------------------------------------------------- onboarding

-- Instructor onboarding in one transaction: profile role, rules, weekly hours.
-- p_days: [{"weekday":0,"start":"08:00","end":"17:00"}, ...]
create or replace function public.setup_instructor(
  p_full_name text,
  p_phone text,
  p_lesson_minutes int,
  p_days jsonb
) returns public.instructors
language plpgsql security definer set search_path = '' as $$
declare
  v_instructor public.instructors;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  if (private.my_student()).id is not null then raise exception 'hege:already_student'; end if;

  update public.profiles
     set full_name = left(coalesce(p_full_name, ''), 120),
         phone = nullif(p_phone, ''),
         role = 'instructor'
   where id = auth.uid();

  insert into public.instructors (id, lesson_minutes)
  values (auth.uid(), coalesce(p_lesson_minutes, 40))
  on conflict (id) do update set lesson_minutes = excluded.lesson_minutes
  returning * into v_instructor;

  perform public.set_availability(p_days);
  return v_instructor;
end $$;

-- Replace the weekly hours atomically.
create or replace function public.set_availability(p_days jsonb)
returns setof public.instructor_availability
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  if jsonb_typeof(p_days) <> 'array' then raise exception 'hege:invalid_days'; end if;

  delete from public.instructor_availability where instructor_id = auth.uid();
  insert into public.instructor_availability (instructor_id, weekday, start_time, end_time)
  select auth.uid(), (d ->> 'weekday')::smallint, (d ->> 'start')::time, (d ->> 'end')::time
  from jsonb_array_elements(p_days) as d;

  return query select * from public.instructor_availability where instructor_id = auth.uid() order by weekday;
end $$;

-- What an invitation link shows before sign-in. Safe for anonymous callers:
-- it reveals only the instructor's first name and whether the link still works.
create or replace function public.invitation_preview(p_token text)
returns table (instructor_name text, student_name text, valid boolean)
language sql stable security definer set search_path = '' as $$
  select p.full_name,
         s.full_name,
         (inv.accepted_at is null and inv.expires_at > now())
  from public.invitations inv
  join public.profiles p on p.id = inv.instructor_id
  left join public.students s on s.id = inv.student_id
  where inv.token = p_token;
$$;

-- A signed-in user joins the instructor behind the token.
create or replace function public.accept_invitation(p_token text)
returns public.students
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invitations;
  me public.profiles;
  s public.students;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  if private.is_instructor() then raise exception 'hege:already_instructor'; end if;

  select * into inv from public.invitations where token = p_token for update;
  if not found or inv.accepted_at is not null or inv.expires_at <= now() then
    raise exception 'hege:invalid_invitation';
  end if;

  select * into me from public.profiles where id = auth.uid();
  s := private.my_student();
  if s.id is not null then
    if s.instructor_id = inv.instructor_id then return s; end if;
    raise exception 'hege:already_student';
  end if;

  if inv.student_id is not null then
    update public.students
       set profile_id = auth.uid(),
           full_name = case when me.full_name <> '' then me.full_name else full_name end,
           phone = coalesce(me.phone, phone)
     where id = inv.student_id
     returning * into s;
  else
    insert into public.students (instructor_id, profile_id, full_name, phone)
    values (inv.instructor_id, auth.uid(), coalesce(nullif(me.full_name, ''), 'תלמיד/ה'), me.phone)
    returning * into s;
  end if;

  update public.profiles set role = 'student' where id = auth.uid();
  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  return s;
end $$;

grant execute on function public.available_slots(date, uuid) to authenticated;
grant execute on function public.book_lesson(timestamptz, uuid, text) to authenticated;
grant execute on function public.reschedule_lesson(uuid, timestamptz) to authenticated;
grant execute on function public.cancel_lesson(uuid) to authenticated;
grant execute on function public.setup_instructor(text, text, int, jsonb) to authenticated;
grant execute on function public.set_availability(jsonb) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.invitation_preview(text) to anon, authenticated;
