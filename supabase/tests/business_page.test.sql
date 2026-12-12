-- The business page (reserved addresses, what the public sees, its image folder) and pricing
-- lessons booked while the instructor's price was 0.
begin;
select plan(18);
create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{}', true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(uuid) to authenticated;
create function pg_temp.anon() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
grant execute on function pg_temp.anon() to authenticated, anon;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('d0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bp@t.test', '{"full_name":"חן בדיקה","phone":"+972501234567"}', now(), now()),
  ('d0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bq@t.test', '{"full_name":"מורה אחר"}', now(), now());
update public.profiles set phone = '+972501234567' where id = 'd0000000-0000-4000-8000-000000000001';
insert into public.instructors (id, lesson_price) values ('d0000000-0000-4000-8000-000000000001', 0), ('d0000000-0000-4000-8000-000000000002', 200);
update public.profiles set role = 'instructor' where id in ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002');
insert into public.students (id, instructor_id, full_name) values ('d2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'תלמיד');
insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, kind, price, created_by, status) values
  ('d0000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', now() - interval '3 days', now() - interval '3 days' + interval '80 minutes', 2, 'double', 0, 'd0000000-0000-4000-8000-000000000001', 'scheduled'),
  ('d0000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', now() - interval '2 days', now() - interval '2 days' + interval '40 minutes', 1, 'lesson', 0, 'd0000000-0000-4000-8000-000000000001', 'no_show');

select pg_temp.login('d0000000-0000-4000-8000-000000000001');
-- Addresses
select is(public.slug_available('auth'), false, 'an app address cannot be a page');
select is(public.slug_available('chenkahlon'), true, 'a free name can');
select throws_ok($$ insert into public.instructor_pages (instructor_id, slug) values (auth.uid(), 'privacy') $$, '23514', null, 'the database refuses a reserved address');
select lives_ok($$ insert into public.instructor_pages (instructor_id, slug, headline, template, services, languages, years_experience, show_price, show_phone, whatsapp, instagram)
  values (auth.uid(), 'chenkahlon', 'מורה לאופנוע', 'sunrise', '[{"title":"שיעור 40 דק׳","price":190},{"title":"הכנה לטסט"}]', '{he,ru}', 12, false, false, true, 'chen.drive') $$, 'the instructor creates a business page');
select throws_ok($$ update public.instructor_pages set website = 'http://insecure.example' where instructor_id = auth.uid() $$, '23514', null, 'links must be https');
select throws_ok($$ update public.instructor_pages set photo_path = 'd0000000-0000-4000-8000-000000000002/photo-1.jpg' where instructor_id = auth.uid() $$, '23514', null, 'a page shows only images from its own folder');
select throws_ok($$ update public.instructor_pages set services = (select jsonb_agg(jsonb_build_object('title', repeat('x', 1500))) from generate_series(1, 4)) where instructor_id = auth.uid() $$, '23514', null, 'the services list stays small');
select throws_ok($$ update public.instructor_pages set languages = '{"<b>hi</b>"}' where instructor_id = auth.uid() $$, '23514', null, 'languages are codes only');
select pg_temp.login('d0000000-0000-4000-8000-000000000002');
select is(public.slug_available('chenkahlon'), false, 'a taken address is not available to someone else');

-- What the public sees
select pg_temp.anon();
select is((public.public_instructor_page('chenkahlon') ->> 'template'), 'sunrise', 'the page carries its look');
select is((public.public_instructor_page('chenkahlon') -> 'services' -> 0 ->> 'price'), null, 'prices stay hidden while show_price is off');
select is((public.public_instructor_page('chenkahlon') -> 'services' -> 0 ->> 'title'), 'שיעור 40 דק׳', 'but the services show');
select is((public.public_instructor_page('chenkahlon') ->> 'phone'), '+972501234567', 'the phone travels for WhatsApp');
select is((public.public_instructor_page('chenkahlon') ->> 'instagram'), 'chen.drive', 'with the social links');

-- Lessons without a price
select pg_temp.login('d0000000-0000-4000-8000-000000000001');
select is(public.unpriced_lessons_count(), 1, 'one scheduled lesson has no price (the waived no-show does not count)');
select throws_like($$ select public.price_unpriced_lessons() $$, '%no_price%', 'nothing to apply until the instructor has a price');
update public.instructors set lesson_price = 180 where id = auth.uid();
select is(public.price_unpriced_lessons(), 1, 'the instructor applies the price');
select is((select balance from public.accounts() where student_id = 'd2000000-0000-4000-8000-000000000001'), -360.00, 'the double lesson now shows as a debt of 360');

select * from finish();
rollback;
