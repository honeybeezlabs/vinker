-- Everything a pilot instructor needs on day one.
--   * sample data to explore with, cleared in one tap
--   * importing a student list in one go
--   * a public join page and join requests (new students find the instructor)
--   * feedback and client errors from the pilot
--   * terms consent, and a deletion request (data export is client-side over RLS)

-- ============================================================ sample data

alter table public.students add column is_demo boolean not null default false;
alter table public.vehicles add column is_demo boolean not null default false;

-- Four sample students across classes, a past and a future, a debt and a credit.
create function public.load_demo_data()
returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  i public.instructors;
  v_car uuid;
  v_moto uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid;
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  n int;
  made int := 0;
  v_start timestamptz;
  v_price numeric;
begin
  select * into i from public.instructors where id = me;
  if not found then raise exception 'hege:forbidden'; end if;
  -- A brand-new instructor may not have set a price yet; sample money still needs an amount.
  v_price := coalesce(nullif(i.lesson_price, 0), 180);
  if exists (select 1 from public.students where instructor_id = me and is_demo) then raise exception 'hege:demo_exists'; end if;

  insert into public.vehicles (instructor_id, name, kind, licence_category, transmission, is_demo, annual_test_until, insurance_until, licence_until)
  values (me, 'רכב לדוגמה', 'car', 'B', 'automatic', true, today + 200, today + 9, today + 200) returning id into v_car;
  insert into public.vehicles (instructor_id, name, kind, licence_category, transmission, is_demo, annual_test_until, insurance_until, licence_until)
  values (me, 'אופנוע לדוגמה', 'motorcycle', 'A2', 'manual', true, today + 300, today + 300, today + 300) returning id into v_moto;

  insert into public.students (instructor_id, full_name, phone, licence_category, transmission, default_vehicle_id, is_demo, created_at)
  values (me, 'מיה דוגמה', '+972500000001', 'B', 'automatic', v_car, true, now() - interval '60 days') returning id into s1;
  insert into public.students (instructor_id, full_name, phone, licence_category, transmission, default_vehicle_id, is_demo, created_at)
  values (me, 'אורי דוגמה', '+972500000002', 'B', 'automatic', v_car, true, now() - interval '20 days') returning id into s2;
  insert into public.students (instructor_id, full_name, phone, licence_category, transmission, default_vehicle_id, is_demo, created_at)
  values (me, 'שני דוגמה', '+972500000003', 'A2', 'manual', v_moto, true, now() - interval '10 days') returning id into s3;
  insert into public.students (instructor_id, full_name, phone, licence_category, transmission, default_vehicle_id, is_demo, created_at)
  values (me, 'דן דוגמה', '+972500000004', 'B', 'automatic', v_car, true, now() - interval '3 days') returning id into s4;

  insert into public.student_licensing (student_id, green_form_at, eye_test_at, theory_passed_at, test_fee_paid_at)
  values (s1, today - 55, today - 55, today - 40, today - 5), (s2, today - 18, today - 18, null, null);

  -- Past lessons (count toward the test) and the next few days. A clash with a real lesson is skipped.
  for n in 1 .. 26 loop
    begin
      v_start := (((today - (2 * n + 1)) + time '07:00') at time zone 'Asia/Jerusalem');
      insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, vehicle_id, created_by, summary)
      values (me, s1, v_start, v_start + make_interval(mins => i.lesson_minutes), 1, v_price, v_car, me,
              case when n = 1 then 'נהיגה עצמאית ובטוחה. מוכנה למבחן פנימי.' end);
      made := made + 1;
    exception when exclusion_violation then null;
    end;
  end loop;
  for n in 1 .. 5 loop
    begin
      v_start := (((today - (3 * n)) + time '19:00') at time zone 'Asia/Jerusalem');
      insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, vehicle_id, created_by)
      values (me, s2, v_start, v_start + make_interval(mins => i.lesson_minutes), 1, v_price, v_car, me);
      made := made + 1;
    exception when exclusion_violation then null;
    end;
  end loop;
  for n in 1 .. 3 loop
    begin
      v_start := (((today + n) + (time '08:00' + make_interval(hours => n))) at time zone 'Asia/Jerusalem');
      insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, vehicle_id, created_by)
      values (me, case n when 1 then s2 when 2 then s3 else s4 end, v_start, v_start + make_interval(mins => i.lesson_minutes), 1,
              v_price, case n when 2 then v_moto else v_car end, me);
      made := made + 1;
    exception when exclusion_violation then null;
    end;
  end loop;

  insert into public.transactions (instructor_id, student_id, kind, amount, method, title, occurred_on) values
    (me, s1, 'payment', v_price * 26, 'transfer', 'חבילה', today - 30),
    (me, s4, 'payment', v_price * 5, 'bit', 'מקדמה', today - 2);
  insert into public.notes (instructor_id, student_id, body, pinned) values
    (me, s2, 'לחזור על כיכרות. מתוח בצמתים גדולים.', true);
  return made;
