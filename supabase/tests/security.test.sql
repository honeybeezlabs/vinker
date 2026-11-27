-- Security sweep for the pilot: real instructors put real personal data (ID numbers, phones,
-- medical restrictions, documents) in here. Checked against the live schema, not assumptions.
--   1. every public table has RLS on
--   2. the anon role reads no table and executes only the public entry points
--   3. every SECURITY DEFINER function pins search_path
--   4. the documents and avatars buckets are private
--   5. a signed-in stranger cannot read another instructor's data
--   6. a student cannot read the instructor's private notes or other students
--   7. the two holes found before the pilot, now closed and guarded
-- Run with `supabase test db supabase/tests/security.test.sql`.
begin;
select plan(72);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
-- Public tables in which the current role can see at least one row (run under the role being tested).
create function pg_temp.readable_tables() returns text[] language plpgsql as $$
declare
  t text;
  seen boolean;
  out text[] := '{}';
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') order by 1 loop
    begin
      execute format('select exists (select 1 from public.%I)', t) into seen;
      if seen then out := out || t; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
  return out;
end $$;

-- Runs q as the current role: 'denied' (no privilege), 'refused' (hege:forbidden or similar
-- guard), 'empty' (ran, no row or only a null/empty-set result) or 'returned' (ran and returned data).
create function pg_temp.refused(q text) returns text language plpgsql as $$
declare
  n int;
begin
  execute format('select count(*) from (%s) t(v) where v is not null', q) into n;
  return case when n = 0 then 'empty' else 'returned' end;
exception
  when insufficient_privilege then return 'denied';
  when raise_exception then
    if sqlerrm like 'hege:%' then return 'refused'; end if;
    raise;
end $$;

-- Fixtures. I = instructor, S1/S2 = I's linked students, X = a stranger instructor,
-- V = a signed-up user who is nobody's student yet.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('c5ec0000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-i@t.test', '{"full_name":"מורה"}', now(), now()),
  ('c5ec0000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-x@t.test', '{"full_name":"זר"}', now(), now()),
  ('c5ec0000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-s1@t.test', '{"full_name":"תלמיד א"}', now(), now()),
  ('c5ec0000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-s2@t.test', '{"full_name":"תלמידה ב","phone":"+972501112233"}', now(), now()),
  ('c5ec0000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-v@t.test', '{"full_name":"קורבן","phone":"+972509998877"}', now(), now());
insert into public.instructors (id, target_lessons, min_notice_hours, cancel_notice_hours, max_days_ahead) values
  ('c5ec0000-0000-4000-8000-000000000001', 28, 0, 0, 30),
  ('c5ec0000-0000-4000-8000-000000000002', 28, 0, 0, 30);
update public.profiles set role = 'instructor' where id in ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0000-0000-4000-8000-000000000002');
update public.profiles set role = 'student' where id in ('c5ec0000-0000-4000-8000-000000000003', 'c5ec0000-0000-4000-8000-000000000004');
insert into public.students (id, instructor_id, profile_id, full_name, phone, id_number, licence_category, restrictions_note) values
  ('c5ec0001-0000-4000-8000-000000000001', 'c5ec0000-0000-4000-8000-000000000001', 'c5ec0000-0000-4000-8000-000000000003', 'תלמיד א', '+972501110001', '000000018', 'A2', 'משקפיים'),
  ('c5ec0001-0000-4000-8000-000000000002', 'c5ec0000-0000-4000-8000-000000000001', 'c5ec0000-0000-4000-8000-000000000004', 'תלמידה ב', '+972501112233', '000000026', 'C1', 'אוטומט בלבד');
