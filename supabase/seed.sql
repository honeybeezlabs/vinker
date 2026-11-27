-- Local demo data. Password for every account: Hege-demo-2026!
-- Dates are relative to `supabase db reset`, so the demo never goes stale.
-- The cast: Dana (instructor, three vehicles) · Noa (ready for her test) · Omer (just started, owes money)
-- · Itai (mid-course, paid ahead) · Yael (invited, motorcycle) · Roni (passed last month).

create function pg_temp.mk_user(p_id uuid, p_email text, p_name text, p_phone text) returns void
language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('Hege-demo-2026!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name, 'phone', p_phone), now(), now(),
    '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text, jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
    'email', now(), now(), now());
end $$;

-- One lesson, placed by day offset and wall-clock time in Israel.
create function pg_temp.mk_lesson(
  p_instructor uuid, p_student uuid, p_day int, p_time time, p_minutes int, p_kind text, p_vehicle uuid, p_price numeric,
  p_by uuid, p_status public.lesson_status default 'scheduled', p_result text default null, p_summary text default null
) returns void language plpgsql as $$
declare
  v_start timestamptz := (((now() at time zone 'Asia/Jerusalem')::date + p_day) + p_time) at time zone 'Asia/Jerusalem';
begin
  insert into public.lessons (instructor_id, student_id, starts_at, ends_at, kind, units, vehicle_id, price, created_by, status, result, summary,
                              cancelled_at, cancelled_by)
  values (p_instructor, p_student, v_start, v_start + make_interval(mins => p_minutes), p_kind,
          case p_kind when 'double' then 2 when 'test' then 0 else 1 end, p_vehicle, p_price, p_by, p_status, p_result, p_summary,
          case when p_status = 'cancelled' then now() - interval '4 days' end, case when p_status = 'cancelled' then p_by end);
end $$;