end $$;

-- Remove every sample row (lessons, money and notes go with the students).
create function public.clear_demo_data()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  delete from public.students where instructor_id = auth.uid() and is_demo;
  delete from public.vehicles where instructor_id = auth.uid() and is_demo;
end $$;
grant execute on function public.load_demo_data() to authenticated;
grant execute on function public.clear_demo_data() to authenticated;

-- ============================================================== import

-- Rows: [{full_name, phone (+972…), email, id_number (9 digits), birth_date, licence_category, transmission, address, pickup_location, notes}]
-- One result line per row. Duplicates (same phone or ID number as an existing student) are skipped.
create function public.import_students(p_rows jsonb)
returns table (row_index int, status text, student_id uuid, reason text)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  r jsonb;
  idx int := 0;
  v_id uuid;
  v_name text; v_phone text; v_idn text; v_cat text;
begin
  if not private.is_instructor() then raise exception 'hege:forbidden'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'hege:import_too_large'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    row_index := idx; idx := idx + 1; student_id := null; reason := null;
    v_name := nullif(trim(r ->> 'full_name'), '');
    v_phone := nullif(trim(r ->> 'phone'), '');
    v_idn := nullif(trim(r ->> 'id_number'), '');
    v_cat := coalesce(nullif(trim(r ->> 'licence_category'), ''), 'B');
    if v_name is null then status := 'invalid'; reason := 'name'; return next; continue; end if;
    if exists (select 1 from public.students s where s.instructor_id = me
               and ((v_phone is not null and s.phone = v_phone) or (v_idn is not null and s.id_number = v_idn))) then
      status := 'duplicate'; return next; continue;
    end if;
    begin
      insert into public.students (instructor_id, full_name, phone, email, id_number, birth_date, licence_category, transmission, address, pickup_location)
      values (me, left(v_name, 120), v_phone, nullif(trim(r ->> 'email'), ''), v_idn, nullif(r ->> 'birth_date', '')::date, v_cat,
              coalesce(nullif(r ->> 'transmission', ''), 'automatic'), nullif(left(r ->> 'address', 160), ''), nullif(left(r ->> 'pickup_location', 160), ''))
      returning id into v_id;
      if nullif(trim(r ->> 'notes'), '') is not null then
        insert into public.notes (instructor_id, student_id, body) values (me, v_id, left(r ->> 'notes', 4000));
      end if;
      status := 'created'; student_id := v_id;
    exception when check_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
      status := 'invalid'; reason := sqlerrm;
    end;
    return next;
  end loop;
end $$;
grant execute on function public.import_students(jsonb) to authenticated;

-- ===================================================== public join page

create table public.instructor_pages (
  instructor_id uuid primary key references public.instructors (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  enabled boolean not null default true,
  headline text check (headline is null or char_length(headline) <= 120),
  area text check (area is null or char_length(area) <= 120),
  about text check (about is null or char_length(about) <= 1000),
  show_price boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.instructor_pages enable row level security;
create policy "instructor_pages: own" on public.instructor_pages
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
grant select, insert, update, delete on public.instructor_pages to authenticated;

create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text not null check (phone ~ '^\+972[0-9]{8,9}$'),
  licence_category text not null default 'B',
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'new' check (status in ('new', 'accepted', 'dismissed')),
  student_id uuid references public.students (id) on delete set null,
  created_at timestamptz not null default now()
);
create index join_requests_instructor_idx on public.join_requests (instructor_id, created_at desc);
alter table public.join_requests enable row level security;
create policy "join_requests: instructor reads" on public.join_requests
  for select to authenticated using (instructor_id = auth.uid());
create policy "join_requests: instructor updates" on public.join_requests
  for update to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());
grant select, update (status) on public.join_requests to authenticated;

-- What anyone may see of an enabled page. Never the instructor's phone or email.
create function public.public_instructor_page(p_slug text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', pg.slug, 'name', p.full_name, 'business_name', i.business_name, 'headline', pg.headline,
    'area', pg.area, 'about', pg.about,
    'price', case when pg.show_price then i.lesson_price end,
    'lesson_minutes', i.lesson_minutes,
    'categories', coalesce((select jsonb_agg(distinct v.licence_category) from public.vehicles v
                            where v.instructor_id = i.id and v.active and not v.is_demo), '[]'::jsonb)
  )
  from public.instructor_pages pg
  join public.instructors i on i.id = pg.instructor_id
  join public.profiles p on p.id = i.id
  where pg.slug = lower(p_slug) and pg.enabled;
