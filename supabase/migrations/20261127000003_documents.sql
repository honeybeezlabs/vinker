-- Documents and remote signatures.
--
-- Privacy decision (ID cards, medical forms): files are encrypted in the browser with a fresh
-- AES-GCM key per file before upload, so the storage bucket only ever holds ciphertext. The key
-- lives in this table, behind row-level security, readable only by the student and their
-- instructor. A leaked bucket or a storage backup exposes nothing on its own.
--
-- Signatures: the instructor sends a document text; the student signs it in the app. The signed
-- row stores the exact text, its SHA-256, the drawn signature, the typed name and when. After
-- signing, nobody can change it.

-- Notifications carry their facts as params, so each app language can word them itself.
alter table public.notifications add column if not exists params jsonb not null default '{}'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 10485760)
on conflict (id) do nothing;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  kind text not null check (kind in ('id_card', 'green_form', 'medical', 'theory', 'licence', 'other')),
  title text not null check (char_length(title) between 1 and 120),
  path text not null unique,          -- <instructor>/<student>/<uuid> in the documents bucket
  mime text not null,
  size int not null check (size between 1 and 10485760),
  key text not null,                  -- base64 AES-256-GCM key, per file
  iv text not null,                   -- base64 12-byte nonce
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index documents_student_idx on public.documents (student_id, created_at desc);

create table public.sign_requests (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.instructors (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  template text not null check (template in ('health', 'service', 'parent', 'cancellation', 'custom')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 20000),
  body_sha256 text not null check (body_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  signed_at timestamptz,
  signer_name text check (signer_name is null or char_length(signer_name) between 2 and 120),
  signature text check (signature is null or (signature like 'data:image/png;base64,%' and char_length(signature) < 400000)),
  signer_agent text check (signer_agent is null or char_length(signer_agent) <= 400)
);
create index sign_requests_student_idx on public.sign_requests (student_id, created_at desc);

alter table public.documents enable row level security;
alter table public.sign_requests enable row level security;

create policy "documents: instructor" on public.documents
  for all to authenticated
  using (instructor_id = auth.uid())
  with check (instructor_id = auth.uid() and student_id in (select id from public.students where instructor_id = auth.uid()));
create policy "documents: student reads own" on public.documents
  for select to authenticated using (student_id = (private.my_student()).id);
create policy "documents: student uploads own" on public.documents
  for insert to authenticated
  with check (student_id = (private.my_student()).id and instructor_id = (private.my_student()).instructor_id and uploaded_by = auth.uid());
create policy "documents: student deletes own uploads" on public.documents
  for delete to authenticated using (student_id = (private.my_student()).id and uploaded_by = auth.uid());
grant select, insert, delete on public.documents to authenticated;

create policy "sign_requests: instructor reads" on public.sign_requests
  for select to authenticated using (instructor_id = auth.uid());
create policy "sign_requests: instructor sends" on public.sign_requests
  for insert to authenticated
  with check (instructor_id = auth.uid() and signed_at is null and signature is null
              and student_id in (select id from public.students where instructor_id = auth.uid()));
create policy "sign_requests: instructor withdraws unsigned" on public.sign_requests
  for delete to authenticated using (instructor_id = auth.uid() and signed_at is null);
create policy "sign_requests: student reads own" on public.sign_requests
  for select to authenticated using (student_id = (private.my_student()).id);
grant select, insert, delete on public.sign_requests to authenticated;

-- The body hash must match the body (computed here, so a client cannot claim another text).
create or replace function private.sign_request_hash() returns trigger
language plpgsql set search_path = '' as $$
begin
  if encode(extensions.digest(convert_to(new.body, 'UTF8'), 'sha256'), 'hex') <> new.body_sha256 then
    raise exception 'hege:hash_mismatch';
  end if;
  return new;
end $$;
create trigger sign_requests_hash before insert on public.sign_requests
  for each row execute function private.sign_request_hash();

-- The student signs. They send back the hash of the text they were shown; it must match.
create function public.sign_document(p_request_id uuid, p_body_sha256 text, p_signer_name text, p_signature text, p_agent text default null)
returns public.sign_requests
language plpgsql security definer set search_path = '' as $$
declare
  r public.sign_requests;
begin
  select * into r from public.sign_requests where id = p_request_id and student_id = (private.my_student()).id for update;
  if not found then raise exception 'hege:forbidden'; end if;
  if r.signed_at is not null then raise exception 'hege:already_signed'; end if;
  if p_body_sha256 <> r.body_sha256 then raise exception 'hege:hash_mismatch'; end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' then raise exception 'hege:signature_required'; end if;
  if char_length(trim(coalesce(p_signer_name, ''))) < 2 then raise exception 'hege:name_required'; end if;

  update public.sign_requests
     set signed_at = now(), signer_name = trim(p_signer_name), signature = p_signature, signer_agent = left(p_agent, 400)
   where id = r.id returning * into r;

  insert into public.notifications (recipient_id, kind, title, body, student_id, params)
  select r.instructor_id, 'document_signed', s.full_name || ' · ' || r.title, 'נחתם', s.id,
         jsonb_build_object('student_name', s.full_name, 'title', r.title)
  from public.students s where s.id = r.student_id;
  return r;
end $$;
grant execute on function public.sign_document(uuid, text, text, text, text) to authenticated;

-- Tell the student a document waits for their signature.
create or replace function private.notify_sign_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_to uuid;
begin
  select profile_id into v_to from public.students where id = new.student_id;
  if v_to is not null then
    insert into public.notifications (recipient_id, kind, title, body, student_id, params)
    values (v_to, 'sign_request', 'מסמך לחתימה', new.title, new.student_id, jsonb_build_object('title', new.title));
  end if;
  return new;
end $$;
create trigger sign_requests_notify after insert on public.sign_requests
  for each row execute function private.notify_sign_request();

-- ================================================================ storage

-- Objects live at <instructor_id>/<student_id>/<uuid>. The instructor owns their folder; a
-- student may read and add files under their own student folder.
create policy "documents bucket: instructor" on storage.objects
  for all to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documents bucket: student reads own" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents'
         and (storage.foldername(name))[1] = (private.my_student()).instructor_id::text
         and (storage.foldername(name))[2] = (private.my_student()).id::text);
create policy "documents bucket: student uploads own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents'
              and (storage.foldername(name))[1] = (private.my_student()).instructor_id::text
              and (storage.foldername(name))[2] = (private.my_student()).id::text);
create policy "documents bucket: student deletes own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and owner_id = auth.uid()::text
         and (storage.foldername(name))[2] = (private.my_student()).id::text);
grant execute on function private.my_student() to authenticated;
