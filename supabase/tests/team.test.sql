-- The school owner runs employees' diaries through x-acting-instructor; partners stay private.
-- Automatic lesson reminders. Run with `supabase test db`.
begin;
select plan(28);

create function pg_temp.login(p_uid uuid, p_acting uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', case when p_acting is null then '{}' else json_build_object('x-acting-instructor', p_acting)::text end, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(uuid, uuid) to authenticated;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.headers', '{}', true);
end $$;
grant execute on function pg_temp.logout() to authenticated;
create function pg_temp.at_local(p_days int, p_time time) returns timestamptz language sql as $$
  select (((now() at time zone 'Asia/Jerusalem')::date + p_days) + p_time) at time zone 'Asia/Jerusalem';
$$;
grant execute on function pg_temp.at_local(int, time) to authenticated;

-- O owner, E employee, P partner; SE student of E (in the app), SP student of P.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('e0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'o@t.test', '{"full_name":"בעלים"}', now(), now()),
  ('e0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e@t.test', '{"full_name":"שכיר"}', now(), now()),
  ('e0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p@t.test', '{"full_name":"שותף"}', now(), now()),
  ('e0000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'se@t.test', '{"full_name":"שלומי"}', now(), now()),
  ('e0000000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ar@t.test', '{"full_name":"סמיר"}', now(), now());
insert into public.instructors (id, min_notice_hours, max_days_ahead, lesson_price) values
  ('e0000000-0000-4000-8000-000000000001', 0, 30, 200), ('e0000000-0000-4000-8000-000000000002', 0, 30, 180), ('e0000000-0000-4000-8000-000000000003', 0, 30, 190);
update public.profiles set role = 'instructor' where id in ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003');
update public.profiles set role = 'student' where id in ('e0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000005');
update public.profiles set locale = 'ar' where id = 'e0000000-0000-4000-8000-000000000005';
insert into public.instructor_availability (instructor_id, weekday, start_time, end_time)
select i, d, '06:00', '22:00' from unnest(array['e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002']::uuid[]) i, generate_series(0, 6) d;
insert into public.schools (id, name, owner_id) values ('e1000000-0000-4000-8000-000000000001', 'בית ספר צוות', 'e0000000-0000-4000-8000-000000000001');
insert into public.school_members (school_id, instructor_id, role) values
  ('e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'owner'),
  ('e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'employee'),
  ('e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'instructor');
insert into public.students (id, instructor_id, profile_id, full_name) values
  ('e2000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000004', 'שלומי לוי'),
  ('e2000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003', null, 'תלמיד של שותף'),
  ('e2000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000005', 'סמיר חלבי');

-- Without acting, the owner sees only their own -----------------------------------------
select pg_temp.login('e0000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.students where id = 'e2000000-0000-4000-8000-000000000001'), 0, 'the owner does not see an employee''s student by default');
select is((select count(*)::int from public.my_team()), 2, 'my_team lists the owner and the one employee, not the partner');

-- Acting for the employee ---------------------------------------------------------------
select pg_temp.login('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.students), 2, 'acting for the employee, the owner sees exactly the employee''s students');
select is((select locale from public.profiles where id = 'e0000000-0000-4000-8000-000000000005'), 'ar', 'and the profiles of the employee''s students (joined, language)');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(1, '10:00'), 'e2000000-0000-4000-8000-000000000001') $$, 'the owner books in the employee''s diary');
select is((select instructor_id from public.lessons where student_id = 'e2000000-0000-4000-8000-000000000001'), 'e0000000-0000-4000-8000-000000000002'::uuid, 'the lesson belongs to the employee');
select is((select price from public.lessons where student_id = 'e2000000-0000-4000-8000-000000000001'), 180.00, 'at the employee''s price');
select lives_ok($$ update public.instructors set lesson_price = 185 where id = 'e0000000-0000-4000-8000-000000000002' $$, 'the owner sets the employee''s price');
select is((select count(*)::int from public.readiness_report()), 2, 'the readiness report is the employee''s');
-- The month of the lesson just booked (tomorrow), not of today: on the last day of a month they differ.
select ok((public.monthly_report(date_trunc('month', (now() at time zone 'Asia/Jerusalem')::date + 1)::date) ->> 'planned')::int >= 1, 'the monthly report is the employee''s');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where recipient_id = 'e0000000-0000-4000-8000-000000000002' and kind = 'lesson_booked'), 1,
  'the employee hears that the school booked in their diary');
select is((select count(*)::int from public.notifications where recipient_id = 'e0000000-0000-4000-8000-000000000004' and kind = 'lesson_booked'), 1,
  'and so does the student');
select is((select created_by from public.lessons where student_id = 'e2000000-0000-4000-8000-000000000001'), 'e0000000-0000-4000-8000-000000000001'::uuid,
  'the lesson records who really booked it');

-- Acting is refused where it is not the owner's to take ----------------------------------
select pg_temp.login('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.students where id = 'e2000000-0000-4000-8000-000000000002'), 0, 'a partner''s data stays private: acting for a partner falls back to the owner');
select pg_temp.login('e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.students where instructor_id = 'e0000000-0000-4000-8000-000000000001'), 0, 'an employee cannot act for the owner');
select is((select count(*)::int from public.students), 2, 'the employee sees their own students');
select throws_like($$ update public.instructors set lesson_price = 250 where id = 'e0000000-0000-4000-8000-000000000002' $$, '%managed_by_school%',
  'an employee cannot change the price the school set');
select lives_ok($$ update public.instructors set lesson_minutes = 45 where id = 'e0000000-0000-4000-8000-000000000002' $$, 'but can change other rules');
select pg_temp.login('e0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.students where instructor_id = 'e0000000-0000-4000-8000-000000000002'), 0, 'a partner cannot act for the employee');
select is((select count(*)::int from public.team_day(((now() at time zone 'Asia/Jerusalem')::date + 1))), 0, 'and sees nothing of the team day');

-- The owner's team view and assigning students -------------------------------------------
select pg_temp.login('e0000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.team_day(((now() at time zone 'Asia/Jerusalem')::date + 1))), 1, 'the owner''s team day shows the employee''s lesson');
select lives_ok($$ select public.assign_student('e2000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001') $$, 'the owner moves the student to themselves');
select is((select instructor_id from public.lessons where student_id = 'e2000000-0000-4000-8000-000000000001'), 'e0000000-0000-4000-8000-000000000001'::uuid, 'future lessons move with the student');
select throws_like($$ select public.assign_student('e2000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001') $$, '%forbidden%', 'a partner''s student cannot be taken');
select pg_temp.logout();

-- Automatic reminders ----------------------------------------------------------------------
update public.instructors set auto_reminder_hours = 48 where id = 'e0000000-0000-4000-8000-000000000002';
insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, created_by, pickup_location)
values ('e0000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000003', pg_temp.at_local(1, '11:40'), pg_temp.at_local(1, '12:20'), 1, 180,
        'e0000000-0000-4000-8000-000000000002', 'תחנת הרכבת');
-- Seed lessons of other instructors may also fall inside their own reminder window (it depends on
-- the hour the tests run), so count this student's lesson, not the function's total.
select ok(private.send_due_reminders() >= 1, 'the run sends reminders');
select is((select count(*)::int from public.lessons where student_id = 'e2000000-0000-4000-8000-000000000003' and reminder_sent_at is not null), 1, 'one lesson is due for a reminder');
select ok((select body from public.messages where student_id = 'e2000000-0000-4000-8000-000000000003') ~ '^مرحبًا سمير|^مرحبًا', 'the reminder is in the student''s app language (Arabic)');
select ok(private.send_due_reminders() = 0 and (select count(*) from public.messages where student_id = 'e2000000-0000-4000-8000-000000000003') = 1, 'a lesson is reminded once');

select * from finish();
rollback;
