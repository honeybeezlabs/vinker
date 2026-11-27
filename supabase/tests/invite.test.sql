-- A general invite link is shared with many students: it must not be used up, and it attaches to a
-- student the instructor already added (e.g. imported) by phone instead of creating a duplicate.
begin;
select plan(7);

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
  ('a1000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inv-i@t.test', '{"full_name":"מורה"}', now(), now()),
  ('a1000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inv-a@t.test', '{"full_name":"רוני מיובא","phone":"+972501112222"}', now(), now()),
  ('a1000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inv-b@t.test', '{"full_name":"חדשה"}', now(), now());
insert into public.instructors (id) values ('a1000000-0000-4000-8000-000000000001');
update public.profiles set role = 'instructor' where id = 'a1000000-0000-4000-8000-000000000001';
insert into public.students (id, instructor_id, full_name, phone)
values ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'רוני (מיובא)', '+972501112222');
insert into public.invitations (instructor_id, student_id, token) values ('a1000000-0000-4000-8000-000000000001', null, 'general-test-token');

select pg_temp.login('a1000000-0000-4000-8000-000000000002');
select is((select id from public.accept_invitation('general-test-token')), 'a2000000-0000-4000-8000-000000000001'::uuid,
  'a student whose phone matches an imported row is attached to it');
select pg_temp.logout();
select is((select count(*)::int from public.students where instructor_id = 'a1000000-0000-4000-8000-000000000001'), 1, 'no duplicate student was created');
select is((select accepted_at from public.invitations where token = 'general-test-token'), null::timestamptz, 'the general link is not used up');

select pg_temp.login('a1000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.accept_invitation('general-test-token') $$, 'a second student joins through the same general link');
select pg_temp.logout();
select is((select count(*)::int from public.students where instructor_id = 'a1000000-0000-4000-8000-000000000001'), 2, 'with no matching phone, a new student row is made');

-- A personal invite is still single-use.
insert into public.invitations (instructor_id, student_id, token, accepted_at) values
  ('a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'personal-used-token', now());
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at) values
  ('a1000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inv-c@t.test', now(), now());
select pg_temp.login('a1000000-0000-4000-8000-000000000004');
select throws_like($$ select public.accept_invitation('personal-used-token') $$, '%invalid_invitation%', 'a used personal invite is refused');
select pg_temp.logout();
select is(has_function_privilege('anon', 'public.accept_invitation(text)', 'EXECUTE'), false, 'anon cannot accept invitations');

select * from finish();
rollback;