do $$
declare
  dana uuid := '00000000-0000-4000-8000-000000000010';
  noa  uuid := '00000000-0000-4000-8000-000000000020';
  omer uuid := '00000000-0000-4000-8000-000000000021';
  itai uuid := '00000000-0000-4000-8000-000000000022';
  s_noa  uuid := '00000000-0000-4000-8000-000000000120';
  s_omer uuid := '00000000-0000-4000-8000-000000000121';
  s_yael uuid := '00000000-0000-4000-8000-000000000122';
  s_itai uuid := '00000000-0000-4000-8000-000000000123';
  s_roni uuid := '00000000-0000-4000-8000-000000000124';
  v_yaris uuid := '00000000-0000-4000-8000-000000000201';
  v_kia   uuid := '00000000-0000-4000-8000-000000000202';
  v_honda uuid := '00000000-0000-4000-8000-000000000203';
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  n int;
begin
  perform pg_temp.mk_user(dana, 'dana@hege.test', 'דנה לוי', '+972521234567');
  perform pg_temp.mk_user(noa,  'noa@hege.test',  'נועה כהן', '+972541111111');
  perform pg_temp.mk_user(omer, 'omer@hege.test', 'עומר פרץ', '+972542222222');
  perform pg_temp.mk_user(itai, 'itai@hege.test', 'איתי מזרחי', '+972543334444');

  update public.profiles set role = 'instructor' where id = dana;
  update public.profiles set role = 'student' where id in (noa, omer, itai);

  insert into public.instructors (id, business_name, lesson_minutes, buffer_minutes, min_notice_hours, max_days_ahead, cancel_notice_hours,
                                  target_lessons, lesson_price, test_price)
  values (dana, 'דנה לוי · לימוד נהיגה', 40, 0, 2, 21, 24, 28, 180, 350);
  perform private.seed_default_skills(dana);

  insert into public.instructor_availability (instructor_id, weekday, start_time, end_time) values
    (dana, 0, '08:00', '18:00'), (dana, 1, '08:00', '18:00'), (dana, 2, '08:00', '18:00'),
    (dana, 3, '08:00', '18:00'), (dana, 4, '08:00', '18:00'), (dana, 5, '08:00', '13:00');

  insert into public.vehicles (id, instructor_id, name, plate, kind, licence_category, transmission, annual_test_until, insurance_until, licence_until, odometer_km) values
    (v_yaris, dana, 'טויוטה יאריס', '12345678', 'car', 'B', 'automatic', today + 140, today + 12, today + 140, 48210),
    (v_kia,   dana, 'קיה פיקנטו',   '87654321', 'car', 'B', 'manual',    today + 25,  today + 200, today + 25, 91540),
    (v_honda, dana, 'הונדה CB125',  '5544332',  'motorcycle', 'A2', 'manual', today + 300, today + 260, today + 300, 12800);

  insert into public.vehicle_logs (vehicle_id, instructor_id, kind, occurred_on, odometer_km, cost, title) values
    (v_yaris, dana, 'service',  today - 40, 46900, 1250, 'טיפול 45,000 ק״מ'),
    (v_yaris, dana, 'odometer', today - 7,  48210, null, null),
    (v_kia,   dana, 'service',  today - 12, 91200, 640,  'החלפת רפידות בלמים'),
    (v_kia,   dana, 'fuel',     today - 3,  91540, 280,  'תדלוק');

  insert into public.students (id, instructor_id, profile_id, full_name, phone, email, id_number, birth_date, address, pickup_location,
                               licence_category, transmission, status, default_vehicle_id, lesson_price, target_lessons, created_at) values
    (s_noa,  dana, noa,  'נועה כהן',   '+972541111111', 'noa@hege.test',  '123456782', today - 6400, 'הרצל 12, רעננה', 'הרצל 12, רעננה',   'B',  'automatic', 'active', v_yaris, null, null, now() - interval '95 days'),
    (s_omer, dana, omer, 'עומר פרץ',   '+972542222222', 'omer@hege.test', null,        today - 6150, null,             'תחנת הרכבת כפר סבא', 'B',  'automatic', 'active', v_yaris, null, null, now() - interval '30 days'),
    (s_itai, dana, itai, 'איתי מזרחי', '+972543334444', 'itai@hege.test', '234567899', today - 7000, 'ויצמן 3, הוד השרון', null,          'B',  'manual',    'active', v_kia,   170,  null, now() - interval '50 days'),
    (s_yael, dana, null, 'יעל ברק',    '+972543333333', null,             null,        today - 8000, null,             null,                 'A2', 'manual',    'active', v_honda, 200,  15,   now() - interval '3 days'),
    (s_roni, dana, null, 'רוני אשכנזי', '+972545556666', null,            null,        today - 6700, null,             null,                 'B',  'automatic', 'passed', v_yaris, null, null, now() - interval '140 days');

  insert into public.student_licensing (student_id, green_form_at, eye_test_at, theory_passed_at, test_fee_paid_at) values
    (s_noa,  today - 100, today - 100, today - 80, today - 2),
    (s_omer, today - 32,  today - 32,  null,       null),
    (s_itai, today - 60,  today - 58,  today - 20, null),
    (s_roni, today - 150, today - 150, today - 120, today - 34);

  insert into public.notes (instructor_id, student_id, body, pinned, created_at) values
    (dana, s_noa,  'מצוינת בחניה. לעבוד על השתלבות בכביש מהיר.', true,  now() - interval '20 days'),
    (dana, s_noa,  'מוכנה לטסט. לחזור יום לפני על המסלול של רעננה.', false, now() - interval '3 days'),
    (dana, s_omer, 'שיעור ראשון היה מתוח. להתחיל בחניון.', true,  now() - interval '20 days'),
    (dana, s_omer, 'להזכיר לו לקבוע תיאוריה.', false, now() - interval '6 days'),
    (dana, s_itai, 'ידני: עדיין מכבה ביציאה בעלייה. לתרגל ברחוב הגפן.', true, now() - interval '9 days');

  insert into public.invitations (instructor_id, student_id, token) values (dana, s_yael, 'demo-invite-yael-token');

  -- Noa: 27 lessons and a passed internal test behind her, a lesson tomorrow, her test in five days.
  for n in 1 .. 27 loop
    perform pg_temp.mk_lesson(dana, s_noa, -(3 * n + 2), '09:00', 40, 'lesson', v_yaris, 180, dana, 'scheduled', null,
      case when n = 1 then 'חניה במקביל מצוינת. בפעם הבאה: השתלבות בכביש 4.' when n = 2 then 'כיכרות בביטחון מלא. לשים לב לאיתות ביציאה.' end);
  end loop;
  perform pg_temp.mk_lesson(dana, s_noa, -3, '09:00', 40, 'internal_test', v_yaris, 180, dana, 'scheduled', 'pass', 'עברת את המבחן הפנימי. נהיגה רגועה ובטוחה.');
  perform pg_temp.mk_lesson(dana, s_noa, 1, '09:00', 40, 'lesson', v_yaris, 180, dana);
  perform pg_temp.mk_lesson(dana, s_noa, 2, '12:00', 40, 'test_prep', v_yaris, 180, noa);
  perform pg_temp.mk_lesson(dana, s_noa, 5, '08:00', 60, 'test', v_yaris, 350, dana);

  -- Omer: three lessons in, one no-show, a lesson tomorrow.
  perform pg_temp.mk_lesson(dana, s_omer, -6,  '11:00', 40, 'lesson', v_yaris, 180, dana, 'scheduled', null, 'התחלנו נסיעה ברחובות שקטים. היגוי יציב.');
  perform pg_temp.mk_lesson(dana, s_omer, -13, '11:00', 40, 'lesson', v_yaris, 180, dana);
  perform pg_temp.mk_lesson(dana, s_omer, -20, '11:00', 40, 'lesson', v_yaris, 180, dana);
  perform pg_temp.mk_lesson(dana, s_omer, -27, '11:00', 40, 'lesson', v_yaris, 180, dana, 'no_show');
  perform pg_temp.mk_lesson(dana, s_omer, 1, '10:00', 40, 'lesson', v_yaris, 180, dana);

  -- Itai: twelve lessons on the manual car, one he cancelled, the next one three days out.
  for n in 1 .. 12 loop
    perform pg_temp.mk_lesson(dana, s_itai, -(3 * n + 5), '15:00', 40, 'lesson', v_kia, 170, case when n % 2 = 0 then itai else dana end);
  end loop;
  perform pg_temp.mk_lesson(dana, s_itai, -4, '15:00', 40, 'lesson', v_kia, 170, itai, 'cancelled');
  perform pg_temp.mk_lesson(dana, s_itai, 3, '15:20', 40, 'lesson', v_kia, 170, itai);

  -- Roni: passed last month.
  for n in 1 .. 10 loop
    perform pg_temp.mk_lesson(dana, s_roni, -(2 * n + 36), '13:00', 40, 'lesson', v_yaris, 180, dana);
  end loop;
  perform pg_temp.mk_lesson(dana, s_roni, -35, '13:00', 40, 'internal_test', v_yaris, 180, dana, 'scheduled', 'pass');
  perform pg_temp.mk_lesson(dana, s_roni, -30, '08:00', 60, 'test', v_yaris, 350, dana, 'scheduled', 'pass');

  insert into public.blocked_times (instructor_id, starts_at, ends_at, reason) values
    (dana, ((today + 1) + time '13:00') at time zone 'Asia/Jerusalem', ((today + 1) + time '14:00') at time zone 'Asia/Jerusalem', 'הפסקת צהריים');

  -- Where each student stands on the curriculum.
  insert into public.student_skills (student_id, skill_id, level)
  select s_noa, id, case when sort >= 140 then 2 else 3 end from public.skills where instructor_id = dana;
  insert into public.student_skills (student_id, skill_id, level)
  select s_omer, id, case when sort <= 20 then 2 when sort <= 40 then 1 else 0 end from public.skills where instructor_id = dana;
  insert into public.student_skills (student_id, skill_id, level)
  select s_itai, id, case when sort <= 50 then 3 when sort <= 90 then 2 when sort <= 110 then 1 else 0 end from public.skills where instructor_id = dana;

  -- Money. Noa is settled, Omer owes, Itai paid for a block of fifteen up front.
  insert into public.transactions (instructor_id, student_id, kind, amount, method, title, occurred_on) values
    (dana, s_noa,  'payment', 1800, 'bit',      '10 שיעורים', today - 80),
    (dana, s_noa,  'payment', 1800, 'bit',      '10 שיעורים', today - 45),
    (dana, s_noa,  'payment', 1440, 'transfer', '8 שיעורים',  today - 12),
    (dana, s_omer, 'payment', 360,  'cash',     null,         today - 13),
    (dana, s_itai, 'payment', 2550, 'transfer', 'חבילת 15 שיעורים', today - 44),
    (dana, s_itai, 'discount', 100, null,       'הנחת חבילה', today - 44),
    (dana, s_roni, 'payment', 2330, 'card',     null,         today - 31);
