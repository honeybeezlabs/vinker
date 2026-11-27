-- pgTAP coverage for the student profile (restrictions, spoken language, photo) and messages.
-- Run with `supabase test db`.
begin;
select plan(33);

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

-- I = instructor, S and T = I's students (both in the app), Z = another instructor, Q = Z's student.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('80000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'i8@t.test', '{"full_name":"מורה"}', now(), now()),
  ('80000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's8@t.test', '{"full_name":"סתיו"}', now(), now()),
  ('80000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't8@t.test', '{"full_name":"תום"}', now(), now()),
  ('80000000-0000-4000-8000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'z8@t.test', '{"full_name":"זר"}', now(), now()),
  ('80000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'q8@t.test', '{"full_name":"קשת"}', now(), now());
insert into public.instructors (id) values ('80000000-0000-4000-8000-000000000001'), ('80000000-0000-4000-8000-000000000009');
insert into public.students (id, instructor_id, profile_id, full_name) values
  ('90000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000002', 'סתיו'),
  ('90000000-0000-4000-8000-000000000003', '80000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000003', 'תום'),
  ('90000000-0000-4000-8000-00000000000a', '80000000-0000-4000-8000-000000000009', '80000000-0000-4000-8000-00000000000a', 'קשת');

-- Profile -----------------------------------------------------------------------------
select pg_temp.login('80000000-0000-4000-8000-000000000001');
select lives_ok($$ update public.students set restrictions = array['glasses', 'automatic_only'], restrictions_note = 'משקפיים', spoken_language = 'fr'
                   where id = '90000000-0000-4000-8000-000000000002' $$, 'the instructor sets restrictions and the spoken language');
select throws_ok($$ update public.students set restrictions = array['sleepy'] where id = '90000000-0000-4000-8000-000000000002' $$,
  '23514', null, 'a restriction outside the fixed set is refused');
select throws_ok($$ update public.students set photo_path = '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000003.jpg'
                   where id = '90000000-0000-4000-8000-000000000002' $$, '23514', null, 'a photo path must be the student''s own');
select lives_ok($$ update public.students set photo_path = '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000002.jpg'
                   where id = '90000000-0000-4000-8000-000000000002' $$, 'the instructor sets the student''s photo path');

select pg_temp.login('80000000-0000-4000-8000-000000000009');
select is_empty($$ select restrictions from public.students where id = '90000000-0000-4000-8000-000000000002' $$, 'another instructor cannot read the restrictions');
select pg_temp.login('80000000-0000-4000-8000-000000000003');
select is_empty($$ select restrictions from public.students where id = '90000000-0000-4000-8000-000000000002' $$, 'a fellow student cannot read the restrictions');
select pg_temp.login('80000000-0000-4000-8000-000000000002');
select is((select restrictions from public.students where id = '90000000-0000-4000-8000-000000000002'), array['glasses', 'automatic_only'], 'the student reads their own restrictions');

select is((public.update_my_profile('ru', '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000002.jpg')).spoken_language, 'ru',
  'the student changes their spoken language');
select is((public.update_my_profile('he', null)).spoken_language, null, 'Hebrew is stored as null');
select throws_like($$ select public.update_my_profile('fr', '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000003.jpg') $$,
  '%hege:forbidden%', 'a student cannot point their profile at another student''s photo');
select throws_like($$ select public.update_my_profile('french', null) $$, '%hege:invalid_language%', 'a language is a two-letter code');
update public.students set spoken_language = 'de', restrictions = '{}' where id = '90000000-0000-4000-8000-000000000003';
update public.students set restrictions = '{}' where id = '90000000-0000-4000-8000-000000000002';
select pg_temp.logout();
select is((select spoken_language from public.students where id = '90000000-0000-4000-8000-000000000003'), null, 'a student cannot update another student''s row directly');
select is((select restrictions from public.students where id = '90000000-0000-4000-8000-000000000002'), array['glasses', 'automatic_only'], 'nor their own restrictions');
select pg_temp.login('80000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.update_my_profile('am', null) $$, 'another student updates their own profile');
select pg_temp.logout();
select is((select spoken_language from public.students where id = '90000000-0000-4000-8000-000000000002'), null, '…which leaves the first student''s profile alone');
select is((select spoken_language from public.students where id = '90000000-0000-4000-8000-000000000003'), 'am', '…and changes only their own');

-- Avatars bucket ----------------------------------------------------------------------
select pg_temp.login('80000000-0000-4000-8000-000000000002');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('avatars', '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000002.jpg', auth.uid()::text) $$,
  'the student uploads their own photo');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('avatars', '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000003.jpg', auth.uid()::text) $$,
  '42501', null, 'a student cannot upload another student''s photo');
select pg_temp.login('80000000-0000-4000-8000-000000000009');
select is_empty($$ select name from storage.objects where bucket_id = 'avatars' $$, 'another instructor cannot see the photo');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('avatars', '80000000-0000-4000-8000-000000000001/90000000-0000-4000-8000-000000000002.png', auth.uid()::text) $$,
  '42501', null, 'another instructor cannot write into the instructor''s folder');
select pg_temp.login('80000000-0000-4000-8000-000000000001');
select isnt_empty($$ select name from storage.objects where bucket_id = 'avatars' $$, 'the instructor sees the student''s photo');

-- Messages ----------------------------------------------------------------------------
select lives_ok($$ insert into public.messages (student_id, instructor_id, body) values ('90000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000001', 'נתראה מחר בשמונה') $$,
  'the instructor writes to the student');
select pg_temp.logout();
select is((select sender_id from public.messages where student_id = '90000000-0000-4000-8000-000000000002'), '80000000-0000-4000-8000-000000000001'::uuid, 'the sender is the signed-in instructor');
select results_eq($$ select kind, params ->> 'student_name', params ->> 'preview' from public.notifications where recipient_id = '80000000-0000-4000-8000-000000000002' $$,
  $$ values ('message'::text, 'סתיו'::text, 'נתראה מחר בשמונה'::text) $$, 'the student is notified, with name and preview');

select pg_temp.login('80000000-0000-4000-8000-000000000002');
select throws_like($$ insert into public.messages (student_id, instructor_id, sender_id, body) values ('90000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', 'מזויף') $$,
  '%hege:forbidden%', 'a student cannot forge the instructor as sender');
select throws_ok($$ insert into public.messages (student_id, instructor_id, body) values ('90000000-0000-4000-8000-000000000003', '80000000-0000-4000-8000-000000000001', 'שלום תום') $$,
  '42501', null, 'a student cannot write into another student''s thread');
select lives_ok($$ insert into public.messages (student_id, instructor_id, body) values ('90000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000001', 'D''accord, merci') $$,
  'the student replies');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where recipient_id = '80000000-0000-4000-8000-000000000001' and kind = 'message'), 1, 'the instructor is notified of the reply');
select pg_temp.login('80000000-0000-4000-8000-000000000002');
select is(public.mark_messages_read('90000000-0000-4000-8000-000000000002'), 1, 'opening the thread reads the instructor''s message');
select is((select count(*)::int from public.notifications where recipient_id = auth.uid() and read_at is null), 0, '…and the bell row about it');

select pg_temp.login('80000000-0000-4000-8000-000000000009');
select is_empty($$ select id from public.messages where student_id = '90000000-0000-4000-8000-000000000002' $$, 'another instructor cannot read the thread');
select throws_like($$ select public.mark_messages_read('90000000-0000-4000-8000-000000000002') $$, '%hege:forbidden%', 'nor mark it read');
select pg_temp.login('80000000-0000-4000-8000-00000000000a');
select is_empty($$ select id from public.messages $$, 'another instructor''s student sees no messages');

select * from finish();
rollback;
