-- Hege grows from a booking app into the instructor's whole desk:
-- vehicles and their logs, a full student record, lesson kinds and outcomes,
-- learning goals, the pre-test requirements, a money ledger, and notifications.
-- Still one instructor per student. Every write that carries a rule stays an RPC.

-- ============================================================ instructor

alter table public.instructors
  add column business_name text check (business_name is null or char_length(business_name) <= 80),
  add column lesson_price numeric(8,2) not null default 0 check (lesson_price >= 0),
  add column test_price numeric(8,2) not null default 0 check (test_price >= 0),
  add column max_per_day int check (max_per_day is null or max_per_day between 1 and 10),
  add column max_per_week int check (max_per_week is null or max_per_week between 1 and 30),
  add column allow_double boolean not null default true;

-- ============================================================== vehicles

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  plate text check (plate is null or plate ~ '^[0-9]{5,8}$'),
  kind text not null default 'car' check (kind in ('car', 'motorcycle', 'truck', 'bus', 'other')),
  licence_category text not null default 'B',
  transmission text not null default 'automatic' check (transmission in ('automatic', 'manual')),
  active boolean not null default true,
  annual_test_until date,   -- טסט שנתי
  insurance_until date,     -- ביטוח
  licence_until date,       -- רישיון רכב
  odometer_km int check (odometer_km is null or odometer_km >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index vehicles_instructor_idx on public.vehicles (instructor_id, created_at);

-- Mileage readings, services and other costs. A reading also moves the vehicle's odometer.
create table public.vehicle_logs (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  kind text not null check (kind in ('odometer', 'service', 'fuel', 'other')),
  occurred_on date not null default (now() at time zone 'Asia/Jerusalem')::date,
  odometer_km int check (odometer_km is null or odometer_km >= 0),
  cost numeric(9,2) check (cost is null or cost >= 0),
  title text check (title is null or char_length(title) <= 120),
  created_at timestamptz not null default now()
);
create index vehicle_logs_vehicle_idx on public.vehicle_logs (vehicle_id, occurred_on desc);

create or replace function private.vehicle_log_odometer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.odometer_km is not null then
    update public.vehicles set odometer_km = greatest(coalesce(odometer_km, 0), new.odometer_km) where id = new.vehicle_id;
  end if;
  return new;
end $$;
create trigger vehicle_logs_odometer after insert on public.vehicle_logs
  for each row execute function private.vehicle_log_odometer();

-- ============================================================== students

alter table public.students
  add column id_number text check (id_number is null or id_number ~ '^[0-9]{9}$'),
  add column birth_date date,
  add column address text check (address is null or char_length(address) <= 160),
  add column pickup_location text check (pickup_location is null or char_length(pickup_location) <= 160),
  add column licence_category text not null default 'B'
    check (licence_category in ('B', 'A', 'A1', 'A2', 'C1', 'C', 'CE', 'D', 'D1', 'D3', '1')),
  add column transmission text not null default 'automatic' check (transmission in ('automatic', 'manual')),
  add column status text not null default 'active' check (status in ('active', 'paused', 'passed', 'left')),
  add column default_vehicle_id uuid references public.vehicles (id) on delete set null,
  add column lesson_price numeric(8,2) check (lesson_price is null or lesson_price >= 0),
  add column target_lessons int check (target_lessons is null or target_lessons between 1 and 100),
  add column can_book boolean not null default true;

-- What the licensing office needs before a test. Dates the instructor records;
-- the lesson count and the internal test are read from the lessons themselves.
create table public.student_licensing (
  student_id uuid primary key references public.students (id) on delete cascade,
  green_form_at date,       -- טופס ירוק (בקשה לרישיון נהיגה)
  eye_test_at date,         -- בדיקת ראייה
  theory_passed_at date,    -- מבחן תיאוריה
  test_fee_paid_at date,    -- אגרת מבחן מעשי
  updated_at timestamptz not null default now()
);

-- Private notes: a dated list per student, optionally tied to a lesson.
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index notes_student_idx on public.notes (student_id, created_at desc);

insert into public.notes (instructor_id, student_id, body, pinned)
select s.instructor_id, n.student_id, n.body, true
from public.student_notes n join public.students s on s.id = n.student_id
where btrim(n.body) <> '';
drop table public.student_notes;

-- ================================================================ skills

-- The instructor's curriculum, and where each student stands on it.
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  area text not null check (char_length(area) between 1 and 40),
  title text not null check (char_length(title) between 1 and 80),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (instructor_id, title)
);
create index skills_instructor_idx on public.skills (instructor_id, sort);