$$;
grant execute on function public.public_instructor_page(text) to anon, authenticated;

-- Anyone may ask to join through an enabled page. Rate limits: 3 per phone per day per
-- instructor, 30 per instructor per day.
create function public.request_to_join(p_slug text, p_full_name text, p_phone text, p_category text default 'B', p_message text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_instructor uuid;
begin
  select instructor_id into v_instructor from public.instructor_pages where slug = lower(p_slug) and enabled;
  if v_instructor is null then raise exception 'hege:not_found'; end if;
  if (select count(*) from public.join_requests where instructor_id = v_instructor and phone = p_phone and created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.join_requests where instructor_id = v_instructor and created_at > now() - interval '1 day') >= 30 then
    raise exception 'hege:rate_limited';
  end if;
  if p_category not in ('B', 'A', 'A1', 'A2', 'C1', 'C', 'CE', 'D', 'D1', 'D2', 'D3', '1') then raise exception 'hege:invalid_category'; end if;
  insert into public.join_requests (instructor_id, full_name, phone, licence_category, message)
  values (v_instructor, trim(p_full_name), p_phone, p_category, nullif(trim(left(p_message, 500)), ''));
  insert into public.notifications (recipient_id, kind, title, body, params)
  values (v_instructor, 'join_request', trim(p_full_name) || ' · בקשת הצטרפות', p_category,
          jsonb_build_object('student_name', trim(p_full_name), 'category', p_category));
end $$;
grant execute on function public.request_to_join(text, text, text, text, text) to anon, authenticated;

-- Turn a request into a student (no invitation yet; the UI offers to send one).
create function public.accept_join_request(p_request_id uuid)
returns public.students
language plpgsql security definer set search_path = '' as $$
declare
  r public.join_requests;
  s public.students;
begin
  select * into r from public.join_requests where id = p_request_id and instructor_id = auth.uid() for update;
  if not found then raise exception 'hege:forbidden'; end if;
  if r.status = 'accepted' then
    select * into s from public.students where id = r.student_id;
    return s;
  end if;
  select * into s from public.students where instructor_id = auth.uid() and phone = r.phone limit 1;
  if s.id is null then
    insert into public.students (instructor_id, full_name, phone, licence_category)
    values (auth.uid(), r.full_name, r.phone, r.licence_category) returning * into s;
  end if;
  update public.join_requests set status = 'accepted', student_id = s.id where id = r.id;
  return s;
end $$;
grant execute on function public.accept_join_request(uuid) to authenticated;

-- ===================================================== pilot operations

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role text,
  screen text check (screen is null or char_length(screen) <= 200),
  mood smallint check (mood is null or mood between 1 and 5),
  message text not null check (char_length(message) between 1 and 4000),
  locale text,
  app_version text,
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
create policy "feedback: own" on public.feedback
  for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
grant select, insert on public.feedback to authenticated;

create table public.client_errors (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  message text not null check (char_length(message) <= 2000),
  stack text check (stack is null or char_length(stack) <= 8000),
  url text check (url is null or char_length(url) <= 500),
  app_version text,
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  created_at timestamptz not null default now()
);
alter table public.client_errors enable row level security;
-- Write-only for the app; read by the owner through the dashboard / service role.
create policy "client_errors: report own" on public.client_errors
  for insert to authenticated with check (profile_id = auth.uid());
grant insert on public.client_errors to authenticated;
-- A runaway loop must not flood the table: at most 30 reports per user per hour.
create or replace function private.client_errors_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.client_errors where profile_id = new.profile_id and created_at > now() - interval '1 hour') >= 30 then
    return null;
  end if;
  return new;
end $$;
create trigger client_errors_rate before insert on public.client_errors
  for each row execute function private.client_errors_rate();

alter table public.profiles add column terms_version text, add column terms_accepted_at timestamptz;
create function public.accept_terms(p_version text)
returns void
language sql security definer set search_path = '' as $$
  update public.profiles set terms_version = left(p_version, 20), terms_accepted_at = now() where id = auth.uid();
$$;
grant execute on function public.accept_terms(text) to authenticated;

create table public.deletion_requests (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 1000),
  requested_at timestamptz not null default now()
);
alter table public.deletion_requests enable row level security;
create policy "deletion_requests: own" on public.deletion_requests
  for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
grant select, insert, delete on public.deletion_requests to authenticated;

-- Seed-friendly: the demo instructor has a public page.
