-- Readiness now takes the lesson minimum from the official licence rules, and the
-- student overview reports the minimum test age and the date the student reaches it.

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
           -- Student's own target, then the instructor's (category B only), then the official minimum.
           coalesce(s.target_lessons, case when s.licence_category = 'B' then i.target_lessons end, lr.min_lessons, i.target_lessons) as target,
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
    left join public.licence_rules lr on lr.category = s.licence_category
    where s.instructor_id = p_instructor and (p_student is null or s.id = p_student)
  )
  select id, full_name, licence_category, status, done, target,
         form_ok, eye_ok, theory_ok, done >= target, internal_ok, fee_ok,
         form_ok and eye_ok and theory_ok and done >= target and internal_ok and fee_ok,
         next_test_at
  from base;
$$;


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
    'lessons_done', r.lessons_done,
    'target', r.target,
    'ready', r.ready,
    'next_test_at', r.next_test_at,
    -- The official age gate for the test, and the day the student reaches it.
    'min_age_test', (select min_age_test from public.licence_rules where category = s.licence_category),
    'test_age_date', case when s.birth_date is not null then
        -- The ministry writes ages as years.months: 16.9 is sixteen years and nine months, not 16.9 years.
        s.birth_date + (select make_interval(years => floor(min_age_test)::int, months => round((min_age_test - floor(min_age_test)) * 10)::int)
                        from public.licence_rules where category = s.licence_category)
      end::date,
    'lessons_note', (select lessons_note from public.licence_rules where category = s.licence_category),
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