create table public.student_skills (
  student_id uuid not null references public.students (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  level smallint not null default 0 check (level between 0 and 3), -- 0 לא התחלנו · 1 בתרגול · 2 טוב · 3 שולט
  updated_at timestamptz not null default now(),
  primary key (student_id, skill_id)
);

create or replace function private.seed_default_skills(p_instructor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.skills where instructor_id = p_instructor) then return; end if;
  insert into public.skills (instructor_id, area, title, sort)
  select p_instructor, v.area, v.title, v.sort
  from (values
    ('שליטה ברכב', 'התנעה ויציאה לדרך', 10),
    ('שליטה ברכב', 'היגוי ושמירה על נתיב', 20),
    ('שליטה ברכב', 'בלימה ועצירה', 30),
    ('בעיר', 'פניות ימינה ושמאלה', 40),
    ('בעיר', 'צמתים ורמזורים', 50),
    ('בעיר', 'כיכרות', 60),
    ('בעיר', 'מתן זכות קדימה והולכי רגל', 70),
    ('חניה ותמרון', 'חניה בניצב', 80),
    ('חניה ותמרון', 'חניה במקביל', 90),
    ('חניה ותמרון', 'נסיעה לאחור ופניית פרסה', 100),
    ('בדרך', 'עקיפות ומעבר נתיבים', 110),
    ('בדרך', 'השתלבות בכביש מהיר', 120),
    ('בדרך', 'נהיגה בינעירונית', 130),
    ('לקראת הטסט', 'נהיגה עצמאית בלי הנחיות', 140),
    ('לקראת הטסט', 'סימולציית טסט', 150)
  ) as v(area, title, sort);
end $$;

select private.seed_default_skills(id) from public.instructors;

-- =============================================================== lessons

alter table public.lessons
  add column kind text not null default 'lesson'
    check (kind in ('lesson', 'double', 'test_prep', 'internal_test', 'test')),
  add column units smallint not null default 1 check (units between 0 and 4),
  add column vehicle_id uuid references public.vehicles (id) on delete set null,
  add column price numeric(8,2) not null default 0 check (price >= 0),
  add column pickup_location text check (pickup_location is null or char_length(pickup_location) <= 160),
  add column summary text check (summary is null or char_length(summary) <= 2000), -- the student reads this
  add column result text check (result is null or result in ('pass', 'fail')),
  add column student_rating smallint check (student_rating is null or student_rating between 1 and 5);
create index lessons_vehicle_time_idx on public.lessons (vehicle_id, starts_at);
create index lessons_kind_idx on public.lessons (instructor_id, kind, starts_at);

-- ================================================================= money

-- Payments, discounts and one-off charges. Lesson charges are not stored here:
-- they are the price on each lesson that took place.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  kind text not null check (kind in ('payment', 'charge', 'discount')),
  amount numeric(9,2) not null check (amount > 0),
  method text check (method is null or method in ('cash', 'bit', 'paybox', 'transfer', 'card', 'check', 'other')),
  title text check (title is null or char_length(title) <= 120),
  occurred_on date not null default (now() at time zone 'Asia/Jerusalem')::date,
  created_at timestamptz not null default now()
);
create index transactions_student_idx on public.transactions (student_id, occurred_on desc);
create index transactions_instructor_idx on public.transactions (instructor_id, occurred_on desc);

-- ========================================================= notifications

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  lesson_id uuid references public.lessons (id) on delete cascade,
  student_id uuid references public.students (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
alter publication supabase_realtime add table public.notifications;

-- Tell the other side when a lesson is booked, moved, cancelled, summarised or graded.
-- Writes with no signed-in actor (seed, service role) notify nobody.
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

  insert into public.notifications (recipient_id, kind, title, body, lesson_id, student_id)
  values (v_to, v_kind, v_title, v_when, new.id, new.student_id);
  return new;
end $$;
create trigger lessons_notify after insert or update on public.lessons
  for each row execute function private.notify_lesson();

-- ==================================================================== RLS

alter table public.vehicles enable row level security;
alter table public.vehicle_logs enable row level security;
alter table public.student_licensing enable row level security;
alter table public.notes enable row level security;
alter table public.skills enable row level security;
alter table public.student_skills enable row level security;
alter table public.transactions enable row level security;
alter table public.notifications enable row level security;

create policy "vehicles: instructor" on public.vehicles
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
create policy "vehicles: students read" on public.vehicles
  for select to authenticated using (instructor_id = private.my_instructor_id());

create policy "vehicle_logs: instructor" on public.vehicle_logs
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());

