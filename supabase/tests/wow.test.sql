-- Lesson wrap-up, the freed-slot announcement, and the student's "on my way".
begin;
select plan(18);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{}', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(uuid) to authenticated;
create function pg_temp.logout() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
grant execute on function pg_temp.logout() to authenticated;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('c0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wi@t.test', '{"full_name":"מורה"}', now(), now()),
  ('c0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wa@t.test', '{"full_name":"תלמידה א"}', now(), now()),
  ('c0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wb@t.test', '{"full_name":"תלמיד ב"}', now(), now()),
  ('c0000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wc@t.test', '{"full_name":"תלמיד ג"}', now(), now());
insert into public.instructors (id, lesson_price, min_notice_hours) values ('c0000000-0000-4000-8000-000000000001', 200, 2);
update public.profiles set role = 'instructor' where id = 'c0000000-0000-4000-8000-000000000001';
update public.profiles set role = 'student' where id in ('c0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000004');
insert into public.students (id, instructor_id, profile_id, full_name) values
  ('c2000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'תלמידה א'),
  ('c2000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'תלמיד ב'),
  ('c2000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000004', 'תלמיד ג');
insert into public.lessons (id, instructor_id, student_id, starts_at, ends_at, units, price, created_by) values
  ('c3000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', now() - interval '50 minutes', now() - interval '10 minutes', 1, 200, 'c0000000-0000-4000-8000-000000000001'),
  ('c3000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', now() + interval '2 days', now() + interval '2 days 40 minutes', 1, 200, 'c0000000-0000-4000-8000-000000000001'),
  ('c3000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002', now() + interval '1 hour', now() + interval '100 minutes', 1, 200, 'c0000000-0000-4000-8000-000000000001');

-- 1. Wrap-up ---------------------------------------------------------------------------------------
select pg_temp.login('c0000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.wrap_up_lesson('c3000000-0000-4000-8000-000000000001', true, 'פניות שמאלה טובות, לעבוד על כיכרות',
  (select jsonb_agg(jsonb_build_object('skill_id', id, 'level', 2)) from (select id from public.skills where instructor_id = auth.uid() order by sort limit 2) x), 200, 'bit') $$,
  'the instructor wraps up a finished lesson in one call');
select isnt((select wrapped_at from public.lessons where id = 'c3000000-0000-4000-8000-000000000001'), null, 'it is marked wrapped');
select is((select summary from public.lessons where id = 'c3000000-0000-4000-8000-000000000001'), 'פניות שמאלה טובות, לעבוד על כיכרות', 'with the summary');
select is((select count(*)::int from public.student_skills where student_id = 'c2000000-0000-4000-8000-000000000001' and level = 2), 2, 'two skills moved to good');
select is((select amount from public.transactions where student_id = 'c2000000-0000-4000-8000-000000000001' and method = 'bit'), 200.00, 'the payment is recorded');
select throws_like($$ select public.wrap_up_lesson('c3000000-0000-4000-8000-000000000002', true) $$, '%not_yet%', 'a future lesson cannot be wrapped');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where recipient_id = 'c0000000-0000-4000-8000-000000000002' and kind = 'lesson_summary'), 1, 'the student hears about the summary');

-- 2. A slot opens ------------------------------------------------------------------------------------
select pg_temp.login('c0000000-0000-4000-8000-000000000004');
select is(public.set_wants_earlier(true), true, 'student C asks for an earlier lesson');
select pg_temp.login('c0000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.set_wants_earlier(true) $$, 'student B too');
select pg_temp.login('c0000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.cancel_lesson('c3000000-0000-4000-8000-000000000002') $$, 'student A cancels a lesson in two days');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'slot_opened'), 2, 'both waiting students hear about the freed slot');
select is((select count(*)::int from public.notifications where kind = 'slot_opened' and recipient_id = 'c0000000-0000-4000-8000-000000000002'), 0, 'not the one who freed it');
update public.lessons set status = 'scheduled' where id = 'c3000000-0000-4000-8000-000000000002';
update public.lessons set status = 'cancelled' where id = 'c3000000-0000-4000-8000-000000000002';
select is((select count(*)::int from public.notifications where kind = 'slot_opened'), 2, 'the same slot is announced once');
update public.lessons set status = 'cancelled' where id = 'c3000000-0000-4000-8000-000000000003';
select is((select count(*)::int from public.notifications where kind = 'slot_opened'), 2, 'a slot inside the notice period is not announced');
update public.lessons set status = 'scheduled' where id = 'c3000000-0000-4000-8000-000000000003';

-- 3. On my way -------------------------------------------------------------------------------------
select pg_temp.login('c0000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.lesson_eta('c3000000-0000-4000-8000-000000000003', 'late5') $$, 'student B says they are 5 minutes late');
select is((select body from public.messages where student_id = 'c2000000-0000-4000-8000-000000000002' order by created_at desc limit 1), 'אני מאחר/ת ב־5 דקות', 'the instructor gets it as a message');
select pg_temp.login('c0000000-0000-4000-8000-000000000002');
select throws_like($$ select public.lesson_eta('c3000000-0000-4000-8000-000000000003', 'arrived') $$, '%forbidden%', 'nobody else can report on that lesson');
select pg_temp.login('c0000000-0000-4000-8000-000000000003');
select throws_like($$ select public.lesson_eta('c3000000-0000-4000-8000-000000000003', 'teleported') $$, '%invalid_status%', 'only known statuses');

select * from finish();
rollback;
