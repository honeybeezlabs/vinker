-- Documents the server cannot read.
--
-- Before: each file had its own AES key stored in `documents.key`, so anyone holding the database
-- and the storage bucket together could decrypt. Now each file key is wrapped (RSA-OAEP) for
-- exactly two public keys: the student's and their instructor's. The private keys are created in
-- the browser and stay on the device. A paper recovery code (128 bits, shown once) unlocks an
-- encrypted copy of the private key, so a new device can pick up where the old one stopped.
-- The server only ever holds: ciphertext, wrapped file keys, public keys, and a private-key
-- backup that is useless without the recovery code.

-- Public keys: readable by the owner, by a student's instructor, and by an instructor's students.
create table public.doc_public_keys (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  public_key jsonb not null check (jsonb_typeof(public_key) = 'object' and public_key ->> 'kty' = 'RSA'),
  created_at timestamptz not null default now()
);
alter table public.doc_public_keys enable row level security;
create policy "doc_public_keys: own" on public.doc_public_keys
  for select to authenticated using (profile_id = auth.uid());
create policy "doc_public_keys: my instructor" on public.doc_public_keys
  for select to authenticated using (profile_id = private.my_instructor_id());
create policy "doc_public_keys: my students" on public.doc_public_keys
  for select to authenticated using (profile_id in (select profile_id from public.students where instructor_id = auth.uid()));
-- Written once through publish_document_keys() and never replaced: a swapped key would silently
-- redirect future files.
grant select on public.doc_public_keys to authenticated;

-- The private key, encrypted with a key derived from the recovery code. Owner only.
create table public.doc_key_backups (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  blob text not null check (char_length(blob) between 100 and 20000),
  created_at timestamptz not null default now()
);
alter table public.doc_key_backups enable row level security;
create policy "doc_key_backups: own read" on public.doc_key_backups
  for select to authenticated using (profile_id = auth.uid());
grant select on public.doc_key_backups to authenticated;

-- Publish my public key and my encrypted private-key backup together, once.
create function public.publish_document_keys(p_public_key jsonb, p_backup text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  if exists (select 1 from public.doc_public_keys where profile_id = auth.uid()) then raise exception 'hege:keys_exist'; end if;
  insert into public.doc_public_keys (profile_id, public_key) values (auth.uid(), p_public_key);
  insert into public.doc_key_backups (profile_id, blob) values (auth.uid(), p_backup);
end $$;
grant execute on function public.publish_document_keys(jsonb, text) to authenticated;

-- Per-file key, wrapped for each party: { "<profile_id>": "<base64 RSA-OAEP ciphertext>" }.
-- `key` (the old server-readable key) stays only for files saved before this change; the
-- instructor's next open re-wraps such a file and clears it.
alter table public.documents add column wrapped_keys jsonb not null default '{}'::jsonb
  check (jsonb_typeof(wrapped_keys) = 'object');
alter table public.documents alter column key drop not null;
alter table public.documents add constraint documents_has_a_key
  check (key is not null or wrapped_keys <> '{}'::jsonb);
-- A file's wrappers may only name its own two parties.
create or replace function private.documents_wrapped_keys_ok() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_student uuid;
  k text;
begin
  select profile_id into v_student from public.students where id = new.student_id;
  for k in select jsonb_object_keys(new.wrapped_keys) loop
    if k::uuid is distinct from new.instructor_id and k::uuid is distinct from v_student then
      raise exception 'hege:forbidden';
    end if;
  end loop;
  return new;
end $$;
create trigger documents_wrapped_keys_check before insert or update of wrapped_keys on public.documents
  for each row execute function private.documents_wrapped_keys_ok();
-- Re-wrapping a legacy file is an update by the instructor (they already have `for all`).
grant update (key, wrapped_keys) on public.documents to authenticated;

-- Who may receive a file for this student, and their public keys. Callable by the student
-- or their instructor only.
create function public.document_recipients(p_student_id uuid)
returns table (instructor_id uuid, instructor_key jsonb, student_profile_id uuid, student_key jsonb)
language sql stable security definer set search_path = '' as $$
  select s.instructor_id, ik.public_key, s.profile_id, sk.public_key
  from public.students s
  left join public.doc_public_keys ik on ik.profile_id = s.instructor_id
  left join public.doc_public_keys sk on sk.profile_id = s.profile_id
  where s.id = p_student_id and (s.instructor_id = auth.uid() or s.profile_id = auth.uid());
$$;
grant execute on function public.document_recipients(uuid) to authenticated;