end $$;

-- ===== Every licence class, a school, documents, theory (2026-11-27) =====
-- Avi teaches motorcycles in Dana's school; Gal already holds A2 and is going for A1, so his
-- minimum is 8 lessons. Dana shares the Kia with the school; Avi has it tomorrow afternoon.
do $$
declare
  dana uuid := '00000000-0000-4000-8000-000000000010';
  avi  uuid := '00000000-0000-4000-8000-000000000011';
  gal  uuid := '00000000-0000-4000-8000-000000000023';
  s_noa  uuid := '00000000-0000-4000-8000-000000000120';
  s_omer uuid := '00000000-0000-4000-8000-000000000121';
  s_roni uuid := '00000000-0000-4000-8000-000000000124';
  s_gal  uuid := '00000000-0000-4000-8000-000000000125';
  s_shir uuid := '00000000-0000-4000-8000-000000000126';
  v_kia  uuid := '00000000-0000-4000-8000-000000000202';
  v_mt   uuid := '00000000-0000-4000-8000-000000000204';
  school uuid := '00000000-0000-4000-8000-000000000301';
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  v_body text;
  n int;
begin
  perform pg_temp.mk_user(avi, 'avi@hege.test', 'אבי גולן', '+972526667777');
  perform pg_temp.mk_user(gal, 'gal@hege.test', 'גל שושן', '+972547778888');
  update public.profiles set role = 'instructor' where id = avi;
  update public.profiles set role = 'student' where id = gal;
  insert into public.instructors (id, business_name, lesson_minutes, min_notice_hours, max_days_ahead, cancel_notice_hours, target_lessons, lesson_price, test_price)
  values (avi, 'אבי גולן · אופנועים', 40, 2, 21, 24, 28, 210, 380);
  insert into public.instructor_availability (instructor_id, weekday, start_time, end_time)
  select avi, d, '07:00', '19:00' from generate_series(0, 4) d;

  insert into public.schools (id, name, owner_id) values (school, 'בית הספר לנהיגה לוי', dana);
  insert into public.school_members (school_id, instructor_id, role) values (school, dana, 'owner'), (school, avi, 'instructor');
  insert into public.school_invites (token, school_id, created_by) values ('demo-school-invite', school, dana);
  update public.vehicles set school_id = school where id = v_kia;

  insert into public.vehicles (id, instructor_id, name, plate, kind, licence_category, transmission, annual_test_until, insurance_until, licence_until, odometer_km)
  values (v_mt, avi, 'ימאהה MT-03', '6677889', 'motorcycle', 'A1', 'manual', today + 180, today + 90, today + 180, 21400);

  insert into public.students (id, instructor_id, profile_id, full_name, phone, birth_date, licence_category, transmission, status, default_vehicle_id, created_at) values
    (s_gal,  avi, gal,  'גל שושן',    '+972547778888', today - 7600, 'A1', 'manual', 'active', v_mt, now() - interval '20 days'),
    (s_shir, avi, null, 'שירן אלון',  '+972548889999', today - 6300, 'B',  'manual', 'active', v_kia, now() - interval '10 days');
  insert into public.student_licences (student_id, category, obtained_on) values
    (s_gal, 'A2', today - 730),
    (s_roni, 'B', today - 30);
  insert into public.student_licensing (student_id, green_form_at, eye_test_at, theory_passed_at) values (s_gal, today - 25, today - 25, null);

  for n in 1 .. 3 loop
    perform pg_temp.mk_lesson(avi, s_gal, -(4 * n), '17:00', 40, 'lesson', v_mt, 210, avi);
  end loop;
  perform pg_temp.mk_lesson(avi, s_gal, 1, '17:00', 40, 'lesson', v_mt, 210, avi);
  perform pg_temp.mk_lesson(avi, s_shir, 1, '15:00', 40, 'lesson', v_kia, 210, avi);

  -- Noa signed the service agreement; Omer has a health declaration waiting.
  v_body := 'הסכם שירות ומחירון' || chr(10) || 'בין דנה לוי · לימוד נהיגה לבין נועה כהן.' || chr(10) ||
            'מחיר שיעור: 180 ₪. ביטול עד 24 שעות לפני השיעור ללא חיוב.';
  insert into public.sign_requests (instructor_id, student_id, template, title, body, body_sha256, created_at, signed_at, signer_name, signature, signer_agent)
  values (dana, s_noa, 'service', 'הסכם שירות ומחירון', v_body, encode(extensions.digest(convert_to(v_body, 'UTF8'), 'sha256'), 'hex'),
          now() - interval '90 days', now() - interval '89 days', 'נועה כהן', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWgAAAB4CAYAAADfRGj6AAAE10lEQVR42u3dS2/bOhAGUMvIruim//83ZhNk3a4CFEFs6zEkZ8hzNhcXRRLJoj6N+dLtBgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABU9ev3n7/P/p/zNh8BEBnQXz4/3uXLRXcfARAdzghoQHgLaECwvTpOXRoCGpYI5+//9bAR0MDAIKs0G+JR9ayKFtCwVJeGKlpAT1N1gPY7tu9ZFX1bdx703gatkVC1HX9+vG8//XuWNr1ncDDz8QvoZF+RNAyqBHP2WRJHjklIX/e2Qr/V/79LA6FCOD/6+Urt99E3AYpX0Hsu6qOGeuVnIVswZ6qizxyLKnqygL5aZRwJaw2FClVzlnZ79mFhQcskAd2qMUaGPowuNEa02SvHoIq+1Z9m1/Iifn68b1e6REBBYJB+yQq691aFtkakWjCPrkAjKnhVdLEKetQk/UfVtEqarFXzDEEmjAtV0FkG71TTVOnOGFWBRvZ/q6KLL/V+1ldsCS4r9zXPWkVXvc96Hfd95dfjHJ2DCq8e4D2LjNbts8XskRkeND23gr1nmKkx8qJlqdpRNa/aj1vpBQW9j/XuIlxfmYiqOcvikQpvS6n4oHn0ObfOh22Gec4rHyvrzWvusXCl9eBglUAfPaHhTeCBBSc95j1XG7fKcP3vwnnu0WbiK7ds7Tdb2+x1PC3/TpaH82ae8c08acptVduqmyN6z41qC2GyfWvaVM9COvKzmvFzyXhevTYWO7oh/9F7Ze95HA3/6G6ZUdd/E843fegNKs1Zw3q2vuKW4Xx2O9LoNQpXf9fIdrwJNCFdZYMgn3/bNnn2XYOjtlSNCOnsA8GbLgEhnSVEr/RhRu97UXWc5OxxP/s9PR6WUffWkWq4wiydTYh5+Ix6u3rLQaUzFdz3d+hVuK6tgu3rd/T8+p9h7nW2a34Xzpba9nxQfa3I672PxJmfqbBpVquBwT3nPnIecostHDLe35uAdp6R4fzss2nRfxnx9bt6f/fVyjNywC3j9MHK13cTWs43+px7TImKHPBpNfBVoS1mO/cW91WmB9CwLg67wpkxMLrNvHr35E/ncOS8snZ3zLSLXvTfOnrNsnVrbRYsqKKjzzPDvNK91fSrr9RVrnGLucSZduiL7LZp2eU23UtjhfSc55dlxktEd0uV2TuRC01Gn1urbpuz346mW0kopNee991jS8xeUwKr7Gq353pV2qHvaBuKCNlsQS2ghXTz+bVZPoerN1+FcDu74KR6t030uWWZ+SGghbTFRoGzHjJ2Dcw+hbDlg2d0P7WAFm4GPhvMHa7QpVMxoPcO8rVc4SighbTjLrCNaKVZEJVXxz5a6TjTYhoBLeyE8yKvx5o9oDOdT+sxFjfg4qFnA6h5QvrV3880s2aWbys3g4RC2ktRBfVsb8vWVgW0kNbgp9krO3q5+Qyzi1Zop27ExUJaMK/xxu3RA2nefSmghbRwFtJBL2VFQDPohhHM8wV2yxeyIqDdoJ1uGuG89hQyAS2gSTi9TTDz0/sWXXsBzeAQFc4goEk2HUswg4Cm2Ei/cAYBTbKgFswgoEkY1sIZBDQWmQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwB7/AB6zCiFMDlmWAAAAAElFTkSuQmCC', 'seed');
  v_body := 'הצהרת בריאות' || chr(10) || 'אני, עומר פרץ, מצהיר כי מצבי הבריאותי מאפשר לי ללמוד נהיגה, וכי אדווח למורה על כל שינוי.';
  insert into public.sign_requests (instructor_id, student_id, template, title, body, body_sha256, created_at)
  values (dana, s_omer, 'health', 'הצהרת בריאות', v_body, encode(extensions.digest(convert_to(v_body, 'UTF8'), 'sha256'), 'hex'), now() - interval '2 days');

  -- Theory practice on the official bank.
  insert into public.theory_attempts (student_id, category, total, correct, exam, seconds, created_at) values
    (s_omer, 'B', 30, 19, true, 2100, now() - interval '6 days'),
    (s_omer, 'B', 10, 8,  false, 400, now() - interval '3 days'),
    (s_omer, 'B', 30, 24, true, 1900, now() - interval '1 day'),
    (s_gal,  'A', 30, 27, true, 1500, now() - interval '2 days');
end $$;

-- ===== Student profile (2026-11-27) =====
-- Itai speaks Russian with Dana, Gal French with Avi; Noa drives with glasses.
update public.students set spoken_language = 'ru' where id = '00000000-0000-4000-8000-000000000123';
update public.students set spoken_language = 'fr' where id = '00000000-0000-4000-8000-000000000125';
update public.students set restrictions = array['glasses'], restrictions_note = 'משקפיים לנהיגה, כתוב ברישיון'
 where id = '00000000-0000-4000-8000-000000000120';

-- ===== Pilot (2026-11-27): Dana's public join page and one waiting request =====
insert into public.instructor_pages (instructor_id, slug, headline, area, about, show_price)
values ('00000000-0000-4000-8000-000000000010', 'dana-levi', 'לימוד נהיגה ברכב פרטי ואופנוע', 'רעננה, כפר סבא, הוד השרון',
        'מלמדת 12 שנה. שיעורים בבוקר ובערב, איסוף מהבית או מבית הספר.', true);
insert into public.join_requests (instructor_id, full_name, phone, licence_category, message, created_at)
values ('00000000-0000-4000-8000-000000000010', 'תמר אביב', '+972549990000', 'B', 'מתחילה מאפס, אפשר שיעורים אחרי 16:00?', now() - interval '3 hours');

-- Seed accounts have accepted the current terms, so the consent banner stays out of demos and tests.
update public.profiles set terms_version = '2026-11-27', terms_accepted_at = now();

-- ===== Team (2026-11-27): Avi is Dana's employee; Dana runs his diary from the team switch =====
update public.school_members set role = 'employee' where instructor_id = '00000000-0000-4000-8000-000000000011';
insert into public.school_invites (token, school_id, created_by, role)
values ('demo-employee-invite', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000010', 'employee');
update public.instructors set auto_reminder_hours = 24 where id = '00000000-0000-4000-8000-000000000010';
