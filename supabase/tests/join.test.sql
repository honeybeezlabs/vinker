-- pgTAP coverage for the public join page and join requests: what the page exposes, anonymous
-- requests and their rate limit, who may read them, and turning one into a student.
-- Run with `supabase test db`.
begin;
select plan(31);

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

-- I = instructor with a page, X = another instructor (the stranger).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('60000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ji@t.test', '{"full_name":"מורה דף"}', now(), now()),
  ('60000000-0000-4000-8000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'jx@t.test', '{"full_name":"מורה אחר"}', now(), now());

select pg_temp.login('60000000-0000-4000-8000-000000000001');
select lives_ok($$
  select public.setup_instructor('מורה דף', '+972501111111', 40, '[{"weekday":0,"start":"08:00","end":"14:00"}]'::jsonb, 220, 'רכב', '12-345-678')
$$, 'instructor onboards with a price and a vehicle');
update public.profiles set phone = '+972501111111' where id = '60000000-0000-4000-8000-000000000001';
select lives_ok($$
  insert into public.instructor_pages (instructor_id, slug, headline, area, about, show_price)
  values ('60000000-0000-4000-8000-000000000001', 'join-test-page', 'כותרת', 'חיפה', 'קצת עליי', true)
$$, 'the instructor creates their own page');
select throws_like($$ insert into public.instructor_pages (instructor_id, slug) values ('60000000-0000-4000-8000-000000000009', 'not-mine-page') $$,
  '%row-level security%', 'no page can be created for someone else');
select throws_ok($$ update public.instructor_pages set slug = 'Bad Slug' where instructor_id = '60000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'the slug format is enforced');
select pg_temp.logout();

select pg_temp.login('60000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.setup_instructor('מורה אחר', '+972502222222', 40, '[{"weekday":0,"start":"08:00","end":"14:00"}]'::jsonb) $$, 'a second instructor onboards');
select throws_ok($$ insert into public.instructor_pages (instructor_id, slug) values ('60000000-0000-4000-8000-000000000009', 'join-test-page') $$,
  '23505', null, 'a taken slug comes back as a unique violation');
select pg_temp.logout();

-- What anyone sees ---------------------------------------------------------------
select pg_temp.as_anon();
select isnt(public.public_instructor_page('join-test-page'), null, 'anon reads an enabled page');
select isnt(public.public_instructor_page('JOIN-Test-Page'), null, 'the slug is case-insensitive');
select ok(not (public.public_instructor_page('join-test-page') ?| array['phone', 'email', 'instructor_id', 'id']), 'no phone, email or ids among the keys');
select ok(position('+97250' in public.public_instructor_page('join-test-page')::text) = 0 and position('@' in public.public_instructor_page('join-test-page')::text) = 0,
  'no phone number or email anywhere in the payload');
select is((public.public_instructor_page('join-test-page') ->> 'price')::numeric, 220::numeric, 'the price shows when the instructor chose to');
select ok(public.public_instructor_page('join-test-page') -> 'categories' ? 'B', 'the classes come from the active vehicles');
select is(public.public_instructor_page('no-such-page'), null, 'an unknown slug returns nothing');
select throws_ok($$ select count(*) from public.join_requests $$, '42501', null, 'anon has no right to read requests at all');
select throws_ok($$ select count(*) from public.instructor_pages $$, '42501', null, 'anon reads no page row directly, only the safe function');

-- Anonymous requests and the rate limit --------------------------------------------
select lives_ok($$ select public.request_to_join('join-test-page', 'תמר לומדת', '+972541234567', 'A2', 'אחרי 16:00') $$, 'anon asks to join');
select lives_ok($$ select public.request_to_join('join-test-page', 'תמר לומדת', '+972541234567', 'A2') $$, 'a second request from the same phone');
select lives_ok($$ select public.request_to_join('join-test-page', 'תמר לומדת', '+972541234567', 'A2') $$, 'a third request from the same phone');
select throws_like($$ select public.request_to_join('join-test-page', 'תמר לומדת', '+972541234567', 'A2') $$, '%rate_limited%', 'the fourth in a day is rate-limited');
select lives_ok($$ select public.request_to_join('join-test-page', 'יוסי', '+972547654321', 'C1') $$, 'another phone is not limited');
select throws_like($$ select public.request_to_join('no-such-page', 'יוסי', '+972547654321') $$, '%not_found%', 'an unknown page takes no requests');
select pg_temp.logout();

select is((select count(*)::int from public.notifications where recipient_id = '60000000-0000-4000-8000-000000000001' and kind = 'join_request' and params ->> 'student_name' is not null),
  4, 'each request notifies the instructor with kind join_request');

-- A disabled page --------------------------------------------------------------------
update public.instructor_pages set enabled = false where slug = 'join-test-page';
select pg_temp.as_anon();
select is(public.public_instructor_page('join-test-page'), null, 'a disabled page returns nothing');
select throws_like($$ select public.request_to_join('join-test-page', 'דנה', '+972549999999') $$, '%not_found%', 'a disabled page takes no requests');
select pg_temp.logout();

-- The stranger -------------------------------------------------------------------------
select set_config('jointest.request', (select id::text from public.join_requests where phone = '+972547654321'), true);
select pg_temp.login('60000000-0000-4000-8000-000000000009');
select is((select count(*)::int from public.join_requests where instructor_id = '60000000-0000-4000-8000-000000000001'), 0, 'a stranger reads none of the requests');
update public.join_requests set status = 'dismissed' where instructor_id = '60000000-0000-4000-8000-000000000001';
select throws_like(
  format('select public.accept_join_request(%L)', current_setting('jointest.request')),
  '%forbidden%', 'a stranger cannot accept a request');
select pg_temp.logout();
select is((select count(*)::int from public.join_requests where instructor_id = '60000000-0000-4000-8000-000000000001' and status <> 'new'), 0,
  'the stranger''s update changed nothing');

-- Accepting ------------------------------------------------------------------------------
select pg_temp.login('60000000-0000-4000-8000-000000000001');
select is((public.accept_join_request((select id from public.join_requests where phone = '+972547654321'))).full_name, 'יוסי', 'accepting creates the student');
select results_eq(
  format($$ select (public.accept_join_request(%L)).id $$, (select id from public.join_requests where phone = '+972547654321')),
  format($$ values (%L::uuid) $$, (select student_id from public.join_requests where phone = '+972547654321')),
  'accepting again returns the same student');
-- Two more requests from Tamar: both land on the one student matched by phone.
select lives_ok($$ select public.accept_join_request(id) from public.join_requests where phone = '+972541234567' $$, 'accepting every request from one phone');
select is((select count(*)::int from public.students where instructor_id = '60000000-0000-4000-8000-000000000001' and phone in ('+972547654321', '+972541234567')), 2,
  'one student per phone, however many requests or accepts');
select pg_temp.logout();

select * from finish();
rollback;