create policy "licensing: instructor" on public.student_licensing
  for all to authenticated
  using (student_id in (select id from public.students where instructor_id = auth.uid()))
  with check (student_id in (select id from public.students where instructor_id = auth.uid()));
create policy "licensing: student reads own" on public.student_licensing
  for select to authenticated using (student_id = (private.my_student()).id);

create policy "notes: instructor" on public.notes
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());

create policy "skills: instructor" on public.skills
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
create policy "skills: students read" on public.skills
  for select to authenticated using (instructor_id = private.my_instructor_id());

create policy "student_skills: instructor" on public.student_skills
  for all to authenticated
  using (student_id in (select id from public.students where instructor_id = auth.uid()))
  with check (student_id in (select id from public.students where instructor_id = auth.uid()));
create policy "student_skills: student reads own" on public.student_skills
  for select to authenticated using (student_id = (private.my_student()).id);

create policy "transactions: instructor" on public.transactions
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
create policy "transactions: student reads own" on public.transactions
  for select to authenticated using (student_id = (private.my_student()).id);

create policy "notifications: recipient reads" on public.notifications
  for select to authenticated using (recipient_id = auth.uid());
create policy "notifications: recipient marks read" on public.notifications
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy "notifications: recipient clears" on public.notifications
  for delete to authenticated using (recipient_id = auth.uid());

-- ============================================================ scheduling

create or replace function private.kind_minutes(p_lesson_minutes int, p_kind text, p_minutes int) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_minutes is not null then p_minutes
    when p_kind = 'double' then p_lesson_minutes * 2
    when p_kind = 'test' then 60
    else p_lesson_minutes
  end;
$$;

-- The student's own caps: how many lessons a day and a week they may hold.
create or replace function private.limit_problem(p_instructor uuid, p_student uuid, p_day date, p_ignore_lesson uuid default null)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.instructors;
  v_week date := p_day - extract(dow from p_day)::int; -- Sunday
  n int;
begin
  select * into i from public.instructors where id = p_instructor;
  if i.max_per_day is not null then
    select count(*) into n from public.lessons l
    where l.student_id = p_student and l.status = 'scheduled' and l.id is distinct from p_ignore_lesson
      and (l.starts_at at time zone 'Asia/Jerusalem')::date = p_day;
    if n >= i.max_per_day then return 'day_limit'; end if;
  end if;
  if i.max_per_week is not null then
    select count(*) into n from public.lessons l
    where l.student_id = p_student and l.status = 'scheduled' and l.id is distinct from p_ignore_lesson
      and (l.starts_at at time zone 'Asia/Jerusalem')::date between v_week and v_week + 6;
    if n >= i.max_per_week then return 'week_limit'; end if;
  end if;
  return null;
end $$;

drop function private.slot_problem(uuid, timestamptz, boolean, uuid);
create function private.slot_problem(
  p_instructor uuid,
  p_starts timestamptz,
  p_minutes int,
  p_student_rules boolean,
  p_ignore_lesson uuid default null,
  p_student uuid default null
) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.instructors;
  v_end timestamptz;
  v_problem text;
begin
  select * into i from public.instructors where id = p_instructor;
  if not found then return 'not_found'; end if;
  v_end := p_starts + make_interval(mins => p_minutes);

  if p_student_rules then
    if p_starts < now() + make_interval(hours => i.min_notice_hours) then return 'too_soon'; end if;
    if p_starts > now() + make_interval(days => i.max_days_ahead) then return 'too_far'; end if;
    if not (private.free_windows(p_instructor, p_starts - interval '1 day', v_end + interval '1 day')
            @> tstzrange(p_starts, v_end, '[)')) then
      return 'outside_hours';
    end if;
    if p_student is not null then
      v_problem := private.limit_problem(p_instructor, p_student, (p_starts at time zone 'Asia/Jerusalem')::date, p_ignore_lesson);
      if v_problem is not null then return v_problem; end if;
    end if;
  elsif p_starts < now() - interval '60 days' then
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

drop function public.available_days(date, date, uuid);
drop function public.available_slots(date, uuid);
create function public.available_slots(p_date date, p_instructor uuid default null, p_minutes int default null)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.instructors;
  s public.students;
  v_student boolean;
  v_minutes int;
  v_day_start timestamptz := (p_date::timestamp) at time zone 'Asia/Jerusalem';
  v_day_end timestamptz := ((p_date + 1)::timestamp) at time zone 'Asia/Jerusalem';
  v_lower timestamptz;
  v_upper timestamptz;