insert into public.lessons (instructor_id, student_id, starts_at, ends_at) values
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000001', now() - interval '3 days', now() - interval '3 days' + interval '40 minutes'),
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000002', now() - interval '2 days', now() - interval '2 days' + interval '40 minutes');
insert into public.transactions (instructor_id, student_id, kind, amount, method, title) values
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000001', 'payment', 400, 'bit', 'שיעורים'),
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000002', 'payment', 900, 'cash', 'שיעורים');
insert into public.notes (instructor_id, student_id, body) values
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000001', 'הערה פרטית על תלמיד א'),
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000002', 'הערה פרטית על תלמידה ב');
insert into public.documents (instructor_id, student_id, kind, title, path, mime, size, key, wrapped_keys, iv) values
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000001', 'other', 'תעודת זהות',
   'c5ec0000-0000-4000-8000-000000000001/c5ec0001-0000-4000-8000-000000000001/a.bin', 'image/png', 10, null,
   jsonb_build_object('c5ec0000-0000-4000-8000-000000000001', 'k1', 'c5ec0000-0000-4000-8000-000000000003', 'k2'), 'aa'),
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000002', 'other', 'אישור רפואי',
   'c5ec0000-0000-4000-8000-000000000001/c5ec0001-0000-4000-8000-000000000002/b.bin', 'image/png', 10, null,
   jsonb_build_object('c5ec0000-0000-4000-8000-000000000001', 'k1', 'c5ec0000-0000-4000-8000-000000000004', 'k3'), 'aa');
insert into public.sign_requests (instructor_id, student_id, template, title, body, body_sha256) values
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000001', 'health', 'הצהרת בריאות', 'גוף א',
   encode(extensions.digest(convert_to('גוף א', 'UTF8'), 'sha256'), 'hex')),
  ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000002', 'health', 'הצהרת בריאות', 'גוף ב',
   encode(extensions.digest(convert_to('גוף ב', 'UTF8'), 'sha256'), 'hex'));
insert into public.theory_attempts (student_id, category, total, correct) values
  ('c5ec0001-0000-4000-8000-000000000001', 'A2', 30, 25),
  ('c5ec0001-0000-4000-8000-000000000002', 'C1', 30, 20);
insert into public.join_requests (instructor_id, full_name, phone, licence_category) values
  ('c5ec0000-0000-4000-8000-000000000001', 'מבקש הצטרפות', '+972521234567', 'B');
insert into public.feedback (profile_id, role, message) values
  ('c5ec0000-0000-4000-8000-000000000001', 'instructor', 'משוב של המורה');
insert into public.client_errors (profile_id, message) values
  ('c5ec0000-0000-4000-8000-000000000001', 'TypeError in the diary');
insert into public.deletion_requests (profile_id, reason) values
  ('c5ec0000-0000-4000-8000-000000000004', 'סיימתי');
insert into public.doc_key_backups (profile_id, blob) values
  ('c5ec0000-0000-4000-8000-000000000003', repeat('b', 120));
insert into storage.objects (bucket_id, name, owner_id) values
  ('documents', 'c5ec0000-0000-4000-8000-000000000001/c5ec0001-0000-4000-8000-000000000001/a.bin', 'c5ec0000-0000-4000-8000-000000000001'),
  ('avatars', 'c5ec0000-0000-4000-8000-000000000001/c5ec0001-0000-4000-8000-000000000001.jpg', 'c5ec0000-0000-4000-8000-000000000001');
select pg_temp.login('c5ec0000-0000-4000-8000-000000000001');
insert into public.messages (student_id, instructor_id, body) values
  ('c5ec0001-0000-4000-8000-000000000001', 'c5ec0000-0000-4000-8000-000000000001', 'הודעה לתלמיד א'),
  ('c5ec0001-0000-4000-8000-000000000002', 'c5ec0000-0000-4000-8000-000000000001', 'הודעה לתלמידה ב');
select pg_temp.logout();

-- 1. RLS everywhere ---------------------------------------------------------------------
select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'every table in public has row level security enabled');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('v', 'm')),
  0, 'public has no views or materialized views (they would bypass RLS)');

-- 2. anon ---------------------------------------------------------------------------------
select is(
  (select coalesce(array_agg(schemaname || '.' || tablename || ': ' || policyname), '{}') from pg_policies
   where schemaname in ('public', 'storage') and roles && array['anon', 'public']::name[]),
  '{}'::text[], 'no RLS policy in public or storage applies to anon or PUBLIC');
