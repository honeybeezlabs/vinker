-- Automatic lesson reminders, in the student's language, X hours before each lesson.
--
-- The instructor picks the lead time (or off). Every 5 minutes pg_cron runs
-- private.send_due_reminders(): each due lesson whose student is in the app gets an in-app
-- message from the instructor (which also rings the bell and, when set up, push/SMS through the
-- outbox). Students who are not in the app yet are reminded by hand on WhatsApp from the app.
-- A lesson is reminded once: reminder_sent_at also records a reminder sent by hand.

alter table public.instructors add column auto_reminder_hours int check (auto_reminder_hours is null or auto_reminder_hours in (1, 2, 3, 6, 12, 24, 48));
alter table public.lessons add column reminder_sent_at timestamptz;

-- The reminder text in the student's language (app language first, then spoken language).
create or replace function private.reminder_text(p_lesson public.lessons) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.students;
  v_lang text;
  v_first text;
  v_day text;
  v_time text := to_char(p_lesson.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI');
  v_date text := to_char(p_lesson.starts_at at time zone 'Asia/Jerusalem', 'DD.MM');
  v_local date := (p_lesson.starts_at at time zone 'Asia/Jerusalem')::date;
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
  v_pickup text := p_lesson.pickup_location;
begin
  select * into s from public.students where id = p_lesson.student_id;
  select coalesce(case when p.locale in ('he', 'ar', 'ru') then p.locale end,
                  case when s.spoken_language in ('ar', 'ru') then s.spoken_language end, 'he')
    into v_lang from public.profiles p where p.id = s.profile_id;
  v_lang := coalesce(v_lang, 'he');
  v_first := split_part(btrim(s.full_name), ' ', 1);
  if v_lang = 'ar' then
    v_day := case when v_local = v_today then 'اليوم' when v_local = v_today + 1 then 'غدًا' else 'في ' || v_date end;
    return 'مرحبًا ' || v_first || '، تذكير: لديك درس ' || v_day || ' الساعة ' || v_time
           || coalesce('، نلتقي في ' || v_pickup, '') || '. إلى اللقاء!';
  elsif v_lang = 'ru' then
    v_day := case when v_local = v_today then 'сегодня' when v_local = v_today + 1 then 'завтра' else v_date end;
    return 'Привет, ' || v_first || '! Напоминаю: урок ' || v_day || ' в ' || v_time
           || coalesce(', встречаемся: ' || v_pickup, '') || '. До встречи!';
  end if;
  v_day := case when v_local = v_today then 'היום' when v_local = v_today + 1 then 'מחר' else 'ב־' || v_date end;
  return 'היי ' || v_first || ', תזכורת: יש לך שיעור ' || v_day || ' בשעה ' || v_time
         || coalesce('. נפגשים ב' || v_pickup, '') || '. נתראה!';
end $$;

create or replace function private.send_due_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  l public.lessons;
  n int := 0;
begin
  for l in
    select ls.* from public.lessons ls
    join public.instructors i on i.id = ls.instructor_id
    join public.students s on s.id = ls.student_id
    where i.auto_reminder_hours is not null
      and ls.status = 'scheduled' and ls.reminder_sent_at is null
      and ls.starts_at > now() and ls.starts_at <= now() + make_interval(hours => i.auto_reminder_hours)
      and s.profile_id is not null and s.status = 'active'
    for update of ls skip locked
  loop
    insert into public.messages (student_id, sender_id, body) values (l.student_id, l.instructor_id, private.reminder_text(l));
    update public.lessons set reminder_sent_at = now() where id = l.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- A reminder sent by hand (in the app or on WhatsApp) counts, so the automatic one is skipped.
create function public.mark_reminder_sent(p_lesson_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.lessons set reminder_sent_at = now()
   where id = p_lesson_id and instructor_id = private.acting_instructor();
  if not found then raise exception 'hege:forbidden'; end if;
end $$;
revoke execute on function public.mark_reminder_sent(uuid) from public, anon;
grant execute on function public.mark_reminder_sent(uuid) to authenticated;

create extension if not exists pg_cron;
select cron.schedule('winker-lesson-reminders', '*/5 * * * *', $$select private.send_due_reminders()$$);

-- Seed-friendly default: off until the instructor turns it on.