begin
  if p_instructor is not null and p_instructor = auth.uid() then
    v_student := false;
  else
    s := private.my_student();
    p_instructor := s.instructor_id;
    v_student := true;
    if p_instructor is null then raise exception 'hege:forbidden'; end if;
  end if;

  select * into i from public.instructors where id = p_instructor;
  if not found then raise exception 'hege:not_found'; end if;
  v_minutes := coalesce(p_minutes, i.lesson_minutes);

  if v_student then
    if not s.can_book or s.status <> 'active' then return; end if;
    if v_minutes <> i.lesson_minutes and not (i.allow_double and v_minutes = i.lesson_minutes * 2) then
      raise exception 'hege:invalid_duration';
    end if;
    if private.limit_problem(p_instructor, s.id, p_date) is not null then return; end if;
  elsif v_minutes not between 15 and 300 then
    raise exception 'hege:invalid_duration';
  end if;

  v_lower := greatest(v_day_start, case when v_student then now() + make_interval(hours => i.min_notice_hours) else now() end);
  v_upper := case when v_student then least(v_day_end, now() + make_interval(days => i.max_days_ahead)) else v_day_end end;
  if v_lower >= v_upper then return; end if;

  -- Starts step by one lesson (plus buffer) from the opening of each free window.
  return query
  select c.s, c.s + make_interval(mins => v_minutes)
  from unnest(private.free_windows(p_instructor, v_lower - interval '1 day', v_upper)) as r(w)
  cross join lateral generate_series(
    lower(r.w),
    upper(r.w) - make_interval(mins => v_minutes),
    make_interval(mins => i.lesson_minutes + i.buffer_minutes)
  ) as c(s)
  where c.s >= v_lower
    and c.s + make_interval(mins => v_minutes) <= v_upper
    and c.s + make_interval(mins => v_minutes) <= upper(r.w)
    and not exists (
      select 1 from public.lessons l
      where l.instructor_id = p_instructor
        and l.status = 'scheduled'
        and tstzrange(l.starts_at - make_interval(mins => i.buffer_minutes),
                      l.ends_at + make_interval(mins => i.buffer_minutes), '[)')
            && tstzrange(c.s, c.s + make_interval(mins => v_minutes), '[)')
    )
  order by c.s;
end $$;

