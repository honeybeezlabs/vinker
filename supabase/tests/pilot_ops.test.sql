-- pgTAP coverage for pilot operations: feedback, client errors (and their rate limit), terms
-- consent and deletion requests. Run with `supabase test db`.
begin;
select plan(25);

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

-- A = an instructor, B = someone else, C and D = users for the rate limit.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('a7000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a7@t.test', '{"full_name":"אלף"}', now(), now()),
  ('a7000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b7@t.test', '{"full_name":"בית"}', now(), now()),
  ('a7000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'c7@t.test', '{"full_name":"גימל"}', now(), now()),
  ('a7000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'd7@t.test', '{"full_name":"דלת"}', now(), now());
insert into public.instructors (id) values ('a7000000-0000-4000-8000-000000000001');

-- Feedback ------------------------------------------------------------------------------
select pg_temp.login('a7000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.feedback (profile_id, role, screen, mood, message, locale, app_version)
                   values ('a7000000-0000-4000-8000-000000000001', 'instructor', 'i-more < i-calendar', 4, 'חסר דוח לפי כלי', 'he', '0.1.0') $$,
  'a user sends their own feedback');
select throws_ok($$ insert into public.feedback (profile_id, message) values ('a7000000-0000-4000-8000-000000000002', 'מתחזה') $$,
  '42501', null, 'nobody sends feedback in someone else''s name');
select throws_ok($$ insert into public.feedback (profile_id, message, mood) values ('a7000000-0000-4000-8000-000000000001', 'x', 6) $$,
  '23514', null, 'the mood is 1 to 5');
select is((select count(*)::int from public.feedback), 1, 'a user reads their own feedback');

select pg_temp.login('a7000000-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.feedback where profile_id = 'a7000000-0000-4000-8000-000000000001' $$, 'nobody reads another user''s feedback');
select is((select count(*)::int from public.feedback), 0, 'and an unfiltered read shows none of it');

select pg_temp.logout();
set local role anon;
select throws_ok($$ insert into public.feedback (profile_id, message) values ('a7000000-0000-4000-8000-000000000001', 'x') $$,
  '42501', null, 'a visitor cannot send feedback');
select pg_temp.logout();

-- Client errors -------------------------------------------------------------------------
select pg_temp.login('a7000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.client_errors (profile_id, message, stack, url, app_version)
                   values ('a7000000-0000-4000-8000-000000000001', 'TypeError: x', 'at f (a.js:1:2)', '/i/more', '0.1.0') $$,
  'a user reports their own client error');
select throws_ok($$ insert into public.client_errors (profile_id, message) values ('a7000000-0000-4000-8000-000000000002', 'x') $$,
  '42501', null, 'nobody reports errors in someone else''s name');
select throws_ok($$ insert into public.client_errors (profile_id, message) values (null, 'x') $$,
  '42501', null, 'an error report always names its sender');
select is_empty($$ select 1 from public.client_errors $$, 'client errors are write-only for the app: not even one''s own come back');

-- The rate limit: 30 per user per hour; the 31st is dropped silently.
select pg_temp.login('a7000000-0000-4000-8000-000000000003');
select lives_ok($$ do $do$ begin
  for i in 1 .. 31 loop
    insert into public.client_errors (profile_id, message) values ('a7000000-0000-4000-8000-000000000003', 'loop ' || i);
  end loop;
end $do$ $$, 'a runaway loop of 31 reports does not fail the app');
select pg_temp.logout();
select is((select count(*)::int from public.client_errors where profile_id = 'a7000000-0000-4000-8000-000000000003'), 30,
  'the 31st report within an hour is dropped');
select is((select count(*)::int from public.client_errors where profile_id = 'a7000000-0000-4000-8000-000000000003' and message = 'loop 31'), 0,
  'and it is the last one that is dropped');

select pg_temp.login('a7000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.client_errors (profile_id, message) values ('a7000000-0000-4000-8000-000000000001', 'still me') $$,
  'one user hitting the limit does not block another');
select pg_temp.logout();
select is((select count(*)::int from public.client_errors where profile_id = 'a7000000-0000-4000-8000-000000000001'), 2,
  'the other user''s report is stored');

-- Reports older than an hour do not count toward the limit.
insert into public.client_errors (profile_id, message, created_at)
  select 'a7000000-0000-4000-8000-000000000004', 'old ' || g, now() - interval '2 hours' from generate_series(1, 30) g;
select pg_temp.login('a7000000-0000-4000-8000-000000000004');
insert into public.client_errors (profile_id, message) values ('a7000000-0000-4000-8000-000000000004', 'fresh');
select pg_temp.logout();
select is((select count(*)::int from public.client_errors where profile_id = 'a7000000-0000-4000-8000-000000000004' and message = 'fresh'), 1,
  'the window is the last hour');

-- Terms ---------------------------------------------------------------------------------
select pg_temp.login('a7000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.accept_terms('2026-11-27') $$, 'a user accepts the terms');
select is((select terms_version from public.profiles where id = 'a7000000-0000-4000-8000-000000000001'), '2026-11-27', 'accept_terms sets the version');
select isnt((select terms_accepted_at from public.profiles where id = 'a7000000-0000-4000-8000-000000000001'), null, 'and the time of acceptance');
select pg_temp.logout();
select is((select terms_version from public.profiles where id = 'a7000000-0000-4000-8000-000000000002'), null, 'nobody else''s consent changes');

-- Deletion requests ---------------------------------------------------------------------
select pg_temp.login('a7000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.deletion_requests (profile_id, reason) values ('a7000000-0000-4000-8000-000000000001', 'סיימתי') $$,
  'a user asks to delete their own account');
select throws_ok($$ insert into public.deletion_requests (profile_id) values ('a7000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'nobody asks to delete someone else''s account');
select pg_temp.login('a7000000-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.deletion_requests $$, 'nobody sees another user''s deletion request');
select pg_temp.login('a7000000-0000-4000-8000-000000000001');
delete from public.deletion_requests where profile_id = 'a7000000-0000-4000-8000-000000000001';
select pg_temp.logout();
select is((select count(*)::int from public.deletion_requests where profile_id = 'a7000000-0000-4000-8000-000000000001'), 0,
  'a user cancels their own request');

select * from finish();
rollback;
