-- The student's profile (spoken language, restrictions, photo) and messages between a student
-- and their instructor.
--
-- * spoken_language: the language the student speaks with the instructor (ISO 639-1). Null means
--   Hebrew. It drives the "translate" button on the student's side; nothing is translated here.
-- * restrictions: a fixed set the instructor ticks, plus a short free note. Instructor and the
--   student themselves only (the existing students RLS already limits reads to those two).
-- * photo_path: <instructor_id>/<student_id>.<ext> in the private `avatars` bucket.
-- * Students still cannot UPDATE their row. They change their language and photo through
--   update_my_profile, which touches those two columns and nothing else.
-- * messages: one thread per student, between that student and their instructor. The sender is
--   always the signed-in user; each message notifies the other side (kind `message`).

alter table public.students
  add column spoken_language text check (spoken_language is null or spoken_language ~ '^[a-z]{2}$'),
  add column restrictions text[] not null default '{}'
    check (restrictions <@ array['automatic_only', 'glasses', 'hearing', 'medical', 'anxiety', 'mobility', 'pregnancy', 'other']::text[]),
  add column restrictions_note text check (restrictions_note is null or char_length(restrictions_note) <= 500),
  add column photo_path text
    check (photo_path is null or photo_path ~ ('^' || instructor_id::text || '/' || id::text || '\.(jpg|png|webp)$'));

-- The student sets their own language and photo. Hebrew is stored as null.
create function public.update_my_profile(p_spoken_language text, p_photo_path text)
returns public.students
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
  v_lang text := nullif(lower(btrim(coalesce(p_spoken_language, ''))), '');
begin
  s := private.my_student();
  if s.id is null then raise exception 'hege:forbidden'; end if;
  if v_lang = 'he' then v_lang := null; end if;
  if v_lang is not null and v_lang !~ '^[a-z]{2}$' then raise exception 'hege:invalid_language'; end if;
  if p_photo_path is not null and p_photo_path !~ ('^' || s.instructor_id::text || '/' || s.id::text || '\.(jpg|png|webp)$') then
    raise exception 'hege:forbidden';
  end if;
  update public.students set spoken_language = v_lang, photo_path = p_photo_path where id = s.id returning * into s;
  return s;
end $$;
grant execute on function public.update_my_profile(text, text) to authenticated;

-- ================================================================ avatars

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- <instructor_id>/<student_id>.<ext>: the instructor reads and writes their students' photos;
-- the student reads and writes their own.
create policy "avatars: instructor" on storage.objects
  for all to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = auth.uid()::text
         and split_part(storage.filename(name), '.', 1) in (select id::text from public.students where instructor_id = auth.uid()))
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = auth.uid()::text
              and split_part(storage.filename(name), '.', 1) in (select id::text from public.students where instructor_id = auth.uid()));
create policy "avatars: student own" on storage.objects
  for all to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (private.my_student()).instructor_id::text
         and split_part(storage.filename(name), '.', 1) = (private.my_student()).id::text)
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (private.my_student()).instructor_id::text
              and split_part(storage.filename(name), '.', 1) = (private.my_student()).id::text);

-- ================================================================ messages

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index messages_student_idx on public.messages (student_id, created_at desc);
create index messages_unread_idx on public.messages (student_id) where read_at is null;

alter table public.messages enable row level security;
create policy "messages: instructor reads" on public.messages
  for select to authenticated using (instructor_id = auth.uid());
create policy "messages: student reads own" on public.messages
  for select to authenticated using (student_id = (private.my_student()).id);
create policy "messages: instructor writes" on public.messages
  for insert to authenticated
  with check (sender_id = auth.uid() and instructor_id = auth.uid()
              and student_id in (select id from public.students where instructor_id = auth.uid()));
create policy "messages: student writes" on public.messages
  for insert to authenticated
  with check (sender_id = auth.uid() and student_id = (private.my_student()).id
              and instructor_id = (private.my_student()).instructor_id);
-- No UPDATE or DELETE: a sent message stays. Reading goes through mark_messages_read.
grant select, insert on public.messages to authenticated;
alter publication supabase_realtime add table public.messages;

-- The sender is whoever is signed in, never what the client claims; the thread's instructor is
-- the student's instructor.
create function private.message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.sender_id is distinct from auth.uid() then raise exception 'hege:forbidden'; end if;
  select instructor_id into new.instructor_id from public.students where id = new.student_id;
  if new.instructor_id is null then raise exception 'hege:forbidden'; end if;
  new.read_at := null;
  new.created_at := now();
  return new;
end $$;
create trigger messages_guard before insert on public.messages
  for each row execute function private.message_guard();

-- Tell the other side. The params let each app language word it.
create function private.notify_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.students;
  v_to_student boolean := (new.sender_id = new.instructor_id);
  v_to uuid;
  v_preview text;
begin
  select * into s from public.students where id = new.student_id;
  v_to := case when v_to_student then s.profile_id else new.instructor_id end;
  if v_to is null then return new; end if;
  v_preview := left(regexp_replace(btrim(new.body), '\s+', ' ', 'g'), 140);
  insert into public.notifications (recipient_id, kind, title, body, student_id, params)
  values (v_to, 'message',
          case when v_to_student then 'הודעה חדשה מהמורה' else s.full_name || ' · הודעה חדשה' end,
          v_preview, s.id,
          jsonb_build_object('student_name', s.full_name, 'preview', v_preview, 'to_student', v_to_student));
  return new;
end $$;
create trigger messages_notify after insert on public.messages
  for each row execute function private.notify_message();

-- The reader opened the thread: their incoming messages, and the bell rows about them, are read.
create function public.mark_messages_read(p_student_id uuid)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not exists (select 1 from public.students s where s.id = p_student_id and (s.instructor_id = auth.uid() or s.profile_id = auth.uid())) then
    raise exception 'hege:forbidden';
  end if;
  update public.messages set read_at = now()
   where student_id = p_student_id and sender_id <> auth.uid() and read_at is null;
  get diagnostics n = row_count;
  update public.notifications set read_at = now()
   where recipient_id = auth.uid() and kind = 'message' and student_id = p_student_id and read_at is null;
  return n;
end $$;
grant execute on function public.mark_messages_read(uuid) to authenticated;
