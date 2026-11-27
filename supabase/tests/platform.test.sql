-- pgTAP coverage for licence grades, multi-instructor schools, documents and signatures,
-- the notification outbox and theory practice. Run with `supabase test db`.
begin;
select plan(45);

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

-- I and J = instructors, M = motorcycle student of I, T = truck student of J, Z = an outsider instructor.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('50000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'i5@t.test', '{"full_name":"מורה א"}', now(), now()),
  ('50000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'j5@t.test', '{"full_name":"מורה ב"}', now(), now()),
  ('50000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm5@t.test', '{"full_name":"רוכב"}', now(), now()),
  ('50000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't5@t.test', '{"full_name":"נהג משאית"}', now(), now()),
  ('50000000-0000-4000-8000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'z5@t.test', '{"full_name":"זר"}', now(), now());

insert into public.instructors (id, target_lessons, min_notice_hours, cancel_notice_hours, max_days_ahead) values
  ('50000000-0000-4000-8000-000000000001', 28, 0, 0, 30),
  ('50000000-0000-4000-8000-000000000002', 28, 0, 0, 30),
  ('50000000-0000-4000-8000-000000000009', 28, 0, 0, 30);
update public.profiles set role = 'instructor' where id in ('50000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000009');
update public.profiles set role = 'student' where id in ('50000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000004');
insert into public.instructor_availability (instructor_id, weekday, start_time, end_time)
select i, d, '07:00', '20:00' from unnest(array['50000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002']::uuid[]) i, generate_series(0, 6) d;

insert into public.vehicles (id, instructor_id, name, kind, licence_category) values
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'אופנוע A2', 'motorcycle', 'A2'),
  ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'אופנוע A1', 'motorcycle', 'A1'),
  ('60000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000001', 'משאית C1', 'truck', 'C1');
insert into public.students (id, instructor_id, profile_id, full_name, licence_category) values
  ('70000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', 'רוכב', 'A2'),
  ('70000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000004', 'נהג משאית', 'C1');

-- Grades ---------------------------------------------------------------------------
select is((select target from private.readiness('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')), 15,
  'an A2 rider gets the official 15-lesson minimum, not the car target');
select is((select vehicle_id from private.place_lesson('50000000-0000-4000-8000-000000000001',
  (select s from public.students s where id = '70000000-0000-4000-8000-000000000001'), pg_temp.at_local(-3, '08:00'), 'lesson', null, null, null, null, false)),
  '60000000-0000-4000-8000-000000000001'::uuid, 'the one vehicle of the student''s class is picked');
select pg_temp.login('50000000-0000-4000-8000-000000000001');
select throws_like($$ select public.book_lesson(pg_temp.at_local(2, '08:00'), '70000000-0000-4000-8000-000000000001', p_vehicle_id => '60000000-0000-4000-8000-000000000003') $$,
  '%vehicle_category%', 'a truck cannot be booked for a motorcycle lesson');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(-2, '08:00'), '70000000-0000-4000-8000-000000000001', p_kind => 'test') $$, 'the instructor books the A2 test');
select lives_ok($$ select public.edit_lesson((select id from public.lessons where student_id = '70000000-0000-4000-8000-000000000001' and kind = 'test'), '{"result":"pass"}') $$,
  'the A2 test is passed');
select is((select category from public.student_licences where student_id = '70000000-0000-4000-8000-000000000001'), 'A2', 'passing records the A2 licence');
select is((select status from public.students where id = '70000000-0000-4000-8000-000000000001'), 'passed', 'the student is marked passed');
select lives_ok($$ select public.upgrade_licence('70000000-0000-4000-8000-000000000001', 'A1') $$, 'the instructor moves the rider on to A1');
select results_eq($$ select licence_category, status from public.students where id = '70000000-0000-4000-8000-000000000001' $$,
  $$ values ('A1'::text, 'active'::text) $$, 'the rider is now an active A1 student');
select is((select lessons_done from private.readiness('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')), 0,
  'A2 lessons do not count toward A1');
select is((select target from private.readiness('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')), 8,
  'holding A2 lowers the A1 minimum to 8 lessons');