select pg_temp.as_anon();
select is(pg_temp.readable_tables(), '{}'::text[], 'anon sees zero rows in every public table');
select is((select count(*)::int from storage.objects), 0, 'anon sees no storage object');
select throws_ok($$ insert into public.join_requests (instructor_id, full_name, phone) values ('c5ec0000-0000-4000-8000-000000000001', 'מתחזה', '+972520000000') $$,
  '42501', null, 'anon cannot write a join request around request_to_join and its rate limit');
select throws_ok($$ insert into public.feedback (profile_id, message) values ('c5ec0000-0000-4000-8000-000000000001', 'x') $$,
  '42501', null, 'anon cannot write feedback');
select throws_ok($$ insert into public.client_errors (profile_id, message) values (null, 'x') $$,
  '42501', null, 'anon cannot write client errors');
select throws_ok($$ update public.students set full_name = 'x' where id = 'c5ec0001-0000-4000-8000-000000000001' $$,
  '42501', null, 'anon cannot update a student');
select pg_temp.logout();

select is(has_schema_privilege('anon', 'private', 'USAGE'), false, 'anon has no access to the private schema');

-- The functions granted to anon by name are exactly the public entry points.
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace, aclexplode(p.proacl) a
     where n.nspname = 'public' and a.grantee = 'anon'::regrole and a.privilege_type = 'EXECUTE' $$,
  array['invitation_preview', 'school_invite_preview', 'public_instructor_page', 'request_to_join'],
  'only the four public entry points are granted to anon by name');
select is(has_function_privilege('anon', 'public.claim_outbox(int)', 'EXECUTE'), false, 'anon cannot claim the notification outbox');
select is(has_function_privilege('authenticated', 'public.claim_outbox(int)', 'EXECUTE'), false, 'a signed-in user cannot claim the notification outbox');

-- Every other public function: anon has no EXECUTE since the hardening migration ("denied"); the
-- check also accepts a function-level refusal, so it keeps guarding if a grant ever slips back.
select pg_temp.as_anon();
select ok(pg_temp.refused('select * from public.accounts()') in ('denied', 'refused', 'empty'), 'anon: accounts() is denied, refused or empty');
select ok(pg_temp.refused('select * from public.readiness_report()') in ('denied', 'refused', 'empty'), 'anon: readiness_report() is denied, refused or empty');
select ok(pg_temp.refused('select public.school_overview() where public.school_overview() is not null') in ('denied', 'refused', 'empty'), 'anon: school_overview() is denied, refused or empty');
select ok(pg_temp.refused('select * from public.vehicle_board(current_date, current_date + 7)') in ('denied', 'refused', 'empty'), 'anon: vehicle_board() is denied, refused or empty');
select ok(pg_temp.refused('select * from public.document_recipients(''c5ec0001-0000-4000-8000-000000000001'')') in ('denied', 'refused', 'empty'), 'anon: document_recipients() is denied, refused or empty');
select ok(pg_temp.refused('select public.student_overview(''c5ec0001-0000-4000-8000-000000000001'')') in ('denied', 'refused', 'empty'), 'anon: student_overview() is denied, refused or empty');
select ok(pg_temp.refused('select public.monthly_report(current_date)') in ('denied', 'refused', 'empty'), 'anon: monthly_report() is denied, refused or empty');
select ok(pg_temp.refused('select * from public.available_slots(current_date + 1, ''c5ec0000-0000-4000-8000-000000000001'', 40)') in ('denied', 'refused', 'empty'), 'anon: available_slots() is denied, refused or empty');
select ok(pg_temp.refused('select * from public.available_days(current_date, current_date + 7, ''c5ec0000-0000-4000-8000-000000000001'', 40)') in ('denied', 'refused', 'empty'), 'anon: available_days() is denied, refused or empty');
select ok(pg_temp.refused('select * from public.import_students(''[{"full_name":"x"}]'')') in ('denied', 'refused', 'empty'), 'anon: import_students() is denied, refused or empty');
select ok(pg_temp.refused('select public.load_demo_data()') in ('denied', 'refused', 'empty'), 'anon: load_demo_data() is denied, refused or empty');
select ok(pg_temp.refused('select public.book_lesson(now() + interval ''2 days'', ''c5ec0001-0000-4000-8000-000000000001'')') in ('denied', 'refused', 'empty'), 'anon: book_lesson() is denied, refused or empty');
select ok(pg_temp.refused('select public.accept_join_request(gen_random_uuid())') in ('denied', 'refused', 'empty'), 'anon: accept_join_request() is denied, refused or empty');
select ok(pg_temp.refused('select public.accept_terms(''1'')') in ('denied', 'empty'), 'anon: accept_terms() is denied or a no-op ...');
select pg_temp.logout();
select is((select count(*)::int from public.profiles where terms_version = '1' and id::text like 'c5ec%'), 0, '... and changes no profile');
select pg_temp.as_anon();
select ok(public.public_instructor_page('no-such-page') is null, 'anon may look up a public page (unknown slug: nothing)');
select is((select count(*)::int from public.invitation_preview('no-such-token') where valid), 0, 'anon may preview an invitation (unknown token: not valid)');
select pg_temp.logout();

