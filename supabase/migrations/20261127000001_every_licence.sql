-- Every licence class, not just the private car.
--
-- Instructors teach motorcycles (A2 → A1 → A), trucks, buses and tractors too, and a licence
-- has grades: what a student already holds can cut the lesson minimum (A2 holder going for A1:
-- 8 lessons, not 15) or be a precondition (A needs 12 months on A1). This migration:
--   * records the licences a student already holds (student_licences)
--   * encodes the upgrade paths from the Ministry's rules (licence_paths)
--   * tags each lesson with the class it trains for, so an upgrade starts a fresh count
--   * computes the target and a "grade" requirement from both
--   * matches vehicles to the student's class when a lesson is placed
--   * gives the curriculum a track per vehicle type

-- ============================================================== classes

alter table public.students drop constraint if exists students_licence_category_check;
alter table public.students add constraint students_licence_category_check
  check (licence_category in ('B', 'A', 'A1', 'A2', 'C1', 'C', 'CE', 'D', 'D1', 'D2', 'D3', '1'));

alter table public.vehicles drop constraint if exists vehicles_kind_check;
alter table public.vehicles add constraint vehicles_kind_check
  check (kind in ('car', 'motorcycle', 'truck', 'bus', 'tractor', 'other'));

-- Which theory-bank and curriculum track a class belongs to.
create or replace function private.licence_track(p_category text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_category in ('A', 'A1', 'A2') then 'moto'
    when p_category in ('C1', 'C', 'CE') then 'heavy'
    when p_category in ('D', 'D1', 'D2', 'D3') then 'bus'
    when p_category = '1' then 'tractor'
    else 'car'
  end;
$$;
grant execute on function private.licence_track(text) to authenticated;

-- ======================================================= held licences

create table public.student_licences (
  student_id uuid not null references public.students (id) on delete cascade,
  category text not null check (category in ('B', 'A', 'A1', 'A2', 'C1', 'C', 'CE', 'D', 'D1', 'D2', 'D3', '1')),
  obtained_on date not null check (obtained_on <= current_date + 1),
  created_at timestamptz not null default now(),
  primary key (student_id, category)
);
alter table public.student_licences enable row level security;
create policy "student_licences: instructor" on public.student_licences
  for all to authenticated
  using (student_id in (select id from public.students where instructor_id = auth.uid()))
  with check (student_id in (select id from public.students where instructor_id = auth.uid()));
create policy "student_licences: student reads own" on public.student_licences
  for select to authenticated using (student_id = (private.my_student()).id);
grant select, insert, update, delete on public.student_licences to authenticated;

-- ========================================================= upgrade paths

-- Derived by hand from the lessons_note / prerequisite / seniority columns of the Ministry's
-- "דרגות והיתרי רישיון נהיגה" dataset (see licence_rules). A row means: holding `held` for at
-- least `months` either lowers the minimum to `min_lessons`, or (when `required`) is one of the
-- licences the class demands. 'ANY' = any driving licence.
create table public.licence_paths (
  category text not null,
  held text not null,
  min_lessons int,
  required boolean not null default false,
  months int,
  primary key (category, held)
);
alter table public.licence_paths enable row level security;
create policy "licence_paths: everyone reads" on public.licence_paths for select to authenticated using (true);
grant select on public.licence_paths to authenticated;

insert into public.licence_paths (category, held, min_lessons, required, months) values
  ('A2', 'B',   0,    false, 36),  -- B for 3+ years: no lesson minimum, control test only
  ('A1', 'A2',  8,    false, null),
  ('A',  'A1',  null, true,  12),
  ('C1', 'B',   20,   false, null),
  ('C',  'C1',  null, true,  12),
  ('CE', 'C',   null, true,  null),
  ('D',  'B',   40,   true,  24),
  ('D',  'C',   null, true,  24),
  ('D',  'C1',  30,   false, null),
  ('D',  'CE',  20,   false, null),
  ('D1', 'B',   null, true,  24),
  ('D1', 'C',   null, true,  24),
  ('D2', 'B',   null, true,  24),
  ('D2', 'C1',  null, true,  24),
  ('D3', 'B',   null, true,  24),
  ('1',  'ANY', 6,    false, null);
-- Tractor: 6 lessons with a licence, 8 without (the dataset's single number is the lower one).
update public.licence_rules set min_lessons = 8 where category = '1';
insert into public.licence_rules (category, description, min_lessons, lessons_note, min_age_theory, min_age_lessons, min_age_test, min_age_licence, prerequisite, seniority, eyesight, source_updated)
select 'D2', 'אוטובוס זעיר ציבורי', null, 'לא נדרש מספר שיעורים מינימלי', 20, 20, 20, 20, 'B /C1', '24 חודשים בדרגה B או C1.', null, '2023-03-21'
where not exists (select 1 from public.licence_rules where category = 'D2');

-- The lowest minimum a student's held licences earn them, or null.
create or replace function private.reduced_minimum(p_student uuid, p_category text) returns int
language sql stable security definer set search_path = '' as $$
  select min(p.min_lessons)
  from public.licence_paths p
  join public.student_licences h on h.student_id = p_student
   and (p.held = h.category or p.held = 'ANY')
  where p.category = p_category and p.min_lessons is not null
    and (p.months is null or h.obtained_on <= current_date - make_interval(months => p.months));
$$;

-- Does the class demand a prior licence, and does the student hold one long enough?
-- Null when the class has no precondition.
create or replace function private.grade_ok(p_student uuid, p_category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.licence_paths where category = p_category and required) then null
    else exists (
      select 1 from public.licence_paths p
      join public.student_licences h on h.student_id = p_student and h.category = p.held
      where p.category = p_category and p.required
        and (p.months is null or h.obtained_on <= current_date - make_interval(months => p.months))
    )
  end;
$$;

-- ======================================================= lessons by class

alter table public.lessons add column licence_category text;
update public.lessons l set licence_category = s.licence_category from public.students s where s.id = l.student_id;
alter table public.lessons alter column licence_category set not null;

-- Rows written outside place_lesson (seed, imports) take the student's current class.
create or replace function private.lesson_default_category() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.licence_category is null then
    select licence_category into new.licence_category from public.students where id = new.student_id;
  end if;
  return new;
end $$;
create trigger lessons_default_category before insert on public.lessons
  for each row execute function private.lesson_default_category();

create or replace function private.lessons_done(p_student uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.units), 0)::int
  from public.lessons l join public.students s on s.id = l.student_id
  where l.student_id = p_student and l.status = 'scheduled' and l.ends_at < now() and l.kind <> 'test'
    and l.licence_category = s.licence_category;
$$;

-- ============================================================ readiness

drop function public.readiness_report();
drop function private.readiness(uuid, uuid);
create function private.readiness(p_instructor uuid, p_student uuid default null)
returns table (
  student_id uuid, full_name text, licence_category text, status text,
  lessons_done int, target int,
  form_ok boolean, eye_ok boolean, theory_ok boolean, lessons_ok boolean, internal_ok boolean, fee_ok boolean,
  grade_ok boolean, ready boolean, next_test_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with base as (
    select s.id, s.full_name, s.licence_category, s.status,
           private.lessons_done(s.id) as done,
           -- Student's own target, then the instructor's (category B only), then what held
           -- licences earn, then the official minimum for the class.
           coalesce(s.target_lessons, case when s.licence_category = 'B' then i.target_lessons end,
                    private.reduced_minimum(s.id, s.licence_category), lr.min_lessons, i.target_lessons) as target,
           sl.green_form_at is not null as form_ok,
           sl.eye_test_at is not null as eye_ok,
           sl.theory_passed_at is not null as theory_ok,
           exists (select 1 from public.lessons l where l.student_id = s.id and l.kind = 'internal_test' and l.result = 'pass'
                   and l.licence_category = s.licence_category) as internal_ok,
           sl.test_fee_paid_at is not null as fee_ok,
           private.grade_ok(s.id, s.licence_category) as grade_ok,
           (select min(l.starts_at) from public.lessons l
             where l.student_id = s.id and l.kind = 'test' and l.status = 'scheduled' and l.starts_at > now()) as next_test_at
    from public.students s
    join public.instructors i on i.id = s.instructor_id
    left join public.student_licensing sl on sl.student_id = s.id
    left join public.licence_rules lr on lr.category = s.licence_category
    where s.instructor_id = p_instructor and (p_student is null or s.id = p_student)
  )
  select id, full_name, licence_category, status, done, target,
         form_ok, eye_ok, theory_ok, done >= target, internal_ok, fee_ok, grade_ok,
         form_ok and eye_ok and theory_ok and done >= target and internal_ok and fee_ok and coalesce(grade_ok, true),
         next_test_at
  from base;
$$;

create function public.readiness_report()
returns table (
  student_id uuid, full_name text, licence_category text, status text,
  lessons_done int, target int,
  form_ok boolean, eye_ok boolean, theory_ok boolean, lessons_ok boolean, internal_ok boolean, fee_ok boolean,
  grade_ok boolean, ready boolean, next_test_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select * from private.readiness(auth.uid()) r where r.status = 'active' order by r.ready desc, r.lessons_done desc;
$$;
grant execute on function public.readiness_report() to authenticated;

create or replace function public.student_overview(p_student_id uuid default null)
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
    'track', private.licence_track(s.licence_category),
    'lessons_done', r.lessons_done,
    'target', r.target,
    'ready', r.ready,
    'next_test_at', r.next_test_at,
    'min_age_test', (select min_age_test from public.licence_rules where category = s.licence_category),
    'test_age_date', case when s.birth_date is not null then
        -- The ministry writes ages as years.months: 16.9 is sixteen years and nine months.
        s.birth_date + (select make_interval(years => floor(min_age_test)::int, months => round((min_age_test - floor(min_age_test)) * 10)::int)
                        from public.licence_rules where category = s.licence_category)
      end::date,
    'lessons_note', (select lessons_note from public.licence_rules where category = s.licence_category),
    'held', coalesce((select jsonb_agg(jsonb_build_object('category', h.category, 'obtained_on', h.obtained_on) order by h.obtained_on)
                      from public.student_licences h where h.student_id = s.id), '[]'::jsonb),
    'paths', coalesce((select jsonb_agg(jsonb_build_object('held', p.held, 'min_lessons', p.min_lessons, 'required', p.required, 'months', p.months))
                       from public.licence_paths p where p.category = s.licence_category), '[]'::jsonb),
    'requirements', jsonb_build_array(
      jsonb_build_object('key', 'form', 'done', r.form_ok, 'date', (select green_form_at from public.student_licensing where student_id = s.id)),
      jsonb_build_object('key', 'eye', 'done', r.eye_ok, 'date', (select eye_test_at from public.student_licensing where student_id = s.id)),
      jsonb_build_object('key', 'theory', 'done', r.theory_ok, 'date', (select theory_passed_at from public.student_licensing where student_id = s.id)),
      jsonb_build_object('key', 'lessons', 'done', r.lessons_ok, 'date', null),
      jsonb_build_object('key', 'internal', 'done', r.internal_ok, 'date', null),
      jsonb_build_object('key', 'fee', 'done', r.fee_ok, 'date', (select test_fee_paid_at from public.student_licensing where student_id = s.id))
    ) || case when r.grade_ok is null then '[]'::jsonb
              else jsonb_build_array(jsonb_build_object('key', 'grade', 'done', r.grade_ok, 'date', null)) end,
    'account', jsonb_build_object('charged', a.charged, 'paid', a.paid, 'balance', a.balance),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'area', k.area, 'title', k.title, 'level', coalesce(ss.level, 0)) order by k.sort)
      from public.skills k
      left join public.student_skills ss on ss.skill_id = k.id and ss.student_id = s.id
      where k.instructor_id = s.instructor_id and k.track in ('all', private.licence_track(s.licence_category))
    ), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'starts_at', l.starts_at, 'result', l.result, 'status', l.status, 'licence_category', l.licence_category) order by l.starts_at desc)
      from public.lessons l where l.student_id = s.id and l.kind in ('test', 'internal_test') and l.status <> 'cancelled'
    ), '[]'::jsonb)
  );
