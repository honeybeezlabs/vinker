-- pgTAP coverage for import_students(jsonb): the student import from Excel / CSV.
-- Run with `supabase test db`.
begin;
select plan(16);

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

-- I = instructor, J = another instructor, S = a student (not an instructor).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('70000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'i7@t.test', '{"full_name":"מורה"}', now(), now()),
  ('70000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'j7@t.test', '{"full_name":"מורה אחר"}', now(), now()),
  ('70000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's7@t.test', '{"full_name":"תלמיד"}', now(), now());
insert into public.instructors (id) values ('70000000-0000-4000-8000-000000000001'), ('70000000-0000-4000-8000-000000000002');
update public.profiles set role = 'instructor' where id in ('70000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002');
update public.profiles set role = 'student' where id = '70000000-0000-4000-8000-000000000003';

-- One student already on I's roster: the import must not duplicate her.
insert into public.students (instructor_id, full_name, phone, id_number) values
  ('70000000-0000-4000-8000-000000000001', 'קיימת', '+972541111111', '000000018');

select pg_temp.login('70000000-0000-4000-8000-000000000001');
create temp table res on commit drop as
select * from public.import_students($$[
  {"full_name": "נועה כהן", "phone": "+972541234567", "id_number": "123456782", "birth_date": "2008-04-03", "licence_category": "B", "notes": "מעדיפה בוקר"},
  {"full_name": "רוכב", "phone": "+972527654321", "licence_category": "A2", "transmission": "manual", "address": "הרצל 5, חיפה"},
  {"full_name": "אותו טלפון", "phone": "+972541111111"},
  {"full_name": "אותה ת״ז", "id_number": "000000018"},
  {"full_name": "  ", "phone": "+972529999999"},
  {"full_name": "כפול בתוך הקובץ", "phone": "+972541234567"},
  {"full_name": "טלפון שבור", "phone": "054"}
]$$::jsonb);

select results_eq($$ select row_index, status from res order by row_index $$,
  $$ values (0, 'created'), (1, 'created'), (2, 'duplicate'), (3, 'duplicate'), (4, 'invalid'), (5, 'duplicate'), (6, 'invalid') $$,
  'one result line per row, in order');
select is((select count(*)::int from public.students where instructor_id = '70000000-0000-4000-8000-000000000001'), 3, 'two students were created next to the existing one');
select isnt((select student_id from res where row_index = 0), null, 'a created row returns the new student id');
select results_eq(
  $$ select full_name, phone, id_number, birth_date, licence_category from public.students where id = (select student_id from res where row_index = 0) $$,
  $$ values ('נועה כהן'::text, '+972541234567'::text, '123456782'::text, '2008-04-03'::date, 'B'::text) $$,
  'the row is stored as sent');
select results_eq(
  $$ select licence_category, transmission, address from public.students where id = (select student_id from res where row_index = 1) $$,
  $$ values ('A2'::text, 'manual'::text, 'הרצל 5, חיפה'::text) $$,
  'a motorcycle student keeps the grade, gearbox and address');
select is((select body from public.notes where student_id = (select student_id from res where row_index = 0)), 'מעדיפה בוקר', 'notes become a note on the student');
select is((select status from res where row_index = 2), 'duplicate', 'skips a student already on the roster by phone');
select is((select status from res where row_index = 3), 'duplicate', 'skips a student already on the roster by ID number');
select is((select status from res where row_index = 5), 'duplicate', 'skips a repeat inside the same import');
select results_eq($$ select status, reason from res where row_index = 4 $$, $$ values ('invalid'::text, 'name'::text) $$, 'a missing name is invalid');
select is((select status from res where row_index = 6), 'invalid', 'a phone the table refuses is invalid, not an error');
select is((select student_id from res where row_index = 6), null, 'an invalid row creates nothing');

select throws_like(
  $$ select * from public.import_students((select jsonb_agg(jsonb_build_object('full_name', 'ת ' || g)) from generate_series(1, 501) g)) $$,
  '%import_too_large%', 'refuses more than 500 rows');
select lives_ok(
  $$ select * from public.import_students((select jsonb_agg(jsonb_build_object('full_name', 'ת ' || g)) from generate_series(1, 500) g)) $$,
  'accepts exactly 500 rows');
select pg_temp.logout();

-- Another instructor may import the same phone: duplicates are per roster.
select pg_temp.login('70000000-0000-4000-8000-000000000002');
select is((select status from public.import_students('[{"full_name": "נועה כהן", "phone": "+972541234567"}]'::jsonb)), 'created', 'the same phone on another roster is not a duplicate');
select pg_temp.logout();

select pg_temp.login('70000000-0000-4000-8000-000000000003');
select throws_like($$ select * from public.import_students('[{"full_name": "x"}]'::jsonb) $$, '%forbidden%', 'a non-instructor cannot import');
select pg_temp.logout();

select * from finish();
rollback;
