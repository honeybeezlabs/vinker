-- Three daily time-savers (2026-12-11).
--
-- 1. Lesson wrap-up: everything an instructor records after a lesson, in one call: attended or not,
--    the summary (which notifies the student through the existing trigger), skill levels, and the
--    payment taken in the car. `wrapped_at` marks it done, so Today can list what is still open.
-- 2. "A slot opened": a student can ask for an earlier lesson. When a future lesson is cancelled or
--    moved away, the instructor's waiting students hear about the freed time at once, with a link
--    that opens booking on that day. First to book gets it; the booking rules still decide.
-- 3. "On my way": before a lesson the student taps on my way / 5 min late / 10 min late / here.
--    The lesson carries the latest status (the instructor sees it on the next-lesson card) and the
--    instructor gets a message in their own language.

-- 1 -------------------------------------------------------------------------------------------
alter table public.lessons add column wrapped_at timestamptz;

create function public.wrap_up_lesson(
  p_lesson_id uuid,
  p_attended boolean,
  p_summary text default null,
  p_skills jsonb default '[]'::jsonb,
  p_payment numeric default null,
  p_method text default null
) returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  l public.lessons;
  s jsonb;
begin
  select * into l from public.lessons where id = p_lesson_id and instructor_id = private.acting_instructor();
  if not found then raise exception 'hege:forbidden'; end if;
  if l.status = 'cancelled' then raise exception 'hege:invalid_status'; end if;
  if l.starts_at > now() then raise exception 'hege:not_yet'; end if;
  if jsonb_typeof(coalesce(p_skills, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_skills, '[]'::jsonb)) > 40 then
    raise exception 'hege:invalid_skills';
  end if;

  -- Attendance and summary go through edit_lesson, so its rules and notifications apply unchanged.
  perform public.edit_lesson(p_lesson_id, jsonb_strip_nulls(jsonb_build_object(
    'status', case when p_attended then 'scheduled' else 'no_show' end,
    'summary', nullif(btrim(coalesce(p_summary, '')), ''))));

  for s in select * from jsonb_array_elements(coalesce(p_skills, '[]'::jsonb)) loop
    insert into public.student_skills (student_id, skill_id, level)
    select l.student_id, sk.id, least(3, greatest(0, (s ->> 'level')::int))
    from public.skills sk where sk.id = (s ->> 'skill_id')::uuid and sk.instructor_id = l.instructor_id
    on conflict (student_id, skill_id) do update set level = excluded.level, updated_at = now();
  end loop;

  if coalesce(p_payment, 0) > 0 then
    if not private.may('money') then raise exception 'hege:forbidden'; end if;
    insert into public.transactions (instructor_id, student_id, kind, amount, method)
    values (l.instructor_id, l.student_id, 'payment', round(p_payment, 2), coalesce(nullif(p_method, ''), 'cash'));
  end if;

  update public.lessons set wrapped_at = now() where id = p_lesson_id returning * into l;
  return l;
end $$;
revoke execute on function public.wrap_up_lesson(uuid, boolean, text, jsonb, numeric, text) from public, anon;
grant execute on function public.wrap_up_lesson(uuid, boolean, text, jsonb, numeric, text) to authenticated;

-- 2 -------------------------------------------------------------------------------------------
alter table public.students add column wants_earlier boolean not null default false;

create function public.set_wants_earlier(p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v uuid := (private.my_student()).id;
begin
  if v is null then raise exception 'hege:forbidden'; end if;
  update public.students set wants_earlier = coalesce(p_on, false) where id = v;
  return coalesce(p_on, false);
end $$;
revoke execute on function public.set_wants_earlier(boolean) from public, anon;
grant execute on function public.set_wants_earlier(boolean) to authenticated;

-- A freed future slot reaches up to 15 waiting students of the same instructor (never the one who
-- freed it), once per slot. Only when there is still time to book it under the instructor's notice.
create function private.announce_freed_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  i public.instructors;
begin
  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    v_start := old.starts_at; v_end := old.ends_at;
  elsif tg_op = 'UPDATE' and new.starts_at is distinct from old.starts_at and old.status = 'scheduled' then
    v_start := old.starts_at; v_end := old.ends_at;
  else
    return new;
  end if;
  select * into i from public.instructors where id = old.instructor_id;
  if v_start < now() + make_interval(hours => coalesce(i.min_notice_hours, 0)) then return new; end if;

  insert into public.notifications (recipient_id, kind, title, body, student_id, params)
  select s.profile_id, 'slot_opened', 'התפנה שיעור', '', s.id,
         jsonb_build_object('starts_at', v_start, 'ends_at', v_end, 'instructor_id', old.instructor_id)
  from public.students s
  where s.instructor_id = old.instructor_id and s.wants_earlier and s.status = 'active'
    and s.profile_id is not null and s.id <> old.student_id
    and not exists (select 1 from public.notifications n
                    where n.recipient_id = s.profile_id and n.kind = 'slot_opened' and n.params ->> 'starts_at' = to_jsonb(v_start) #>> '{}')
  order by s.created_at
  limit 15;
  return new;
end $$;
revoke execute on function private.announce_freed_slot() from public;

create trigger lessons_announce_freed_slot after update of status, starts_at on public.lessons
  for each row execute function private.announce_freed_slot();

-- 3 -------------------------------------------------------------------------------------------
alter table public.lessons add column student_status text check (student_status in ('on_way', 'late5', 'late10', 'arrived')),
  add column student_status_at timestamptz;

create function public.lesson_eta(p_lesson_id uuid, p_status text) returns public.lessons
language plpgsql security definer set search_path = '' as $$
declare
  l public.lessons;
  me public.students := private.my_student();
  v_locale text;
  v_body text;
begin
  if p_status not in ('on_way', 'late5', 'late10', 'arrived') then raise exception 'hege:invalid_status'; end if;
  select * into l from public.lessons where id = p_lesson_id and student_id = me.id and status = 'scheduled';
  if not found then raise exception 'hege:forbidden'; end if;
  -- From two hours before the lesson until it ends.
  if now() < l.starts_at - interval '2 hours' or now() > l.ends_at then raise exception 'hege:not_now'; end if;

  update public.lessons set student_status = p_status, student_status_at = now() where id = l.id returning * into l;

  select coalesce(locale, 'he') into v_locale from public.profiles where id = l.instructor_id;
  v_body := case v_locale
    when 'ar' then case p_status when 'on_way' then 'أنا في الطريق' when 'late5' then 'سأتأخر 5 دقائق' when 'late10' then 'سأتأخر 10 دقائق' else 'وصلت إلى نقطة الالتقاء' end
    when 'ru' then case p_status when 'on_way' then 'Я в пути' when 'late5' then 'Опоздаю на 5 минут' when 'late10' then 'Опоздаю на 10 минут' else 'Я на месте встречи' end
    else case p_status when 'on_way' then 'אני בדרך' when 'late5' then 'אני מאחר/ת ב־5 דקות' when 'late10' then 'אני מאחר/ת ב־10 דקות' else 'הגעתי לנקודת האיסוף' end
  end;
  insert into public.messages (instructor_id, student_id, sender_id, body)
  values (l.instructor_id, l.student_id, auth.uid(), v_body);
  return l;
end $$;
revoke execute on function public.lesson_eta(uuid, text) from public, anon;
grant execute on function public.lesson_eta(uuid, text) to authenticated;