end $$;

-- ===================================================== passing a grade

-- A passed licence test records the licence the student now holds.
create or replace function private.record_passed_licence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'test' and new.result = 'pass' and old.result is distinct from 'pass' then
    insert into public.student_licences (student_id, category, obtained_on)
    values (new.student_id, new.licence_category, (new.starts_at at time zone 'Asia/Jerusalem')::date)
    on conflict (student_id, category) do nothing;
  end if;
  return new;
end $$;
create trigger lessons_record_licence after update of result on public.lessons
  for each row execute function private.record_passed_licence();

-- Move a student on to the next class (A2 → A1, B → C1…). The class they hold is kept
-- as a held licence, the count starts again, and their own target is cleared.
create function public.upgrade_licence(p_student_id uuid, p_category text)
returns public.students
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
begin
  select * into s from public.students where id = p_student_id and instructor_id = auth.uid();
  if not found then raise exception 'hege:forbidden'; end if;
  if p_category = s.licence_category then raise exception 'hege:same_category'; end if;
  if not exists (select 1 from public.licence_rules where category = p_category) then raise exception 'hege:invalid_category'; end if;

  if s.status = 'passed' or exists (select 1 from public.lessons where student_id = s.id and kind = 'test' and result = 'pass'
                                     and licence_category = s.licence_category) then
    insert into public.student_licences (student_id, category, obtained_on)
    values (s.id, s.licence_category, coalesce(
      (select max((starts_at at time zone 'Asia/Jerusalem')::date) from public.lessons
        where student_id = s.id and kind = 'test' and result = 'pass' and licence_category = s.licence_category), current_date))
    on conflict (student_id, category) do nothing;
  end if;

  update public.students
     set licence_category = p_category, status = 'active', target_lessons = null,
         default_vehicle_id = case when default_vehicle_id in (select id from public.vehicles where licence_category = p_category)
                                   then default_vehicle_id end
   where id = s.id
   returning * into s;
  -- The paperwork belongs to the previous test; the new one starts clean.
  update public.student_licensing
     set green_form_at = null, eye_test_at = null, theory_passed_at = null, test_fee_paid_at = null
   where student_id = s.id;
  return s;
