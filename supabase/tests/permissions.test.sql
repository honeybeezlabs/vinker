-- Employee permissions: the owner turns money / students / settings off for an employee; the
-- database refuses those actions to the employee, and never limits the owner acting for them.
begin;
select plan(16);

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

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('b0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'po@t.test', '{"full_name":"בעלים"}', now(), now()),
  ('b0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pe@t.test', '{"full_name":"שכיר"}', now(), now()),
  ('b0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pp@t.test', '{"full_name":"שותף"}', now(), now());
insert into public.instructors (id, lesson_price) values
  ('b0000000-0000-4000-8000-000000000001', 200), ('b0000000-0000-4000-8000-000000000002', 180), ('b0000000-0000-4000-8000-000000000003', 190);
update public.profiles set role = 'instructor' where id in ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003');
insert into public.schools (id, name, owner_id) values ('b1000000-0000-4000-8000-000000000001', 'בית ספר הרשאות', 'b0000000-0000-4000-8000-000000000001');
insert into public.school_members (school_id, instructor_id, role) values
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'owner'),
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'employee'),
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000003', 'instructor');
insert into public.students (id, instructor_id, full_name) values ('b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'תלמיד של שכיר');
insert into public.transactions (instructor_id, student_id, kind, amount, method) values
  ('b0000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000001', 'payment', 150, 'cash');

-- Everything allowed until the owner says otherwise ---------------------------------------------
select pg_temp.login('b0000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.transactions), 1, 'by default the employee sees their payments');
select is(public.my_permissions(), '{"money": true, "settings": true, "students": true}'::jsonb, 'and has every permission');

-- Only the owner sets them, only for their employee, only known keys ------------------------------
select pg_temp.login('b0000000-0000-4000-8000-000000000003');
select throws_like($$ select public.set_employee_permissions('b0000000-0000-4000-8000-000000000002', '{"money": false}') $$, '%forbidden%', 'a partner cannot set them');
select pg_temp.login('b0000000-0000-4000-8000-000000000001');
select throws_like($$ select public.set_employee_permissions('b0000000-0000-4000-8000-000000000003', '{"money": false}') $$, '%forbidden%', 'the owner cannot limit a partner');
select throws_like($$ select public.set_employee_permissions('b0000000-0000-4000-8000-000000000002', '{"admin": true}') $$, '%invalid_permissions%', 'unknown keys are refused');
select lives_ok($$ select public.set_employee_permissions('b0000000-0000-4000-8000-000000000002', '{"money": false, "students": false, "settings": false}') $$, 'the owner turns all three off');

-- The employee is now refused ---------------------------------------------------------------------
select pg_temp.login('b0000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.transactions), 0, 'no payments visible without money');
select throws_ok($$ insert into public.transactions (instructor_id, student_id, kind, amount, method) values ('b0000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000001', 'payment', 50, 'cash') $$,
  '42501', null, 'nor recordable');
select is((select count(*)::int from public.accounts()), 0, 'balances are empty');
select throws_like($$ select public.monthly_report(current_date) $$, '%forbidden%', 'the monthly report is refused');
select throws_ok($$ insert into public.students (instructor_id, full_name) values ('b0000000-0000-4000-8000-000000000002', 'חדש') $$, '42501', null, 'no new students without the students permission');
select throws_like($$ select public.import_students('[]'::jsonb) $$, '%forbidden%', 'nor an import');
update public.instructors set lesson_minutes = 45 where id = auth.uid(); -- filtered out by the restrictive policy: no error, no change
select is((select lesson_minutes from public.instructors where id = auth.uid()), 40, 'own rules cannot change without settings');
select is((select count(*)::int from public.notifications where recipient_id = auth.uid() and kind = 'permissions_changed'), 1, 'the employee was told');

-- The owner acting for the employee is never limited ----------------------------------------------
select pg_temp.login('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.transactions), 1, 'acting for the employee, the owner sees the payments');
select lives_ok($$ insert into public.students (instructor_id, full_name) values ('b0000000-0000-4000-8000-000000000002', 'מהבעלים') $$, 'and adds students for them');

select * from finish();
rollback;
