-- 2026-12-01 security pass: no self-promotion through the profile row, write throttles, and the
-- documents upload caps.
begin;
select plan(10);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(uuid) to authenticated;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on function pg_temp.logout() to authenticated;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('a1000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai@t.test', '{"full_name":"מורה"}', now(), now()),
  ('a1000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'as@t.test', '{"full_name":"תלמיד"}', now(), now());
insert into public.instructors (id) values ('a1000000-0000-4000-8000-000000000001');
update public.profiles set role = 'instructor' where id = 'a1000000-0000-4000-8000-000000000001';
update public.profiles set role = 'student' where id = 'a1000000-0000-4000-8000-000000000002';
insert into public.students (id, instructor_id, profile_id, full_name) values
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'תלמיד');

-- The profile row: harmless fields yes, role no ------------------------------------------------
select pg_temp.login('a1000000-0000-4000-8000-000000000002');
select lives_ok($$ update public.profiles set full_name = 'תלמיד חדש', locale = 'ru', tour_seen_at = now() where id = auth.uid() $$,
  'a person edits their own name, language and tour flag');
select throws_ok($$ update public.profiles set role = 'instructor' where id = auth.uid() $$, '42501', null,
  'but cannot promote themselves to instructor');
select throws_ok($$ update public.profiles set terms_accepted_at = now() where id = auth.uid() $$, '42501', null,
  'nor fake their terms consent (that goes through accept_terms)');

-- Messages: 20 a minute ---------------------------------------------------------------------------
select lives_ok($$
  insert into public.messages (instructor_id, student_id, sender_id, body)
  select 'a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', auth.uid(), 'הודעה ' || g from generate_series(1, 20) g
$$, 'twenty messages in a minute are fine');
select throws_like($$
  insert into public.messages (instructor_id, student_id, sender_id, body)
  values ('a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', auth.uid(), 'עוד אחת')
$$, '%too_fast%', 'the twenty-first is refused');

-- Feedback: 5 a minute ---------------------------------------------------------------------------
select lives_ok($$ insert into public.feedback (profile_id, mood, message) select auth.uid(), 4, 'משוב ' || g from generate_series(1, 5) g $$, 'five feedback notes are fine');
select throws_like($$ insert into public.feedback (profile_id, mood, message) values (auth.uid(), 4, 'שישי') $$, '%too_fast%', 'the sixth is refused');

-- Server work is never throttled ------------------------------------------------------------------
select pg_temp.logout();
select lives_ok($$
  insert into public.messages (instructor_id, student_id, sender_id, body)
  select 'a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'תזכורת ' || g from generate_series(1, 30) g
$$, 'reminders sent by the server are not throttled');

-- Documents storage caps ----------------------------------------------------------------------------
insert into storage.objects (bucket_id, name, owner_id, created_at)
select 'documents', 'a1000000-0000-4000-8000-000000000001/a2000000-0000-4000-8000-000000000001/f' || g || '.bin', 'a1000000-0000-4000-8000-000000000001', now()
from generate_series(1, 60) g;
select is(private.document_upload_room('a1000000-0000-4000-8000-000000000001'), false, 'after 60 uploads in an hour the account has no room');
select is(private.document_upload_room('a1000000-0000-4000-8000-000000000002'), true, 'another account still has room');

select * from finish();
rollback;
