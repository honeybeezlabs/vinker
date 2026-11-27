-- A driving school: several instructors, shared vehicles.
--
-- Each instructor still owns their students, diary and money; a school adds
--   * membership (owner + instructors) and an invite link
--   * vehicles shared with the school, which any member can put in a lesson
--   * a hard rule that one vehicle is never in two lessons at once, whoever books it
--   * a board of who has which vehicle when (no student names cross instructors)
--   * an owner's view of each member's month

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  owner_id uuid not null references public.instructors (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.school_members (
  school_id uuid not null references public.schools (id) on delete cascade,
  instructor_id uuid not null unique references public.instructors (id) on delete cascade, -- one school per instructor
  role text not null default 'instructor' check (role in ('owner', 'instructor')),
  joined_at timestamptz not null default now(),
  primary key (school_id, instructor_id)
);

create table public.school_invites (
  token text primary key default encode(extensions.gen_random_bytes(18), 'hex'),
  school_id uuid not null references public.schools (id) on delete cascade,
  created_by uuid not null references public.instructors (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);

alter table public.vehicles add column school_id uuid references public.schools (id) on delete set null;

create or replace function private.my_school_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select school_id from public.school_members where instructor_id = auth.uid();
$$;
grant execute on function private.my_school_id() to authenticated;

-- May this instructor put this vehicle in a lesson? Their own, or one shared with their school.
create or replace function private.vehicle_usable(p_instructor uuid, p_vehicle uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.vehicles v
    where v.id = p_vehicle and v.active
      and (v.instructor_id = p_instructor
           or (v.school_id is not null and v.school_id = (select school_id from public.school_members where instructor_id = p_instructor)))
  );
$$;

-- ================================================================== RLS

alter table public.schools enable row level security;
alter table public.school_members enable row level security;
alter table public.school_invites enable row level security;

create policy "schools: members read" on public.schools
  for select to authenticated using (id = private.my_school_id());
create policy "schools: owner renames" on public.schools
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "school_members: members read" on public.school_members
  for select to authenticated using (school_id = private.my_school_id());
create policy "school_invites: owner" on public.school_invites
  for select to authenticated using (school_id in (select id from public.schools where owner_id = auth.uid()));
create policy "vehicles: school members read shared" on public.vehicles
  for select to authenticated using (school_id is not null and school_id = private.my_school_id());
-- Members see each other's names (and nothing else of each other's profile).
create policy "profiles: school members" on public.profiles
  for select to authenticated using (id in (select instructor_id from public.school_members where school_id = private.my_school_id()));
grant select on public.schools, public.school_members, public.school_invites to authenticated;
grant update (name) on public.schools to authenticated;

-- A vehicle sits in one live lesson at a time, across every instructor of the school.
alter table public.lessons add constraint lessons_no_vehicle_overlap exclude using gist (
  vehicle_id with =,
  tstzrange(starts_at, ends_at, '[)') with &&
) where (status = 'scheduled' and vehicle_id is not null);

-- ============================================================ scheduling

-- The vehicle a lesson would use, when the caller did not choose: the student's default if
-- it suits their class, else the one active vehicle of that class the instructor can use.
create or replace function private.pick_vehicle(p_instructor uuid, p_student public.students) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  if p_student.default_vehicle_id is not null and private.vehicle_usable(p_instructor, p_student.default_vehicle_id)
     and (select licence_category from public.vehicles where id = p_student.default_vehicle_id) = p_student.licence_category then
    return p_student.default_vehicle_id;
  end if;
  select (array_agg(x.id))[1] into v from (
    select id from public.vehicles
    where active and licence_category = p_student.licence_category
      and (instructor_id = p_instructor or (school_id is not null and school_id = (select school_id from public.school_members where instructor_id = p_instructor)))
  ) x having count(*) = 1;
  return v;
end $$;

-- Is the vehicle busy with another instructor's lesson in this window? (The instructor's own
-- lessons are already caught by their own overlap rule.)
create or replace function private.vehicle_busy(p_vehicle uuid, p_instructor uuid, p_starts timestamptz, p_ends timestamptz, p_ignore uuid default null)
returns boolean
language sql stable security definer set search_path = '' as $$
  select p_vehicle is not null and exists (
    select 1 from public.lessons l
    where l.vehicle_id = p_vehicle and l.status = 'scheduled' and l.instructor_id <> p_instructor
      and l.id is distinct from p_ignore
      and tstzrange(l.starts_at, l.ends_at, '[)') && tstzrange(p_starts, p_ends, '[)')
  );