create function public.available_days(p_from date, p_to date, p_instructor uuid default null, p_minutes int default null)
returns table (day date, slots int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_to < p_from or p_to - p_from > 92 then raise exception 'hege:range_too_large'; end if;
  return query
  select g::date, (select count(*)::int from public.available_slots(g::date, p_instructor, p_minutes))
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g;
end $$;

-- The one place a lesson row is created. Works out length, units, price and vehicle,
-- takes the per-instructor lock, re-checks the slot, and inserts.
create or replace function private.place_lesson(
  p_instructor uuid, p_student public.students, p_starts timestamptz, p_kind text,
  p_minutes int, p_vehicle uuid, p_note text, p_pickup text, p_student_rules boolean
) returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  i public.instructors;
  v_minutes int;
  v_units int;
  v_price numeric(8,2);
  v_vehicle uuid := p_vehicle;
  v_problem text;
  v_lesson public.lessons;
begin
  select * into i from public.instructors where id = p_instructor;
  if date_trunc('minute', p_starts) <> p_starts then raise exception 'hege:invalid_time'; end if;
  if p_kind not in ('lesson', 'double', 'test_prep', 'internal_test', 'test') then raise exception 'hege:invalid_kind'; end if;

  v_minutes := private.kind_minutes(i.lesson_minutes, p_kind, p_minutes);
  if v_minutes not between 15 and 300 then raise exception 'hege:invalid_duration'; end if;
  v_units := case p_kind when 'double' then 2 when 'test' then 0 else 1 end;
  v_price := case when p_kind = 'test' then i.test_price else coalesce(p_student.lesson_price, i.lesson_price) * v_units end;

  if v_vehicle is not null and not exists (select 1 from public.vehicles where id = v_vehicle and instructor_id = p_instructor) then
    raise exception 'hege:forbidden';
  end if;
  if v_vehicle is null then v_vehicle := p_student.default_vehicle_id; end if;
  if v_vehicle is null and (select count(*) from public.vehicles where instructor_id = p_instructor and active) = 1 then
    select id into v_vehicle from public.vehicles where instructor_id = p_instructor and active;
  end if;

  perform pg_advisory_xact_lock(hashtext('hege:lessons:' || p_instructor::text));

  v_problem := private.slot_problem(p_instructor, p_starts, v_minutes, p_student_rules, null, p_student.id);
  if v_problem is not null then raise exception 'hege:%', v_problem; end if;

  begin
    insert into public.lessons (instructor_id, student_id, starts_at, ends_at, kind, units, price, vehicle_id, note, pickup_location, created_by)
    values (p_instructor, p_student.id, p_starts, p_starts + make_interval(mins => v_minutes), p_kind, v_units, v_price, v_vehicle,
            nullif(left(p_note, 500), ''), coalesce(nullif(left(p_pickup, 160), ''), p_student.pickup_location), auth.uid())
    returning * into v_lesson;
  exception when exclusion_violation then
    raise exception 'hege:slot_taken';
  end;
  return v_lesson;
end $$;

drop function public.book_lesson(timestamptz, uuid, text);
create function public.book_lesson(
  p_starts_at timestamptz,
  p_student_id uuid default null,
  p_note text default null,
  p_kind text default 'lesson',
  p_vehicle_id uuid default null,
  p_minutes int default null,
  p_pickup text default null
) returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
  i public.instructors;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;

  if private.is_instructor() then
    if p_student_id is null then raise exception 'hege:student_required'; end if;
    select * into s from public.students where id = p_student_id and instructor_id = auth.uid();
    if not found then raise exception 'hege:forbidden'; end if;
    return private.place_lesson(auth.uid(), s, p_starts_at, p_kind, p_minutes, p_vehicle_id, p_note, p_pickup, false);
  end if;

  s := private.my_student();
  if s.id is null then raise exception 'hege:forbidden'; end if;
  if not s.can_book or s.status <> 'active' then raise exception 'hege:booking_disabled'; end if;
  select * into i from public.instructors where id = s.instructor_id;
  if p_kind not in ('lesson', 'double') or (p_kind = 'double' and not i.allow_double) then
    raise exception 'hege:invalid_kind';
  end if;
  -- Students never choose the vehicle or a custom length.
  return private.place_lesson(s.instructor_id, s, p_starts_at, p_kind, null, null, p_note, p_pickup, true);
end $$;

-- A weekly series: the same wall-clock time for N weeks. Each week is tried on its own,
-- so one clash does not sink the rest; the caller gets a line per week.
create function public.book_series(
  p_starts_at timestamptz, p_student_id uuid, p_weeks int,
  p_note text default null, p_kind text default 'lesson', p_vehicle_id uuid default null
) returns table (starts_at timestamptz, booked boolean, problem text)
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
  v_local timestamp := p_starts_at at time zone 'Asia/Jerusalem';
  v_start timestamptz;
  n int;
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  if p_weeks not between 1 and 26 then raise exception 'hege:invalid_series'; end if;
  select * into s from public.students where id = p_student_id and instructor_id = auth.uid();
  if not found then raise exception 'hege:forbidden'; end if;

  for n in 0 .. p_weeks - 1 loop
    v_start := (v_local + make_interval(days => 7 * n)) at time zone 'Asia/Jerusalem';
    begin
      perform private.place_lesson(auth.uid(), s, v_start, p_kind, null, p_vehicle_id, p_note, null, false);
      starts_at := v_start; booked := true; problem := null;
    exception when others then
      starts_at := v_start; booked := false; problem := coalesce(substring(sqlerrm from 'hege:([a-z_]+)'), 'failed');
    end;
    return next;
  end loop;
end $$;

create or replace function public.reschedule_lesson(p_lesson_id uuid, p_starts_at timestamptz)
returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  i public.instructors;
  l public.lessons;
  v_student_rules boolean;
  v_minutes int;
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
    if l.kind not in ('lesson', 'double') then raise exception 'hege:forbidden'; end if;
    if l.starts_at < now() + make_interval(hours => i.cancel_notice_hours) then
      raise exception 'hege:notice_passed';
    end if;
  else
    raise exception 'hege:forbidden';
  end if;

  if date_trunc('minute', p_starts_at) <> p_starts_at then raise exception 'hege:invalid_time'; end if;
  v_minutes := (extract(epoch from (l.ends_at - l.starts_at)) / 60)::int;

  perform pg_advisory_xact_lock(hashtext('hege:lessons:' || i.id::text));

  v_problem := private.slot_problem(i.id, p_starts_at, v_minutes, v_student_rules, l.id, l.student_id);
  if v_problem is not null then raise exception 'hege:%', v_problem; end if;

  begin
    update public.lessons
       set starts_at = p_starts_at,
           ends_at = p_starts_at + make_interval(mins => v_minutes)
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
    if l.kind = 'test' then raise exception 'hege:forbidden'; end if;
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

-- The instructor edits what happened in a lesson: vehicle, note, price, pick-up,
-- the summary the student reads, attendance, and the result of a test.
-- A passed licence test moves the student to "passed".
create function public.edit_lesson(p_lesson_id uuid, p_patch jsonb)
returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  l public.lessons;
  v_status public.lesson_status;
begin
  select * into l from public.lessons where id = p_lesson_id and instructor_id = auth.uid();
  if not found then raise exception 'hege:forbidden'; end if;

  if p_patch ? 'status' then
    v_status := (p_patch ->> 'status')::public.lesson_status;
    if l.status = 'cancelled' or v_status not in ('scheduled', 'no_show') then raise exception 'hege:invalid_status'; end if;
    if v_status = 'no_show' and l.starts_at > now() then raise exception 'hege:not_yet'; end if;
  end if;
  if p_patch ? 'result' and l.kind not in ('test', 'internal_test') then raise exception 'hege:invalid_kind'; end if;
  if p_patch ? 'vehicle_id' and p_patch ->> 'vehicle_id' is not null
     and not exists (select 1 from public.vehicles where id = (p_patch ->> 'vehicle_id')::uuid and instructor_id = auth.uid()) then
    raise exception 'hege:forbidden';
  end if;

  update public.lessons set
    status = coalesce(v_status, status),
    vehicle_id = case when p_patch ? 'vehicle_id' then (p_patch ->> 'vehicle_id')::uuid else vehicle_id end,
    note = case when p_patch ? 'note' then nullif(left(p_patch ->> 'note', 500), '') else note end,
    pickup_location = case when p_patch ? 'pickup_location' then nullif(left(p_patch ->> 'pickup_location', 160), '') else pickup_location end,
    price = case when p_patch ? 'price' then (p_patch ->> 'price')::numeric else price end,
    summary = case when p_patch ? 'summary' then nullif(left(p_patch ->> 'summary', 2000), '') else summary end,
    result = case when p_patch ? 'result' then p_patch ->> 'result' else result end
  where id = l.id
  returning * into l;

  if l.kind = 'test' and l.result = 'pass' then
    update public.students set status = 'passed' where id = l.student_id;
  end if;
  return l;
end $$;

-- The student rates a lesson that already took place.
create function public.rate_lesson(p_lesson_id uuid, p_rating int)
returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  l public.lessons;
begin
  if p_rating not between 1 and 5 then raise exception 'hege:invalid_rating'; end if;
  update public.lessons set student_rating = p_rating
   where id = p_lesson_id and student_id = (private.my_student()).id and status = 'scheduled' and ends_at < now()
   returning * into l;
  if not found then raise exception 'hege:forbidden'; end if;
  return l;
end $$;

-- ====================================================== progress & money

create or replace function private.lessons_done(p_student uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(units), 0)::int from public.lessons
  where student_id = p_student and status = 'scheduled' and ends_at < now() and kind <> 'test';
$$;

-- What a student was charged, what they paid, and the difference.
-- Positive balance: credit in hand. Negative: money owed.
create or replace function private.account(p_student uuid)
returns table (charged numeric, paid numeric, balance numeric)
language sql stable security definer set search_path = '' as $$
  with l as (
    select coalesce(sum(price), 0) as v from public.lessons
    where student_id = p_student and status in ('scheduled', 'no_show') and ends_at < now()
  ), t as (
    select coalesce(sum(amount) filter (where kind = 'charge'), 0) as charges,
           coalesce(sum(amount) filter (where kind in ('payment', 'discount')), 0) as paid
    from public.transactions where student_id = p_student
  )
  select l.v + t.charges, t.paid, t.paid - (l.v + t.charges) from l, t;
$$;

-- One row per student: every pre-test requirement and whether all of them hold.
create or replace function private.readiness(p_instructor uuid, p_student uuid default null)
returns table (
  student_id uuid, full_name text, licence_category text, status text,
  lessons_done int, target int,
  form_ok boolean, eye_ok boolean, theory_ok boolean, lessons_ok boolean, internal_ok boolean, fee_ok boolean,
  ready boolean, next_test_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with base as (
    select s.id, s.full_name, s.licence_category, s.status,
           private.lessons_done(s.id) as done,
           coalesce(s.target_lessons, i.target_lessons) as target,
           sl.green_form_at is not null as form_ok,
           sl.eye_test_at is not null as eye_ok,
           sl.theory_passed_at is not null as theory_ok,
           exists (select 1 from public.lessons l where l.student_id = s.id and l.kind = 'internal_test' and l.result = 'pass') as internal_ok,
           sl.test_fee_paid_at is not null as fee_ok,
           (select min(l.starts_at) from public.lessons l
             where l.student_id = s.id and l.kind = 'test' and l.status = 'scheduled' and l.starts_at > now()) as next_test_at
    from public.students s
    join public.instructors i on i.id = s.instructor_id
    left join public.student_licensing sl on sl.student_id = s.id
    where s.instructor_id = p_instructor and (p_student is null or s.id = p_student)
  )
  select id, full_name, licence_category, status, done, target,
         form_ok, eye_ok, theory_ok, done >= target, internal_ok, fee_ok,
         form_ok and eye_ok and theory_ok and done >= target and internal_ok and fee_ok,
         next_test_at
  from base;
$$;

create function public.readiness_report()
returns table (
  student_id uuid, full_name text, licence_category text, status text,
  lessons_done int, target int,
  form_ok boolean, eye_ok boolean, theory_ok boolean, lessons_ok boolean, internal_ok boolean, fee_ok boolean,
  ready boolean, next_test_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select * from private.readiness(auth.uid()) r where r.status = 'active' order by r.ready desc, r.lessons_done desc;
$$;

create function public.accounts()
returns table (student_id uuid, full_name text, status text, charged numeric, paid numeric, balance numeric)
language sql stable security definer set search_path = '' as $$
  select s.id, s.full_name, s.status, a.charged, a.paid, a.balance
  from public.students s cross join lateral private.account(s.id) a
  where s.instructor_id = auth.uid()
  order by a.balance, s.full_name;
$$;

-- Everything one student's progress screen needs, for the student or their instructor.
create function public.student_overview(p_student_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.students;
  r record;
  a record;
begin
  if p_student_id is null then
    s := private.my_student();
  else
    select * into s from public.students
     where id = p_student_id and (instructor_id = auth.uid() or profile_id = auth.uid());
  end if;
  if s.id is null then raise exception 'hege:forbidden'; end if;

  select * into r from private.readiness(s.instructor_id, s.id);
  select * into a from private.account(s.id);

  return jsonb_build_object(
    'student_id', s.id,
    'status', s.status,
    'licence_category', s.licence_category,
    'lessons_done', r.lessons_done,
    'target', r.target,
    'ready', r.ready,
    'next_test_at', r.next_test_at,
    'requirements', jsonb_build_array(
      jsonb_build_object('key', 'form', 'done', r.form_ok, 'date', (select green_form_at from public.student_licensing where student_id = s.id)),
      jsonb_build_object('key', 'eye', 'done', r.eye_ok, 'date', (select eye_test_at from public.student_licensing where student_id = s.id)),
      jsonb_build_object('key', 'theory', 'done', r.theory_ok, 'date', (select theory_passed_at from public.student_licensing where student_id = s.id)),
      jsonb_build_object('key', 'lessons', 'done', r.lessons_ok, 'date', null),
      jsonb_build_object('key', 'internal', 'done', r.internal_ok, 'date', null),
      jsonb_build_object('key', 'fee', 'done', r.fee_ok, 'date', (select test_fee_paid_at from public.student_licensing where student_id = s.id))
    ),
    'account', jsonb_build_object('charged', a.charged, 'paid', a.paid, 'balance', a.balance),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'area', k.area, 'title', k.title, 'level', coalesce(ss.level, 0)) order by k.sort)
      from public.skills k
      left join public.student_skills ss on ss.skill_id = k.id and ss.student_id = s.id
      where k.instructor_id = s.instructor_id
    ), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'starts_at', l.starts_at, 'result', l.result, 'status', l.status) order by l.starts_at desc)
      from public.lessons l where l.student_id = s.id and l.kind in ('test', 'internal_test') and l.status <> 'cancelled'
    ), '[]'::jsonb)
  );
