-- A school owner who employs instructors and runs their diaries.
--
-- Roles in a school:
--   owner       runs the school
--   instructor  an independent partner: shares vehicles, keeps their own students and money
--   employee    works for the owner: the owner manages their diary, students and money
--
-- How the owner manages an employee: the app sends `x-acting-instructor: <employee id>` on every
-- REST/RPC request. `private.acting_instructor()` returns that id ONLY when the signed-in user owns
-- the school the employee works for; otherwise it returns the signed-in user. Every row-level
-- policy and RPC that meant "the instructor is me" now means "the instructor is the one I am
-- acting as", so the owner sees exactly one instructor's data at a time and nothing changes for
-- anyone who does not send the header. Documents and signatures stay with the instructor
-- (end-to-end keys belong to the instructor and the student).

alter table public.school_members drop constraint school_members_role_check;
alter table public.school_members add constraint school_members_role_check check (role in ('owner', 'instructor', 'employee'));
alter table public.school_invites add column role text not null default 'instructor' check (role in ('instructor', 'employee'));

create or replace function private.acting_instructor() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_header text := nullif(current_setting('request.headers', true), '')::json ->> 'x-acting-instructor';
  v_target uuid;
begin
  if v_header is null or auth.uid() is null or v_header !~* '^[0-9a-f-]{36}$' then return auth.uid(); end if;
  v_target := v_header::uuid;
  if v_target = auth.uid() then return auth.uid(); end if;
  if exists (select 1 from public.school_members m join public.schools s on s.id = m.school_id
             where m.instructor_id = v_target and m.role = 'employee' and s.owner_id = auth.uid()) then
    return v_target;
  end if;
  return auth.uid();
end $$;
grant execute on function private.acting_instructor() to authenticated;

-- ============================================================ row security