select is((select grade_ok from private.readiness('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')), null::boolean,
  'A1 has no prior-licence precondition');
select lives_ok($$ select public.upgrade_licence('70000000-0000-4000-8000-000000000001', 'A') $$, 'jumping straight to A is recorded');
select is((select grade_ok from private.readiness('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')), false,
  'A needs 12 months on A1, which the rider does not have');
select is((select ready from private.readiness('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')), false,
  'a missing grade blocks readiness');
select ok(public.student_overview('70000000-0000-4000-8000-000000000001') -> 'requirements' @> '[{"key":"grade","done":false}]', 'the overview lists the grade requirement');
select pg_temp.logout();

-- Schools and shared vehicles -----------------------------------------------------
select pg_temp.login('50000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.create_school('בית ספר בדיקה') $$, 'an instructor opens a school');
select lives_ok($$ select public.share_vehicle('60000000-0000-4000-8000-000000000003', true) $$, 'and shares the C1 truck');
create temp table t_invite as select public.school_invite() as token;
grant select on t_invite to authenticated;
select pg_temp.login('50000000-0000-4000-8000-000000000009');
select is((select count(*) from public.vehicles where id = '60000000-0000-4000-8000-000000000003')::int, 0, 'an outsider cannot see the shared truck');
select pg_temp.login('50000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.join_school((select token from t_invite)) $$, 'a second instructor joins with the link');
select is((select count(*) from public.vehicles where id = '60000000-0000-4000-8000-000000000003')::int, 1, 'the member sees the shared truck');
select lives_ok($$ select public.book_lesson(pg_temp.at_local(3, '10:00'), '70000000-0000-4000-8000-000000000002', p_vehicle_id => '60000000-0000-4000-8000-000000000003') $$,
  'the member books the shared truck');
select pg_temp.login('50000000-0000-4000-8000-000000000001');
update public.students set licence_category = 'C1', status = 'active' where id = '70000000-0000-4000-8000-000000000001';
select throws_like($$ select public.book_lesson(pg_temp.at_local(3, '10:20'), '70000000-0000-4000-8000-000000000001', p_vehicle_id => '60000000-0000-4000-8000-000000000003') $$,
  '%vehicle_busy%', 'the owner cannot double-book the truck the member already has');
select is((select count(*) from public.vehicle_board((now() at time zone 'Asia/Jerusalem')::date, (now() at time zone 'Asia/Jerusalem')::date + 7))::int, 1,
  'the vehicle board shows the member''s booking');
select is((select count(*) from public.lessons where student_id = '70000000-0000-4000-8000-000000000002')::int, 0, 'but not the member''s student');
select is(jsonb_array_length(public.school_overview() -> 'members'), 2, 'the owner sees both members');
select pg_temp.logout();

-- Documents and signatures --------------------------------------------------------
select pg_temp.login('50000000-0000-4000-8000-000000000001');
select throws_like($$ insert into public.sign_requests (instructor_id, student_id, template, title, body, body_sha256)
  values ('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'health', 'הצהרת בריאות', 'טקסט', repeat('0', 64)) $$,
  '%hash_mismatch%', 'a request whose hash does not match its text is refused');
select lives_ok($$ insert into public.sign_requests (id, instructor_id, student_id, template, title, body, body_sha256)
  values ('80000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'health', 'הצהרת בריאות', 'טקסט',
          encode(extensions.digest(convert_to('טקסט', 'UTF8'), 'sha256'), 'hex')) $$, 'the instructor sends a document to sign');
select pg_temp.login('50000000-0000-4000-8000-000000000003');
select throws_like($$ select public.sign_document('80000000-0000-4000-8000-000000000001', repeat('1', 64), 'רוכב', 'data:image/png;base64,AAAA') $$,
  '%hash_mismatch%', 'signing a different text than the one sent is refused');
select lives_ok($$ select public.sign_document('80000000-0000-4000-8000-000000000001', encode(extensions.digest(convert_to('טקסט', 'UTF8'), 'sha256'), 'hex'), 'רוכב', 'data:image/png;base64,AAAA') $$,
  'the student signs');
select throws_like($$ select public.sign_document('80000000-0000-4000-8000-000000000001', encode(extensions.digest(convert_to('טקסט', 'UTF8'), 'sha256'), 'hex'), 'רוכב', 'data:image/png;base64,AAAA') $$,
  '%already_signed%', 'a signed document cannot be signed again');
select pg_temp.login('50000000-0000-4000-8000-000000000002');
select is((select count(*) from public.sign_requests)::int, 0, 'another instructor cannot read it');
select pg_temp.logout();

-- Outbox and theory --------------------------------------------------------------
update public.profiles set notify_sms = true, phone = '+972501234567' where id = '50000000-0000-4000-8000-000000000001';
select ok(exists (select 1 from public.outbox o join public.notifications n on n.id = o.notification_id
                  where o.channel = 'sms' and n.kind = 'document_signed') is false,
  'nothing was queued for SMS before the instructor turned it on');
insert into public.notifications (recipient_id, kind, title) values ('50000000-0000-4000-8000-000000000001', 'test', 'בדיקה');
select is((select count(*) from public.outbox where profile_id = '50000000-0000-4000-8000-000000000001' and channel = 'sms')::int, 1,
  'a new notification is queued for SMS once enabled');
select pg_temp.login('50000000-0000-4000-8000-000000000003');
select lives_ok($$ insert into public.theory_attempts (student_id, category, total, correct) values ('70000000-0000-4000-8000-000000000001', 'A', 30, 27) $$,
  'the student saves a theory round');


-- Document keys: the server never holds a readable file key -------------------------
select pg_temp.login('50000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.publish_document_keys('{"kty":"RSA","n":"x","e":"AQAB"}'::jsonb, repeat('b', 120)) $$, 'the instructor publishes a key and a backup');
select throws_like($$ select public.publish_document_keys('{"kty":"RSA","n":"y","e":"AQAB"}'::jsonb, repeat('c', 120)) $$, '%keys_exist%', 'a published key is never replaced');
select throws_like($$ insert into public.doc_public_keys (profile_id, public_key) values ('50000000-0000-4000-8000-000000000001', '{"kty":"RSA"}') $$, '%row-level security%', 'keys cannot be written around the function');
select pg_temp.login('50000000-0000-4000-8000-000000000003');
select is((select instructor_key ->> 'n' from public.document_recipients('70000000-0000-4000-8000-000000000001')), 'x', 'the student sees their instructor''s public key');
select is((select count(*) from public.doc_key_backups)::int, 0, 'but not the instructor''s backup');
select pg_temp.login('50000000-0000-4000-8000-000000000009');
select is((select count(*) from public.document_recipients('70000000-0000-4000-8000-000000000001'))::int, 0, 'a stranger gets no recipients');
select is((select count(*) from public.doc_public_keys)::int, 0, 'and sees no public keys');
select pg_temp.login('50000000-0000-4000-8000-000000000001');
select throws_like($$ insert into public.documents (instructor_id, student_id, kind, title, path, mime, size, key, wrapped_keys, iv)
  values ('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'other', 'x', 'p/1', 'image/png', 10, null, '{}'::jsonb, 'aa') $$,
  '%documents_has_a_key%', 'a file with no key at all is refused');
select throws_like($$ insert into public.documents (instructor_id, student_id, kind, title, path, mime, size, key, wrapped_keys, iv)
  values ('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'other', 'x', 'p/2', 'image/png', 10, null,
          jsonb_build_object('50000000-0000-4000-8000-000000000009', 'zz'), 'aa') $$,
  '%forbidden%', 'a file cannot be wrapped for someone outside its two parties');
select lives_ok($$ insert into public.documents (instructor_id, student_id, kind, title, path, mime, size, key, wrapped_keys, iv)
  values ('50000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'other', 'x', 'p/3', 'image/png', 10, null,
          jsonb_build_object('50000000-0000-4000-8000-000000000001', 'zz', '50000000-0000-4000-8000-000000000003', 'yy'), 'aa') $$,
  'a file wrapped for the instructor and the student is accepted');
select pg_temp.logout();

select * from finish();
rollback;