end $$;

-- A month on one page: lessons, money, tests, and a line per day for the chart.
create function public.monthly_report(p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  v_next date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_from timestamptz := (v_first::timestamp) at time zone 'Asia/Jerusalem';
  v_to timestamptz := (v_next::timestamp) at time zone 'Asia/Jerusalem';
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  return (
    with l as (
      select * from public.lessons where instructor_id = auth.uid() and starts_at >= v_from and starts_at < v_to
    ), t as (
      select * from public.transactions where instructor_id = auth.uid() and occurred_on >= v_first and occurred_on < v_next
    ), days as (
      select g::date as day from generate_series(v_first::timestamp, (v_next - 1)::timestamp, interval '1 day') g
    )
    select jsonb_build_object(
      'month', v_first,
      'lessons', (select coalesce(sum(units), 0) from l where status = 'scheduled' and ends_at < now() and kind <> 'test'),
      'planned', (select coalesce(sum(units), 0) from l where status = 'scheduled' and ends_at >= now() and kind <> 'test'),
      'no_shows', (select count(*) from l where status = 'no_show'),
      'cancelled', (select count(*) from l where status = 'cancelled'),
      'charged', (select coalesce(sum(price), 0) from l where status in ('scheduled', 'no_show') and ends_at < now())
                 + (select coalesce(sum(amount), 0) from t where kind = 'charge'),
      'income', (select coalesce(sum(amount), 0) from t where kind = 'payment'),
      'discounts', (select coalesce(sum(amount), 0) from t where kind = 'discount'),
      'tests_pass', (select count(*) from l where kind = 'test' and result = 'pass'),
      'tests_fail', (select count(*) from l where kind = 'test' and result = 'fail'),
      'tests_planned', (select count(*) from l where kind = 'test' and status = 'scheduled' and result is null),
      'new_students', (select count(*) from public.students where instructor_id = auth.uid() and created_at >= v_from and created_at < v_to),
      'vehicle_costs', (select coalesce(sum(cost), 0) from public.vehicle_logs where instructor_id = auth.uid() and occurred_on >= v_first and occurred_on < v_next),
      'by_method', coalesce((select jsonb_object_agg(m, total) from (select coalesce(method, 'other') as m, sum(amount) as total from t where kind = 'payment' group by 1) x), '{}'::jsonb),
      'by_day', (select jsonb_agg(jsonb_build_object(
          'day', d.day,
          'lessons', (select coalesce(sum(units), 0) from l where status = 'scheduled' and kind <> 'test' and (starts_at at time zone 'Asia/Jerusalem')::date = d.day),
          'income', (select coalesce(sum(amount), 0) from t where kind = 'payment' and occurred_on = d.day)
        ) order by d.day) from days d)
    )
  );
end $$;

-- ============================================================ onboarding

drop function public.setup_instructor(text, text, int, jsonb);
create function public.setup_instructor(
  p_full_name text,
  p_phone text,
  p_lesson_minutes int,
  p_days jsonb,
  p_lesson_price numeric default 0,
  p_vehicle_name text default null,
  p_vehicle_plate text default null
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

  insert into public.instructors (id, lesson_minutes, lesson_price)
  values (auth.uid(), coalesce(p_lesson_minutes, 40), coalesce(p_lesson_price, 0))
  on conflict (id) do update set lesson_minutes = excluded.lesson_minutes, lesson_price = excluded.lesson_price
  returning * into v_instructor;

  perform public.set_availability(p_days);
  perform private.seed_default_skills(auth.uid());
  if nullif(btrim(p_vehicle_name), '') is not null
     and not exists (select 1 from public.vehicles where instructor_id = auth.uid()) then
    insert into public.vehicles (instructor_id, name, plate)
    values (auth.uid(), left(btrim(p_vehicle_name), 60), nullif(regexp_replace(coalesce(p_vehicle_plate, ''), '[^0-9]', '', 'g'), ''));
  end if;
  return v_instructor;
end $$;

drop function public.update_my_details(text, text);
create function public.update_my_details(p_full_name text, p_phone text, p_pickup text default null)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  update public.profiles
     set full_name = left(coalesce(nullif(btrim(p_full_name), ''), full_name), 120),
         phone = nullif(p_phone, '')
   where id = auth.uid()
   returning * into p;
  update public.students
     set full_name = p.full_name,
         phone = p.phone,
         pickup_location = case when p_pickup is null then pickup_location else nullif(left(btrim(p_pickup), 160), '') end
   where profile_id = auth.uid();
  return p;
end $$;

grant execute on function public.available_slots(date, uuid, int) to authenticated;
grant execute on function public.available_days(date, date, uuid, int) to authenticated;
grant execute on function public.book_lesson(timestamptz, uuid, text, text, uuid, int, text) to authenticated;
grant execute on function public.book_series(timestamptz, uuid, int, text, text, uuid) to authenticated;
grant execute on function public.edit_lesson(uuid, jsonb) to authenticated;
grant execute on function public.rate_lesson(uuid, int) to authenticated;
grant execute on function public.readiness_report() to authenticated;
grant execute on function public.accounts() to authenticated;
grant execute on function public.student_overview(uuid) to authenticated;
grant execute on function public.monthly_report(date) to authenticated;
grant execute on function public.setup_instructor(text, text, int, jsonb, numeric, text, text) to authenticated;
grant execute on function public.update_my_details(text, text, text) to authenticated;
