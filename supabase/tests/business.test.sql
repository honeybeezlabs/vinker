-- The instructor's business number: valid check digit only, visible to the instructor alone,
-- verification is the server's to set and is cleared when the number changes.
begin;
select plan(13);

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
  ('f0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bi@t.test', '{"full_name":"מורה"}', now(), now()),
  ('f0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bs@t.test', '{"full_name":"תלמיד"}', now(), now()),
  ('f0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bo@t.test', '{"full_name":"מורה אחר"}', now(), now());
insert into public.instructors (id) values ('f0000000-0000-4000-8000-000000000001'), ('f0000000-0000-4000-8000-000000000003');
update public.profiles set role = 'instructor' where id in ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000003');
update public.profiles set role = 'student' where id = 'f0000000-0000-4000-8000-000000000002';
insert into public.students (instructor_id, profile_id, full_name) values ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002', 'תלמיד');

-- The check digit ---------------------------------------------------------------------------
select ok(private.valid_il_id('208854331'), 'a valid nine-digit number passes');
select ok(private.valid_il_id('000000018'), 'a padded short number passes');
select ok(not private.valid_il_id('208854332'), 'a wrong check digit fails');
select ok(not private.valid_il_id('20885433'), 'eight digits fail (store nine)');
select ok(not private.valid_il_id('20885433a'), 'letters fail');

-- Writing and reading -----------------------------------------------------------------------
select pg_temp.login('f0000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.instructor_business (instructor_id, business_id) values ('f0000000-0000-4000-8000-000000000001', '208854331') $$,
  'the instructor saves their own business number');
select throws_ok($$ update public.instructor_business set business_id = '208854332' $$, '23514', null, 'an invalid number is refused by the database');
select throws_ok($$ update public.instructor_business set verified_at = now() $$, '42501', null, 'the instructor cannot mark it verified');
select throws_ok($$ insert into public.instructor_business (instructor_id, business_id) values ('f0000000-0000-4000-8000-000000000003', '208854331') $$,
  '42501', null, 'nor write one for another instructor');

select pg_temp.login('f0000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.instructor_business), 0, 'their student cannot see it');
select pg_temp.login('f0000000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.instructor_business), 0, 'another instructor cannot see it');

-- Verification is the server's, and a new number clears it ----------------------------------
select pg_temp.logout();
update public.instructor_business set verified_at = now() where instructor_id = 'f0000000-0000-4000-8000-000000000001';
select pg_temp.login('f0000000-0000-4000-8000-000000000001');
select is((select verified_at is not null from public.instructor_business), true, 'the instructor sees the server verified it');
update public.instructor_business set business_id = '000000018';
select is((select verified_at from public.instructor_business), null, 'changing the number clears the verification');

select * from finish();
rollback;
