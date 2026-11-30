-- pgTAP coverage for the driving-school layer: vehicles, lesson kinds, limits,
-- series, outcomes, readiness, money, notifications. Run with `supabase test db`.
begin;
select plan(40);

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
create function pg_temp.at_local(p_days int, p_time time) returns timestamptz language sql as $$
  select (((now() at time zone 'Asia/Jerusalem')::date + p_days) + p_time) at time zone 'Asia/Jerusalem';
$$;

-- I = instructor, A and B = students of I, X = another instructor.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'i2@t.test', '{"full_name":"מורה"}', now(), now()),
  ('30000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a2@t.test', '{"full_name":"תלמידה א"}', now(), now()),
  ('30000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b2@t.test', '{"full_name":"תלמיד ב"}', now(), now()),
  ('30000000-0000-4000-8000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x2@t.test', '{"full_name":"מורה אחר"}', now(), now());

select pg_temp.login('30000000-0000-4000-8000-000000000001');
select lives_ok($$
  select public.setup_instructor('מורה', '+972500000000', 40,
    '[{"weekday":0,"start":"08:00","end":"14:00"},{"weekday":1,"start":"08:00","end":"14:00"},{"weekday":2,"start":"08:00","end":"14:00"},{"weekday":3,"start":"08:00","end":"14:00"},{"weekday":4,"start":"08:00","end":"14:00"},{"weekday":5,"start":"08:00","end":"14:00"},{"weekday":6,"start":"08:00","end":"14:00"}]'::jsonb,
    200, 'טויוטה יאריס', '12-345-678')
$$, 'onboarding with a price and a first vehicle');
select is((select count(*) from public.skills where instructor_id = '30000000-0000-4000-8000-000000000001' and track in ('all', 'car'))::int, 16, 'the car curriculum is seeded');
select is((select count(distinct track) from public.skills where instructor_id = '30000000-0000-4000-8000-000000000001')::int, 6, 'every vehicle track gets a curriculum');
select is((select plate from public.vehicles where instructor_id = '30000000-0000-4000-8000-000000000001'), '12345678', 'the plate is stored as digits');
select pg_temp.logout();

update public.instructors set min_notice_hours = 0, cancel_notice_hours = 0, max_days_ahead = 30, target_lessons = 2
 where id = '30000000-0000-4000-8000-000000000001';
insert into public.students (id, instructor_id, profile_id, full_name) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'תלמידה א'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'תלמיד ב');
update public.profiles set role = 'student' where id in ('30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003');

-- Lesson kinds, price and vehicle ------------------------------------------------
select pg_temp.login('30000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(3, '08:00')) $$, 'student books a lesson');
select is((select price from public.lessons where student_id = '40000000-0000-4000-8000-000000000001'), 200.00, 'the lesson carries the instructor price');
select isnt((select vehicle_id from public.lessons where student_id = '40000000-0000-4000-8000-000000000001'), null, 'the only active vehicle is assigned automatically');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(4, '08:00'), p_kind => 'double') $$, 'student books a double lesson');
select results_eq($$ select units::int, price, (extract(epoch from ends_at - starts_at) / 60)::int from public.lessons where kind = 'double' $$,
  $$ values (2, 400.00, 80) $$, 'a double is two units, twice the price, twice the time');
select throws_like($$ select public.book_lesson(pg_temp.at_local(5, '08:00'), p_kind => 'test') $$, '%invalid_kind%', 'a student cannot book a test');
select is((select count(*) from public.available_slots(((now() at time zone 'Asia/Jerusalem')::date + 3), null, 80))::int, 7, 'double-length slots avoid the booked lesson');
select pg_temp.logout();