-- 3. SECURITY DEFINER functions pin search_path ---------------------------------------------
select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by 1), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  '{}'::text[], 'every SECURITY DEFINER function in public and private sets search_path');

-- 4. storage buckets -------------------------------------------------------------------------
select results_eq($$ select id::text, public from storage.buckets where id in ('documents', 'avatars') order by id $$,
  $$ values ('avatars', false), ('documents', false) $$, 'the avatars and documents buckets exist and are private');

-- 5. a signed-in stranger (another instructor) ---------------------------------------------
select pg_temp.login('c5ec0000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.students where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no students');
select is((select count(*)::int from public.lessons where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no lessons');
select is((select count(*)::int from public.transactions where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no transactions');
select is((select count(*)::int from public.notes where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no notes');
select is((select count(*)::int from public.documents where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no documents');
select is((select count(*)::int from public.sign_requests where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no sign requests');
select is((select count(*)::int from public.messages where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no messages');
select is((select count(*)::int from public.join_requests where instructor_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no join requests');
select is((select count(*)::int from public.theory_attempts where student_id::text like 'c5ec0001%'), 0, 'stranger: no theory attempts');
select is((select count(*)::int from public.feedback where profile_id = 'c5ec0000-0000-4000-8000-000000000001'), 0, 'stranger: no feedback');
select is((select count(*)::int from public.client_errors), 0, 'stranger: no client errors (write-only table)');
select is((select count(*)::int from public.deletion_requests where profile_id::text like 'c5ec%'), 0, 'stranger: no deletion requests');
select is((select count(*)::int from public.doc_key_backups where profile_id::text like 'c5ec%'), 0, 'stranger: no key backups');
select is((select count(*)::int from public.profiles where id in ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0000-0000-4000-8000-000000000003', 'c5ec0000-0000-4000-8000-000000000004')),
  0, 'stranger: no profiles (names, phones) of the instructor or the students');
select is((select count(*)::int from storage.objects where name like 'c5ec0000-0000-4000-8000-000000000001/%'), 0, 'stranger: no storage objects (documents, avatars)');
select throws_like($$ select public.student_overview('c5ec0001-0000-4000-8000-000000000001') $$, '%hege:forbidden%', 'stranger: student_overview() is refused');
select is((select count(*)::int from public.document_recipients('c5ec0001-0000-4000-8000-000000000001')), 0, 'stranger: document_recipients() returns no rows (no keys handed out)');
with u as (update public.students set full_name = 'נחטף' where id = 'c5ec0001-0000-4000-8000-000000000001' returning 1)
  select is(count(*)::int, 0, 'stranger: cannot update the student') from u;
with d as (delete from public.notes where instructor_id = 'c5ec0000-0000-4000-8000-000000000001' returning 1)
  select is(count(*)::int, 0, 'stranger: cannot delete the notes') from d;
select throws_ok($$ insert into public.notes (instructor_id, student_id, body) values ('c5ec0000-0000-4000-8000-000000000001', 'c5ec0001-0000-4000-8000-000000000001', 'x') $$,
  '42501', null, 'stranger: cannot write a note into the instructor''s file');
select throws_ok($$ insert into public.students (instructor_id, full_name) values ('c5ec0000-0000-4000-8000-000000000001', 'שתול') $$,
  '42501', null, 'stranger: cannot plant a student in the instructor''s list');
select pg_temp.logout();

-- 6. a student --------------------------------------------------------------------------------
select pg_temp.login('c5ec0000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.students where id = 'c5ec0001-0000-4000-8000-000000000001'), 1, 'student: sees their own file (so the checks below are not vacuous)');
select is((select count(*)::int from public.notes), 0, 'student: cannot read the instructor''s private notes, not even about themselves');
select is((select count(*)::int from public.students where id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: sees no other student');
select is((select count(*)::int from public.profiles where id = 'c5ec0000-0000-4000-8000-000000000004'), 0, 'student: no other student''s profile');
select is((select count(*)::int from public.lessons where student_id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: no other student''s lessons');
select is((select count(*)::int from public.transactions where student_id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: no other student''s payments');
select is((select count(*)::int from public.documents where student_id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: no other student''s documents');
select is((select count(*)::int from public.sign_requests where student_id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: no other student''s sign requests');
select is((select count(*)::int from public.messages where student_id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: no other student''s messages');
select is((select count(*)::int from public.theory_attempts where student_id <> 'c5ec0001-0000-4000-8000-000000000001'), 0, 'student: no other student''s theory results');
select is((select count(*)::int from public.join_requests), 0, 'student: no join requests');
select is((select count(*)::int from public.feedback), 0, 'student: no one else''s feedback');
select is((select count(*)::int from public.deletion_requests), 0, 'student: no one else''s deletion request');
select is((select count(*)::int from storage.objects where bucket_id = 'documents' and name not like '%/c5ec0001-0000-4000-8000-000000000001/%'), 0,
  'student: no other student''s stored files');
select throws_like($$ select public.student_overview('c5ec0001-0000-4000-8000-000000000002') $$, '%hege:forbidden%', 'student: another student''s overview is refused');
with u as (update public.students set restrictions_note = null where id = 'c5ec0001-0000-4000-8000-000000000001' returning 1)
  select is(count(*)::int, 0, 'student: cannot edit their own file (restrictions are the instructor''s record)') from u;
select pg_temp.logout();

-- 7. holes found before the pilot, now closed (20261127000008_hardening.sql) --------------------
-- Hole 1 (PUBLIC could execute every function) was closed by 20261127000008_hardening.sql.
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') $$,
  array['invitation_preview', 'school_invite_preview', 'public_instructor_page', 'request_to_join'],
  'anon can execute exactly the four public entry points');

select pg_temp.login('c5ec0000-0000-4000-8000-000000000002');
insert into public.students (id, instructor_id, full_name) values ('c5ec0001-0000-4000-8000-000000000009', 'c5ec0000-0000-4000-8000-000000000002', 'שורה רגילה');
-- Hole 2 was closed by migration 20261127000008_hardening.sql; these now guard it.
select throws_ok($$ insert into public.students (instructor_id, full_name, profile_id) values ('c5ec0000-0000-4000-8000-000000000002', 'קישור כפוי', 'c5ec0000-0000-4000-8000-000000000005') $$,
  '42501', null, 'an instructor cannot attach an arbitrary user to a new student row');
select throws_ok($$ update public.students set profile_id = 'c5ec0000-0000-4000-8000-000000000001' where id = 'c5ec0001-0000-4000-8000-000000000009' $$,
  '42501', null, 'an instructor cannot attach an arbitrary user to an existing student row');
select pg_temp.logout();

select * from finish();
rollback;