end $$;
grant execute on function public.upgrade_licence(uuid, text) to authenticated;

-- ================================================= curriculum per track

alter table public.skills add column track text not null default 'all'
  check (track in ('all', 'car', 'moto', 'heavy', 'bus', 'tractor'));
alter table public.skills drop constraint skills_instructor_id_title_key;
alter table public.skills add constraint skills_instructor_track_title_key unique (instructor_id, track, title);

update public.skills set area = 'שליטה בכלי' where area = 'שליטה ברכב';
update public.skills set track = 'car' where area = 'חניה ותמרון';

create or replace function private.seed_track_skills(p_instructor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.skills (instructor_id, area, title, sort, track)
  select p_instructor, v.area, v.title, v.sort, v.track
  from (values
    ('moto',    'מגרש שליטה',       'ציוד מגן ובדיקת האופנוע לפני רכיבה', 200),
    ('moto',    'מגרש שליטה',       'נסיעה איטית ושיווי משקל', 210),
    ('moto',    'מגרש שליטה',       'שמיניות וסלאלום', 220),
    ('moto',    'מגרש שליטה',       'בלימת חירום', 230),
    ('moto',    'בכביש',            'מיקום בנתיב ומבט קדימה', 240),
    ('moto',    'בכביש',            'הטיה בפנייה', 250),
    ('heavy',   'לפני נסיעה',       'בדיקת הרכב ומערכת האוויר', 300),
    ('heavy',   'תמרון',            'שימוש במראות ושטחים מתים', 310),
    ('heavy',   'תמרון',            'פניות רחבות', 320),
    ('heavy',   'תמרון',            'נסיעה לאחור בעזרת המראות', 330),
    ('heavy',   'בדרך',             'בלם עזר והאטה בירידות', 340),
    ('heavy',   'תמרון',            'עגינה לרציף', 350),
    ('bus',     'נוסעים',           'עצירה בתחנה והתחלת נסיעה רכה', 400),
    ('bus',     'נוסעים',           'בלימה ופנייה עם נוסעים', 410),
    ('bus',     'תמרון',            'פניות רחבות בעיר', 420),
    ('car',     'חניה ותמרון',      'חניה בעלייה ובירידה', 95),
    ('tractor', 'שליטה בכלי',       'חיבור וניתוק נגרר וכלים', 500),
    ('tractor', 'בדרך',             'נסיעה בדרך חקלאית ובכביש', 510)
  ) as v(track, area, title, sort)
  on conflict (instructor_id, track, title) do nothing;
end $$;
select private.seed_track_skills(id) from public.instructors;

-- New instructors get every track.
create or replace function private.seed_default_skills_and_tracks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_default_skills(new.id);
  perform private.seed_track_skills(new.id);
  update public.skills set area = 'שליטה בכלי' where instructor_id = new.id and area = 'שליטה ברכב';
  update public.skills set track = 'car' where instructor_id = new.id and area = 'חניה ותמרון' and track = 'all';
  return new;
end $$;
create trigger instructors_seed_skills after insert on public.instructors
  for each row execute function private.seed_default_skills_and_tracks();