-- Limits and permissions ---------------------------------------------------------
update public.instructors set max_per_day = 1, max_per_week = null where id = '30000000-0000-4000-8000-000000000001';
select pg_temp.login('30000000-0000-4000-8000-000000000002');
select throws_like($$ select public.book_lesson(pg_temp.at_local(3, '10:00')) $$, '%day_limit%', 'the daily cap stops a second lesson that day');
select is((select count(*) from public.available_slots(((now() at time zone 'Asia/Jerusalem')::date + 3)))::int, 0, 'a capped day offers no slots');
select pg_temp.logout();
update public.instructors set max_per_day = null, allow_double = false where id = '30000000-0000-4000-8000-000000000001';
update public.students set can_book = false where id = '40000000-0000-4000-8000-000000000002';
select pg_temp.login('30000000-0000-4000-8000-000000000003');
select throws_like($$ select public.book_lesson(pg_temp.at_local(6, '08:00')) $$, '%booking_disabled%', 'a student without booking permission is refused');
select pg_temp.logout();
select pg_temp.login('30000000-0000-4000-8000-000000000002');
select throws_like($$ select public.book_lesson(pg_temp.at_local(6, '08:00'), p_kind => 'double') $$, '%invalid_kind%', 'doubles can be switched off');
select pg_temp.logout();

-- Series, instructor kinds -------------------------------------------------------
select pg_temp.login('30000000-0000-4000-8000-000000000001');
select results_eq($$ select booked from public.book_series(pg_temp.at_local(3, '08:00'), '40000000-0000-4000-8000-000000000002', 3) order by starts_at $$,
  $$ values (false), (true), (true) $$, 'a weekly series books the free weeks and reports the clash');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(8, '09:00'), '40000000-0000-4000-8000-000000000001', null, 'internal_test') $$, 'instructor schedules an internal test');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(9, '09:00'), '40000000-0000-4000-8000-000000000001', null, 'test', null, 90) $$, 'instructor schedules a 90-minute licence test');
select results_eq($$ select units::int, (extract(epoch from ends_at - starts_at) / 60)::int from public.lessons where kind = 'test' $$, $$ values (0, 90) $$, 'a test is no lesson unit and keeps its custom length');
select pg_temp.logout();

-- Notifications ------------------------------------------------------------------
select is((select count(*) from public.notifications where recipient_id = '30000000-0000-4000-8000-000000000001' and kind = 'lesson_booked')::int, 2, 'the instructor is told about each student booking');
select is((select count(*) from public.notifications where recipient_id = '30000000-0000-4000-8000-000000000002' and kind = 'lesson_booked')::int, 2, 'the student is told when the instructor schedules for them');
select pg_temp.login('30000000-0000-4000-8000-000000000003');
select is((select count(*) from public.notifications where recipient_id <> '30000000-0000-4000-8000-000000000003')::int, 0, 'nobody reads another person''s notifications');
select pg_temp.logout();

-- Outcomes -----------------------------------------------------------------------
-- Put two finished lessons and a finished internal test in the past for student A.
insert into public.lessons (instructor_id, student_id, starts_at, ends_at, kind, units, price) values
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', now() - interval '10 days', now() - interval '10 days' + interval '40 minutes', 'lesson', 1, 200),
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', now() - interval '9 days',  now() - interval '9 days' + interval '40 minutes',  'lesson', 1, 200),
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', now() - interval '8 days',  now() - interval '8 days' + interval '40 minutes',  'internal_test', 1, 200);

select pg_temp.login('30000000-0000-4000-8000-000000000002');
select throws_like($$ select public.edit_lesson((select id from public.lessons where kind = 'internal_test' and ends_at < now()), '{"result":"pass"}') $$, '%forbidden%', 'a student cannot grade their own test');
select lives_ok($$ select public.rate_lesson((select id from public.lessons where kind = 'lesson' and ends_at < now() order by starts_at limit 1), 5) $$, 'a student rates a finished lesson');
select is((public.student_overview() ->> 'ready')::boolean, false, 'not ready while requirements are open');
select pg_temp.logout();

