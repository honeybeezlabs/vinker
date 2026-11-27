-- pgTAP coverage for the pilot's sample data: load_demo_data() / clear_demo_data().
-- Run with `supabase test db`; everything rolls back.
begin;
select plan(20);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- I = the new instructor, Z = another instructor (the stranger), S = a student with an app account.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('d0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo-i@t.test', '{"full_name":"מורה חדש"}', now(), now()),
  ('d0000000-0000-4000-8000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo-z@t.test', '{"full_name":"מורה זר"}', now(), now()),
  ('d0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo-s@t.test', '{"full_name":"תלמיד"}', now(), now());
insert into public.instructors (id, lesson_minutes, lesson_price) values
  ('d0000000-0000-4000-8000-000000000001', 40, 180),
  ('d0000000-0000-4000-8000-000000000009', 40, 200);
update public.profiles set role = 'instructor' where id in ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000009');
update public.profiles set role = 'student' where id = 'd0000000-0000-4000-8000-000000000003';

-- One real student of I, with a real vehicle, already on the roster; and a real student of Z.
insert into public.vehicles (id, instructor_id, name, kind, licence_category) values
  ('d1000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'משאית אמיתית', 'truck', 'C1');
insert into public.students (id, instructor_id, profile_id, full_name, licence_category) values
  ('d2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003', 'תלמיד אמיתי', 'C1'),
  ('d2000000-0000-4000-8000-000000000009', 'd0000000-0000-4000-8000-000000000009', null, 'תלמיד של זר', 'B');

-- Load ---------------------------------------------------------------------------
select pg_temp.login('d0000000-0000-4000-8000-000000000001');
select is(public.load_demo_data(), 34, 'load_demo_data books 34 lessons (26 + 5 past, 3 ahead)');
select is((select count(*) from public.students where instructor_id = auth.uid() and is_demo)::int, 4, 'four sample students');
select is((select count(distinct licence_category) from public.students where instructor_id = auth.uid() and is_demo)::int, 2,
  'the samples are not only cars: a motorcycle (A2) student is among them');
select is((select count(*) from public.vehicles where instructor_id = auth.uid() and is_demo)::int, 2, 'two sample vehicles');
select is((select count(*) from public.lessons l join public.students s on s.id = l.student_id
           where l.instructor_id = auth.uid() and s.is_demo)::int, 34, 'the sample lessons belong to the sample students');
select ok((select count(*) from public.lessons l join public.students s on s.id = l.student_id
           where s.is_demo and l.starts_at > now()) = 3, 'three sample lessons are in the days ahead');
select is((select count(*) from public.transactions t join public.students s on s.id = t.student_id where s.is_demo and t.kind = 'payment')::int, 2,
  'sample payments come with them');
select is((select count(*) from public.students where instructor_id = auth.uid() and not is_demo)::int, 1, 'the real student is untouched');
select throws_like($$ select public.load_demo_data() $$, '%hege:demo_exists%', 'a second load is refused');
select is((select count(*) from public.students where instructor_id = auth.uid() and is_demo)::int, 4, 'still four after the refused load');
select pg_temp.logout();

-- Strangers -----------------------------------------------------------------------
select pg_temp.login('d0000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.clear_demo_data() $$, 'another instructor may call clear (it only ever touches their own rows)');
select pg_temp.logout();
select is((select count(*) from public.students where instructor_id = 'd0000000-0000-4000-8000-000000000001' and is_demo)::int, 4,
  'a stranger''s clear leaves my sample students alone');
select is((select count(*) from public.students where id = 'd2000000-0000-4000-8000-000000000009')::int, 1,
  'and the stranger''s own real student stays');

select pg_temp.login('d0000000-0000-4000-8000-000000000003');
select throws_like($$ select public.clear_demo_data() $$, '%hege:forbidden%', 'a student cannot clear sample data');
select throws_like($$ select public.load_demo_data() $$, '%hege:forbidden%', 'a student cannot load sample data');
select pg_temp.logout();

-- Clear ---------------------------------------------------------------------------
select pg_temp.login('d0000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.clear_demo_data() $$, 'the instructor clears the sample data');
select is((select count(*) from public.students where instructor_id = auth.uid() and is_demo)::int
        + (select count(*) from public.vehicles where instructor_id = auth.uid() and is_demo)::int
        + (select count(*) from public.lessons where instructor_id = auth.uid())::int, 0,
  'sample students, sample vehicles and their lessons are gone');
select results_eq($$ select id from public.students where instructor_id = auth.uid() $$,
  $$ values ('d2000000-0000-4000-8000-000000000001'::uuid) $$, 'the real student stays');
select is((select count(*) from public.vehicles where instructor_id = auth.uid())::int, 1, 'the real vehicle stays');
select pg_temp.logout();

-- An instructor who has not set a price yet still gets sample data (the payments need an amount).
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('d0000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'noprice@t.test', now(), now());
insert into public.instructors (id) values ('d0000000-0000-4000-8000-0000000000f1');
select set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.load_demo_data() $$, 'an instructor with no price set can load sample data');
reset role;

select * from finish();
rollback;