-- Rewrite "instructor_id = auth.uid()" (and the instructors row's "id = auth.uid()") to the acting
-- instructor, in every public policy except the ones that must stay personal. (On profiles this
-- touches only "instructor sees linked students": the owner acting sees the employee's students.)
do $$
declare
  p record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  for p in
    select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public'
      and tablename not in ('documents', 'sign_requests', 'join_requests', 'instructor_pages', 'schools', 'school_members',
                            'school_invites', 'feedback', 'client_errors', 'deletion_requests', 'push_subscriptions',
                            'doc_public_keys', 'doc_key_backups', 'notifications')
      and (coalesce(qual, '') ~ 'instructor_id = auth\.uid\(\)' or coalesce(with_check, '') ~ 'instructor_id = auth\.uid\(\)'
           or (tablename = 'instructors' and policyname = 'instructors: own'))
  loop
    v_qual := regexp_replace(p.qual, 'instructor_id = auth\.uid\(\)', 'instructor_id = ( SELECT private.acting_instructor())', 'g');
    v_check := regexp_replace(p.with_check, 'instructor_id = auth\.uid\(\)', 'instructor_id = ( SELECT private.acting_instructor())', 'g');
    if p.tablename = 'instructors' then
      v_qual := regexp_replace(v_qual, '\(id = auth\.uid\(\)\)', '(id = ( SELECT private.acting_instructor()))', 'g');
      v_check := regexp_replace(v_check, '\(id = auth\.uid\(\)\)', '(id = ( SELECT private.acting_instructor()))', 'g');
    end if;
    v_sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if v_qual is not null then v_sql := v_sql || format(' using (%s)', v_qual); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end $$;

-- ===================================================================== RPCs

-- Same rewrite inside the instructor-side functions. `cancelled_by` keeps the real actor.
do $$
declare
  f record;
  v_def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in ('accounts', 'available_slots', 'book_lesson', 'book_series', 'cancel_lesson', 'clear_demo_data', 'edit_lesson',
                        'import_students', 'load_demo_data', 'monthly_report', 'readiness_report', 'reschedule_lesson',
                        'set_availability', 'student_overview', 'upgrade_licence', 'vehicle_board')
  loop
    v_def := pg_get_functiondef(f.oid);
    v_def := replace(v_def, 'cancelled_by = auth.uid()', 'cancelled_by = __ACTOR__');
    v_def := replace(v_def, 'auth.uid()', 'private.acting_instructor()');
    v_def := replace(v_def, 'cancelled_by = __ACTOR__', 'cancelled_by = auth.uid()');
    execute v_def;
  end loop;
end $$;

-- An employee does not set their own prices: the school does (the owner acting for them can).
create or replace function private.employee_prices_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() = new.id
     and exists (select 1 from public.school_members where instructor_id = new.id and role = 'employee')
     and (new.lesson_price is distinct from old.lesson_price or new.test_price is distinct from old.test_price) then
    raise exception 'hege:managed_by_school';
  end if;
  return new;
end $$;
create trigger instructors_employee_prices before update on public.instructors
  for each row execute function private.employee_prices_guard();

-- ======================================================= who hears about it

-- Lessons: the student hears about what the instructor (or the owner for them) did, and the
-- instructor hears about what the student did. When the owner acts for an employee, the employee
-- hears too.
create or replace function private.notify_lesson() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  s public.students;
  v_by_student boolean;
  v_when text;
  v_kind text;
  v_title_student text;
  v_title_instructor text;
  v_params jsonb;
begin
  if v_actor is null then return new; end if;
  select * into s from public.students where id = new.student_id;
  v_by_student := (v_actor = s.profile_id);
  v_when := to_char(new.starts_at at time zone 'Asia/Jerusalem', 'DD.MM') || ' בשעה ' ||
            to_char(new.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI');

  if tg_op = 'INSERT' then
    v_kind := 'lesson_booked'; v_title_student := 'נקבע לך שיעור'; v_title_instructor := s.full_name || ' · שיעור חדש';
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    v_kind := 'lesson_cancelled'; v_title_student := 'השיעור בוטל'; v_title_instructor := s.full_name || ' · ביטול שיעור';
  elsif new.starts_at <> old.starts_at then
    v_kind := 'lesson_moved'; v_title_student := 'השיעור הועבר'; v_title_instructor := s.full_name || ' · העברת שיעור';
  elsif not v_by_student and new.result is distinct from old.result and new.result is not null then
    v_kind := 'test_result'; v_title_student := case when new.result = 'pass' then 'עברת! כל הכבוד' else 'תוצאת המבחן עודכנה' end;
  elsif not v_by_student and new.summary is distinct from old.summary and new.summary is not null then
    v_kind := 'lesson_summary'; v_title_student := 'סיכום שיעור חדש';
  else
    return new;
  end if;

  if not v_by_student and s.profile_id is not null then
    v_params := jsonb_build_object('to_student', true, 'student_name', s.full_name, 'starts_at', new.starts_at, 'result', new.result);
    insert into public.notifications (recipient_id, kind, title, body, lesson_id, student_id, params)
    values (s.profile_id, v_kind, v_title_student, v_when, new.id, new.student_id, v_params);
  end if;
  if v_kind in ('lesson_booked', 'lesson_cancelled', 'lesson_moved') and v_actor <> new.instructor_id then
    v_params := jsonb_build_object('to_student', false, 'student_name', s.full_name, 'starts_at', new.starts_at, 'result', new.result,
                                   'by_school', not v_by_student);
    insert into public.notifications (recipient_id, kind, title, body, lesson_id, student_id, params)
    values (new.instructor_id, v_kind, v_title_instructor, v_when, new.id, new.student_id, v_params);
  end if;
  return new;
end $$;

-- Messages: "to the student" means the sender is not the student (the owner may write for an
-- employee). System reminders have no signed-in user and are sent as the instructor.
create or replace function private.message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select instructor_id into new.instructor_id from public.students where id = new.student_id;
  if new.instructor_id is null then raise exception 'hege:forbidden'; end if;
  if auth.uid() is null then
    -- Only the database itself (scheduled reminders, service role) writes without a user.
    if new.sender_id is distinct from new.instructor_id then raise exception 'hege:forbidden'; end if;
  elsif new.sender_id is distinct from auth.uid() then
    raise exception 'hege:forbidden';
  end if;
  new.read_at := null;
  new.created_at := now();
  return new;
end $$;

create or replace function private.notify_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
  v_to_student boolean;
  v_to uuid;
  v_preview text;
begin
  select * into s from public.students where id = new.student_id;
  v_to_student := new.sender_id is distinct from s.profile_id;
  v_to := case when v_to_student then s.profile_id else new.instructor_id end;
  if v_to is null then return new; end if;
  v_preview := left(regexp_replace(btrim(new.body), '\s+', ' ', 'g'), 140);
  insert into public.notifications (recipient_id, kind, title, body, student_id, params)
  values (v_to, 'message',
          case when v_to_student then 'הודעה חדשה מהמורה' else s.full_name || ' · הודעה חדשה' end,
          v_preview, s.id,
          jsonb_build_object('student_name', s.full_name, 'preview', v_preview, 'to_student', v_to_student));
  return new;
end $$;

-- ================================================================ the team

-- Invites carry the role: a partner who shares vehicles, or an employee the owner manages.
drop function public.school_invite();
create function public.school_invite(p_role text default 'instructor')
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_token text;
begin
  if p_role not in ('instructor', 'employee') then raise exception 'hege:invalid_role'; end if;
  select id into v_school from public.schools where owner_id = auth.uid();
  if v_school is null then raise exception 'hege:forbidden'; end if;
  select token into v_token from public.school_invites
   where school_id = v_school and role = p_role and expires_at > now() order by created_at desc limit 1;
  if v_token is null then
    insert into public.school_invites (school_id, created_by, role) values (v_school, auth.uid(), p_role) returning token into v_token;
  end if;
  return v_token;
end $$;
revoke execute on function public.school_invite(text) from public, anon;
grant execute on function public.school_invite(text) to authenticated;

drop function public.school_invite_preview(text);
create function public.school_invite_preview(p_token text)
returns table (school_name text, owner_name text, role text)
language sql stable security definer set search_path = '' as $$
  select s.name, p.full_name, i.role
  from public.school_invites i
  join public.schools s on s.id = i.school_id
  join public.profiles p on p.id = s.owner_id
  where i.token = p_token and i.expires_at > now();
$$;
revoke execute on function public.school_invite_preview(text) from public;
grant execute on function public.school_invite_preview(text) to anon, authenticated;

create or replace function public.join_school(p_token text)
returns public.schools
language plpgsql security definer set search_path = '' as $$
declare
  sc public.schools;
  v_role text;
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  select s.* into sc from public.school_invites i join public.schools s on s.id = i.school_id
   where i.token = p_token and i.expires_at > now();
  select i.role into v_role from public.school_invites i where i.token = p_token;
  if sc.id is null then raise exception 'hege:invite_invalid'; end if;
  if exists (select 1 from public.school_members where instructor_id = auth.uid()) then raise exception 'hege:already_in_school'; end if;
  insert into public.school_members (school_id, instructor_id, role) values (sc.id, auth.uid(), coalesce(v_role, 'instructor'));
  return sc;
end $$;

-- The owner may release an employee to partner (giving up access). Going the other way needs the
-- instructor's consent, so it happens only through an employee invite.
create function public.release_employee(p_instructor_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.school_members m set role = 'instructor'
   where m.instructor_id = p_instructor_id and m.role = 'employee'
     and m.school_id in (select id from public.schools where owner_id = auth.uid());
  if not found then raise exception 'hege:forbidden'; end if;
end $$;
grant execute on function public.release_employee(uuid) to authenticated;

-- The instructors the owner can act for (themselves first).
create function public.my_team()
returns table (instructor_id uuid, full_name text, role text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select auth.uid(), p.full_name, coalesce(m.role, 'owner'), true
  from public.profiles p left join public.school_members m on m.instructor_id = p.id
  where p.id = auth.uid()
  union all
  select m.instructor_id, p.full_name, m.role, false
  from public.schools s
  join public.school_members m on m.school_id = s.id and m.role = 'employee'
  join public.profiles p on p.id = m.instructor_id
  where s.owner_id = auth.uid()
  order by 4 desc, 2;
$$;
grant execute on function public.my_team() to authenticated;

-- The owner's day across the team: every lesson of the owner and their employees, with names.
create function public.team_day(p_day date)
returns table (lesson_id uuid, instructor_id uuid, instructor_name text, student_id uuid, student_name text,
               starts_at timestamptz, ends_at timestamptz, kind text, status text, vehicle_name text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.instructor_id, ip.full_name, l.student_id, st.full_name, l.starts_at, l.ends_at, l.kind, l.status::text, v.name
  from public.lessons l
  join public.students st on st.id = l.student_id
  join public.profiles ip on ip.id = l.instructor_id
  left join public.vehicles v on v.id = l.vehicle_id
  where l.status <> 'cancelled'
    and l.starts_at >= (p_day::timestamp at time zone 'Asia/Jerusalem')
    and l.starts_at < ((p_day + 1)::timestamp at time zone 'Asia/Jerusalem')
    and (l.instructor_id = auth.uid()
         or l.instructor_id in (select m.instructor_id from public.schools s join public.school_members m on m.school_id = s.id
                                where s.owner_id = auth.uid() and m.role = 'employee'))
  order by l.starts_at, ip.full_name;
$$;
grant execute on function public.team_day(date) to authenticated;

-- Move a student to another instructor of the team (future lessons move with them).
create function public.assign_student(p_student_id uuid, p_instructor_id uuid)
returns public.students
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
  v_owner uuid := auth.uid();
  v_team uuid[];
begin
  select array_agg(x.instructor_id) into v_team from public.my_team() x;
  select * into s from public.students where id = p_student_id;
  if s.id is null or not (s.instructor_id = any(v_team)) or not (p_instructor_id = any(v_team)) then raise exception 'hege:forbidden'; end if;
  if s.instructor_id = p_instructor_id then return s; end if;
  begin
    update public.lessons set instructor_id = p_instructor_id
     where student_id = s.id and status = 'scheduled' and starts_at > now();
  exception when exclusion_violation then
    raise exception 'hege:slot_taken';  -- the new instructor is busy at one of the student's lesson times
  end;
  update public.students set instructor_id = p_instructor_id, default_vehicle_id = null where id = s.id returning * into s;
  return s;
end $$;
grant execute on function public.assign_student(uuid, uuid) to authenticated;

revoke execute on function public.release_employee(uuid), public.my_team(), public.team_day(date), public.assign_student(uuid, uuid) from public, anon;