select pg_temp.login('30000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.edit_lesson((select id from public.lessons where kind = 'internal_test' and ends_at < now()), '{"result":"pass","summary":"עבר יפה"}') $$, 'instructor records the internal test result and a summary');
select lives_ok($$ select public.edit_lesson((select id from public.lessons where kind = 'lesson' and ends_at < now() order by starts_at desc limit 1), '{"status":"no_show","price":0}') $$, 'instructor marks a no-show and waives the charge');
select throws_like($$ select public.edit_lesson((select id from public.lessons where kind = 'lesson' and starts_at > now() limit 1), '{"status":"no_show"}') $$, '%not_yet%', 'a future lesson cannot be a no-show');
insert into public.student_licensing (student_id, green_form_at, eye_test_at, theory_passed_at, test_fee_paid_at)
values ('40000000-0000-4000-8000-000000000001', current_date, current_date, current_date, current_date);
select results_eq($$ select lessons_done, ready from public.readiness_report() where student_id = '40000000-0000-4000-8000-000000000001' $$,
  $$ values (2, true) $$, 'two units done (the no-show does not count), every requirement met: ready');

-- Money --------------------------------------------------------------------------
insert into public.transactions (instructor_id, student_id, kind, amount, method) values
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'payment', 300, 'cash');
select results_eq($$ select charged, paid, balance from public.accounts() where student_id = '40000000-0000-4000-8000-000000000001' $$,
  $$ values (400.00, 300.00, -100.00) $$, 'charged for the lesson and the internal test, not the waived no-show');
-- Israel's date, not the server's (UTC): near midnight they are in different months.
select is((public.monthly_report((now() at time zone 'Asia/Jerusalem')::date) ->> 'income')::numeric, 300::numeric, 'the monthly report sums payments');
select pg_temp.logout();

select pg_temp.login('30000000-0000-4000-8000-000000000002');
select is((public.student_overview() -> 'account' ->> 'balance')::numeric, -100::numeric, 'the student sees their own balance');
select is((select count(*) from public.notifications where kind in ('test_result', 'lesson_summary'))::int, 1, 'the student is told about the test result');
select pg_temp.logout();

select pg_temp.login('30000000-0000-4000-8000-000000000003');
select throws_like($$ select public.student_overview('40000000-0000-4000-8000-000000000001') $$, '%forbidden%', 'a student cannot open another student''s overview');
select is((select count(*) from public.transactions)::int, 0, 'a student cannot read another student''s payments');
select pg_temp.logout();

-- A licence test that is passed closes the file.
select pg_temp.login('30000000-0000-4000-8000-000000000001');
update public.lessons set starts_at = now() - interval '2 hours', ends_at = now() - interval '30 minutes' where kind = 'test';
select pg_temp.logout();
update public.lessons set starts_at = now() - interval '2 hours', ends_at = now() - interval '30 minutes' where kind = 'test' and instructor_id = '30000000-0000-4000-8000-000000000001';
select pg_temp.login('30000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.edit_lesson((select id from public.lessons where kind = 'test'), '{"result":"pass"}') $$, 'instructor records a passed licence test');
select is((select status from public.students where id = '40000000-0000-4000-8000-000000000001'), 'passed', 'passing the test marks the student as passed');
select pg_temp.logout();

-- Official licence rules ---------------------------------------------------------
select is((select min_lessons from public.licence_rules where category = 'A2'), 15, 'the A2 minimum comes from the ministry dataset');
update public.students set licence_category = 'A2', target_lessons = null where id = '40000000-0000-4000-8000-000000000002';
select pg_temp.login('30000000-0000-4000-8000-000000000001');
select is((select target from public.readiness_report() where student_id = '40000000-0000-4000-8000-000000000002'), 15, 'a motorcycle student gets the official minimum, not the car target');
select pg_temp.logout();
update public.students set birth_date = '2010-01-01' where id = '40000000-0000-4000-8000-000000000002';
select pg_temp.login('30000000-0000-4000-8000-000000000001');
select is((public.student_overview('40000000-0000-4000-8000-000000000002') ->> 'test_age_date'), '2026-01-01', 'A2 test age is 16 years exactly');
select pg_temp.logout();

select * from finish();
rollback;