$$;

create or replace function private.slot_problem(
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
  s public.students;
  v_end timestamptz;
  v_problem text;
  v_vehicle uuid;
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

  -- A shared vehicle another instructor already has at that time.
  if p_ignore_lesson is not null then
    select vehicle_id into v_vehicle from public.lessons where id = p_ignore_lesson;
  elsif p_student is not null then
    select * into s from public.students where id = p_student;
    v_vehicle := private.pick_vehicle(p_instructor, s);
  end if;
  if private.vehicle_busy(v_vehicle, p_instructor, p_starts, v_end, p_ignore_lesson) then return 'vehicle_busy'; end if;

  return null;
end $$;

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
  v_constraint text;
begin
  select * into i from public.instructors where id = p_instructor;
  if date_trunc('minute', p_starts) <> p_starts then raise exception 'hege:invalid_time'; end if;
  if p_kind not in ('lesson', 'double', 'test_prep', 'internal_test', 'test') then raise exception 'hege:invalid_kind'; end if;

  v_minutes := private.kind_minutes(i.lesson_minutes, p_kind, p_minutes);
  if v_minutes not between 15 and 300 then raise exception 'hege:invalid_duration'; end if;
  v_units := case p_kind when 'double' then 2 when 'test' then 0 else 1 end;
  v_price := case when p_kind = 'test' then i.test_price else coalesce(p_student.lesson_price, i.lesson_price) * v_units end;

  if v_vehicle is not null then
    if not private.vehicle_usable(p_instructor, v_vehicle) then raise exception 'hege:forbidden'; end if;
    -- A lesson trains for one class; the vehicle has to be of that class.
    if (select licence_category from public.vehicles where id = v_vehicle) <> p_student.licence_category then
      raise exception 'hege:vehicle_category';
    end if;
  else
    v_vehicle := private.pick_vehicle(p_instructor, p_student);
  end if;

  perform pg_advisory_xact_lock(hashtext('hege:lessons:' || p_instructor::text));
  if v_vehicle is not null then perform pg_advisory_xact_lock(hashtext('hege:vehicle:' || v_vehicle::text)); end if;

  v_problem := private.slot_problem(p_instructor, p_starts, v_minutes, p_student_rules, null, p_student.id);
  if v_problem is null and private.vehicle_busy(v_vehicle, p_instructor, p_starts, p_starts + make_interval(mins => v_minutes)) then
    v_problem := 'vehicle_busy';
  end if;
  if v_problem is not null then raise exception 'hege:%', v_problem; end if;

  begin
    insert into public.lessons (instructor_id, student_id, starts_at, ends_at, kind, units, price, vehicle_id, note, pickup_location, created_by, licence_category)
    values (p_instructor, p_student.id, p_starts, p_starts + make_interval(mins => v_minutes), p_kind, v_units, v_price, v_vehicle,
            nullif(left(p_note, 500), ''), coalesce(nullif(left(p_pickup, 160), ''), p_student.pickup_location), auth.uid(),
            p_student.licence_category)
    returning * into v_lesson;
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    raise exception 'hege:%', case when v_constraint = 'lessons_no_vehicle_overlap' then 'vehicle_busy' else 'slot_taken' end;
  end;
  return v_lesson;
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
  v_constraint text;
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
  if l.vehicle_id is not null then perform pg_advisory_xact_lock(hashtext('hege:vehicle:' || l.vehicle_id::text)); end if;

  v_problem := private.slot_problem(i.id, p_starts_at, v_minutes, v_student_rules, l.id, l.student_id);
  if v_problem is not null then raise exception 'hege:%', v_problem; end if;

  begin
    update public.lessons
       set starts_at = p_starts_at,
           ends_at = p_starts_at + make_interval(mins => v_minutes)
     where id = l.id
     returning * into l;
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    raise exception 'hege:%', case when v_constraint = 'lessons_no_vehicle_overlap' then 'vehicle_busy' else 'slot_taken' end;
  end;
  return l;
end $$;

create or replace function public.edit_lesson(p_lesson_id uuid, p_patch jsonb)
returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  l public.lessons;
  v_status public.lesson_status;
  v_vehicle uuid;
  v_constraint text;
begin
  select * into l from public.lessons where id = p_lesson_id and instructor_id = auth.uid();
  if not found then raise exception 'hege:forbidden'; end if;

  if p_patch ? 'status' then
    v_status := (p_patch ->> 'status')::public.lesson_status;
    if l.status = 'cancelled' or v_status not in ('scheduled', 'no_show') then raise exception 'hege:invalid_status'; end if;
    if v_status = 'no_show' and l.starts_at > now() then raise exception 'hege:not_yet'; end if;
  end if;
  if p_patch ? 'result' and l.kind not in ('test', 'internal_test') then raise exception 'hege:invalid_kind'; end if;
  if p_patch ? 'vehicle_id' and p_patch ->> 'vehicle_id' is not null then
    v_vehicle := (p_patch ->> 'vehicle_id')::uuid;
    if not private.vehicle_usable(auth.uid(), v_vehicle) then raise exception 'hege:forbidden'; end if;
    if (select licence_category from public.vehicles where id = v_vehicle) <> l.licence_category then raise exception 'hege:vehicle_category'; end if;
    perform pg_advisory_xact_lock(hashtext('hege:vehicle:' || v_vehicle::text));
    if l.status = 'scheduled' and private.vehicle_busy(v_vehicle, auth.uid(), l.starts_at, l.ends_at, l.id) then raise exception 'hege:vehicle_busy'; end if;
  end if;

  begin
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
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    raise exception 'hege:%', case when v_constraint = 'lessons_no_vehicle_overlap' then 'vehicle_busy' else 'slot_taken' end;
  end;

  if l.kind = 'test' and l.result = 'pass' then
    update public.students set status = 'passed' where id = l.student_id and licence_category = l.licence_category;
  end if;
  return l;
end $$;

-- ============================================================== the school

create function public.create_school(p_name text)
returns public.schools
language plpgsql security definer set search_path = '' as $$
declare
  sc public.schools;
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  if exists (select 1 from public.school_members where instructor_id = auth.uid()) then raise exception 'hege:already_in_school'; end if;
  insert into public.schools (name, owner_id) values (trim(p_name), auth.uid()) returning * into sc;
  insert into public.school_members (school_id, instructor_id, role) values (sc.id, auth.uid(), 'owner');
  return sc;
end $$;

create function public.school_invite()
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_token text;
begin
  select id into v_school from public.schools where owner_id = auth.uid();
  if v_school is null then raise exception 'hege:forbidden'; end if;
  select token into v_token from public.school_invites where school_id = v_school and expires_at > now() order by created_at desc limit 1;
  if v_token is null then
    insert into public.school_invites (school_id, created_by) values (v_school, auth.uid()) returning token into v_token;
  end if;
  return v_token;
end $$;

create function public.school_invite_preview(p_token text)
returns table (school_name text, owner_name text)
language sql stable security definer set search_path = '' as $$
  select s.name, p.full_name
  from public.school_invites i
  join public.schools s on s.id = i.school_id
  join public.profiles p on p.id = s.owner_id
  where i.token = p_token and i.expires_at > now();
$$;

create function public.join_school(p_token text)
returns public.schools
language plpgsql security definer set search_path = '' as $$
declare
  sc public.schools;
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  select s.* into sc from public.school_invites i join public.schools s on s.id = i.school_id
   where i.token = p_token and i.expires_at > now();
  if sc.id is null then raise exception 'hege:invite_invalid'; end if;
  if exists (select 1 from public.school_members where instructor_id = auth.uid()) then raise exception 'hege:already_in_school'; end if;
  insert into public.school_members (school_id, instructor_id) values (sc.id, auth.uid());
  return sc;
end $$;

-- Leave (or, as owner, remove someone). Shared vehicles of the leaver stop being shared.
create function public.leave_school(p_instructor_id uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_target uuid := coalesce(p_instructor_id, auth.uid());
  v_school uuid := private.my_school_id();
begin
  if v_school is null then raise exception 'hege:not_in_school'; end if;
  if v_target <> auth.uid() and not exists (select 1 from public.schools where id = v_school and owner_id = auth.uid()) then
    raise exception 'hege:forbidden';
  end if;
  if exists (select 1 from public.schools where id = v_school and owner_id = v_target) then raise exception 'hege:owner_cannot_leave'; end if;
  update public.vehicles set school_id = null where instructor_id = v_target and school_id = v_school;
  delete from public.school_members where school_id = v_school and instructor_id = v_target;
end $$;

-- Share one of my vehicles with my school, or take it back.
create function public.share_vehicle(p_vehicle_id uuid, p_shared boolean)
returns public.vehicles
language plpgsql security definer set search_path = '' as $$
declare
  v public.vehicles;
  v_school uuid := private.my_school_id();
begin
  if p_shared and v_school is null then raise exception 'hege:not_in_school'; end if;
  update public.vehicles set school_id = case when p_shared then v_school end
   where id = p_vehicle_id and instructor_id = auth.uid()
   returning * into v;
  if v.id is null then raise exception 'hege:forbidden'; end if;
  return v;
end $$;

-- Who has which shared vehicle when. Instructor names only; students stay with their instructor.
create function public.vehicle_board(p_from date, p_to date)
returns table (vehicle_id uuid, vehicle_name text, starts_at timestamptz, ends_at timestamptz, instructor_id uuid, instructor_name text, mine boolean)
language sql stable security definer set search_path = '' as $$
  select v.id, v.name, l.starts_at, l.ends_at, l.instructor_id, p.full_name, l.instructor_id = auth.uid()
  from public.vehicles v
  join public.lessons l on l.vehicle_id = v.id and l.status = 'scheduled'
  join public.profiles p on p.id = l.instructor_id
  where v.school_id is not null and v.school_id = private.my_school_id()
    and l.starts_at >= (p_from::timestamp at time zone 'Asia/Jerusalem')
    and l.starts_at < ((p_to + 1)::timestamp at time zone 'Asia/Jerusalem')
  order by l.starts_at;
$$;

-- The school at a glance: members, and for the owner, each member's month so far.
create function public.school_overview()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sc public.schools;
  v_owner boolean;
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem';
begin
  select * into sc from public.schools where id = private.my_school_id();
  if sc.id is null then return null; end if;
  v_owner := sc.owner_id = auth.uid();
  return jsonb_build_object(
    'id', sc.id, 'name', sc.name, 'is_owner', v_owner, 'owner_id', sc.owner_id,
    'members', (
      select jsonb_agg(jsonb_build_object(
        'instructor_id', m.instructor_id, 'full_name', p.full_name, 'role', m.role, 'joined_at', m.joined_at,
        'phone', case when v_owner then p.phone end,
        'students', case when v_owner then (select count(*) from public.students s where s.instructor_id = m.instructor_id and s.status = 'active') end,
        'lessons_month', case when v_owner then (select count(*) from public.lessons l where l.instructor_id = m.instructor_id
                              and l.status = 'scheduled' and l.kind <> 'test' and l.starts_at >= v_month and l.starts_at < now()) end,
        'income_month', case when v_owner then (select coalesce(sum(t.amount), 0) from public.transactions t where t.instructor_id = m.instructor_id
                              and t.kind = 'payment' and t.occurred_on >= v_month::date) end
      ) order by m.role desc, p.full_name)
      from public.school_members m join public.profiles p on p.id = m.instructor_id
      where m.school_id = sc.id
    ),
    'vehicles', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'plate', v.plate, 'kind', v.kind, 'licence_category', v.licence_category,
                                          'owner_id', v.instructor_id, 'owner_name', p.full_name) order by v.name)
      from public.vehicles v join public.profiles p on p.id = v.instructor_id
      where v.school_id = sc.id and v.active
    ), '[]'::jsonb)
  );
end $$;

grant execute on function public.create_school(text) to authenticated;
grant execute on function public.school_invite() to authenticated;
grant execute on function public.school_invite_preview(text) to anon, authenticated;
grant execute on function public.join_school(text) to authenticated;
grant execute on function public.leave_school(uuid) to authenticated;
grant execute on function public.share_vehicle(uuid, boolean) to authenticated;
grant execute on function public.vehicle_board(date, date) to authenticated;
grant execute on function public.school_overview() to authenticated;

-- A student sees the vehicle of each of their lessons, even one shared by another instructor.
create policy "vehicles: students read their lessons" on public.vehicles
  for select to authenticated using (id in (select vehicle_id from public.lessons where student_id = (private.my_student()).id));
