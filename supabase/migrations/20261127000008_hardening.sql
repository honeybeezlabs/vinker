-- Hardening before real data (findings of supabase/tests/security.test.sql, section 7).

-- HOLE 1: Postgres grants EXECUTE on every new function to PUBLIC, and the MVP migration's
-- `alter default privileges in schema public revoke ... from public` cannot remove that global
-- default. Today every definer function guards itself, but one missed guard would be open to the
-- internet. Take PUBLIC's grant away, keep signed-in users exactly where they are, and give the
-- anonymous role only the four functions a signed-out visitor needs.
revoke execute on all functions in schema public from public;
revoke execute on all functions in schema public from anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.claim_outbox(int) from authenticated;  -- service role only
grant execute on function
  public.invitation_preview(text),
  public.school_invite_preview(text),
  public.public_instructor_page(text),
  public.request_to_join(text, text, text, text, text)
to anon;
-- New functions still get PUBLIC's grant by default (a global default changes test helpers too).
-- supabase/tests/security.test.sql fails when anon can execute anything beyond the four above,
-- so a new function must revoke it in its own migration.

-- HOLE 2: students.profile_id is the link between a student row and a person's account. Only
-- accept_invitation may set it; the instructor's table grants must not reach it.
revoke insert, update on public.students from authenticated;
grant insert (id, instructor_id, full_name, phone, email, id_number, birth_date, address, pickup_location, licence_category,
  transmission, status, default_vehicle_id, lesson_price, target_lessons, can_book, spoken_language, restrictions,
  restrictions_note, photo_path, is_demo, created_at)
  on public.students to authenticated;
grant update (full_name, phone, email, id_number, birth_date, address, pickup_location, licence_category, transmission,
  status, default_vehicle_id, lesson_price, target_lessons, can_book, spoken_language, restrictions, restrictions_note,
  photo_path, is_demo)
  on public.students to authenticated;

-- Join requests: the instructor may change the status only (the earlier column grant had no
-- effect next to Supabase's table-wide default grant). Realtime, so a new request shows up live.
revoke update on public.join_requests from authenticated;
grant update (status) on public.join_requests to authenticated;
alter publication supabase_realtime add table public.join_requests;

-- Anonymous visitors use definer functions only; they need no table rights at all.
revoke all on all tables in schema public from anon;

-- request_to_join: clean errors for bad input instead of a raw constraint failure.
create or replace function public.request_to_join(p_slug text, p_full_name text, p_phone text, p_category text default 'B', p_message text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_instructor uuid;
begin
  select instructor_id into v_instructor from public.instructor_pages where slug = lower(p_slug) and enabled;
  if v_instructor is null then raise exception 'hege:not_found'; end if;
  if char_length(trim(coalesce(p_full_name, ''))) not between 2 and 120 then raise exception 'hege:name_required'; end if;
  if coalesce(p_phone, '') !~ '^\+972[0-9]{8,9}$' then raise exception 'hege:invalid_phone'; end if;
  if p_category not in ('B', 'A', 'A1', 'A2', 'C1', 'C', 'CE', 'D', 'D1', 'D2', 'D3', '1') then raise exception 'hege:invalid_category'; end if;
  if (select count(*) from public.join_requests where instructor_id = v_instructor and phone = p_phone and created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.join_requests where instructor_id = v_instructor and created_at > now() - interval '1 day') >= 30 then
    raise exception 'hege:rate_limited';
  end if;
  insert into public.join_requests (instructor_id, full_name, phone, licence_category, message)
  values (v_instructor, trim(p_full_name), p_phone, p_category, nullif(trim(left(p_message, 500)), ''));
  insert into public.notifications (recipient_id, kind, title, body, params)
  values (v_instructor, 'join_request', trim(p_full_name) || ' · בקשת הצטרפות', p_category,
          jsonb_build_object('student_name', trim(p_full_name), 'category', p_category));
end $$;

-- accept_invitation: a GENERAL invite link (no student on it) is shared with many students, so it
-- must not be used up by the first one, and it should attach to the student the instructor
-- already added (by phone, e.g. after an import) instead of creating a duplicate.
create or replace function public.accept_invitation(p_token text)
returns public.students
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invitations;
  me public.profiles;
  s public.students;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  if private.is_instructor() then raise exception 'hege:already_instructor'; end if;

  select * into inv from public.invitations where token = p_token for update;
  if not found or inv.expires_at <= now() or (inv.student_id is not null and inv.accepted_at is not null) then
    raise exception 'hege:invalid_invitation';
  end if;

  select * into me from public.profiles where id = auth.uid();
  s := private.my_student();
  if s.id is not null then
    if s.instructor_id = inv.instructor_id then return s; end if;
    raise exception 'hege:already_student';
  end if;

  if inv.student_id is not null then
    update public.students
       set profile_id = auth.uid(),
           full_name = case when me.full_name <> '' then me.full_name else full_name end,
           phone = coalesce(me.phone, phone)
     where id = inv.student_id
     returning * into s;
  else
    if me.phone is not null then
      update public.students
         set profile_id = auth.uid(),
             full_name = case when me.full_name <> '' then me.full_name else full_name end
       where id = (select id from public.students
                   where instructor_id = inv.instructor_id and profile_id is null and phone = me.phone
                   order by created_at limit 1)
       returning * into s;
    end if;
    if s.id is null then
      insert into public.students (instructor_id, profile_id, full_name, phone)
      values (inv.instructor_id, auth.uid(), coalesce(nullif(me.full_name, ''), 'תלמיד/ה'), me.phone)
      returning * into s;
    end if;
  end if;

  update public.profiles set role = 'student' where id = auth.uid();
  if inv.student_id is not null then
    update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  end if;
  return s;
end $$;
revoke execute on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;
revoke execute on function public.request_to_join(text, text, text, text, text) from public;
grant execute on function public.request_to_join(text, text, text, text, text) to anon, authenticated;
