-- Security and load pass (2026-12-01).
--
-- 1. A person may edit only their own harmless profile fields. Until now the signed-in role could
--    update every column of its own profile row, `role` included (a student could make themselves
--    an instructor). Role changes stay with the SECURITY DEFINER functions that check the rules.
-- 2. Write throttles: one account cannot flood the tables whose rows reach someone else (messages,
--    documents, signature requests, feedback) or cost money later (push subscriptions).
-- 3. Load: row-level policies evaluate auth.uid() / my_student() once per query, not once per row,
--    and every foreign key has an index (Supabase advisors: auth_rls_initplan, unindexed_foreign_keys).
-- 4. Documents storage: a per-account cap on stored files and uploads per hour.
-- 5. Supabase's event-trigger helper is not callable over the API.

-- 1 -------------------------------------------------------------------------------------------
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, locale, notify_push, notify_sms, tour_seen_at) on public.profiles to authenticated;

-- 2 -------------------------------------------------------------------------------------------
-- tg_argv: owner column, max rows per minute, max rows per day. Server work (cron, service role,
-- seeds) has no auth.uid() and is never throttled.
create function private.throttle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_who uuid := auth.uid();
  n int;
begin
  if v_who is null then return new; end if;
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 minute''',
                 tg_table_schema, tg_table_name, tg_argv[0]) into n using v_who;
  if n >= tg_argv[1]::int then raise exception 'hege:too_fast'; end if;
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 day''',
                 tg_table_schema, tg_table_name, tg_argv[0]) into n using v_who;
  if n >= tg_argv[2]::int then raise exception 'hege:rate_limited'; end if;
  return new;
end $$;
revoke execute on function private.throttle() from public;

create index if not exists messages_sender_created_idx on public.messages (sender_id, created_at);
create index if not exists documents_uploader_created_idx on public.documents (uploaded_by, created_at);
create index if not exists sign_requests_instructor_created_idx on public.sign_requests (instructor_id, created_at);
create index if not exists feedback_profile_created_idx on public.feedback (profile_id, created_at);
create index if not exists push_subscriptions_profile_created_idx on public.push_subscriptions (profile_id, created_at);

create trigger messages_throttle before insert on public.messages
  for each row execute function private.throttle('sender_id', '20', '500');
create trigger documents_throttle before insert on public.documents
  for each row execute function private.throttle('uploaded_by', '20', '300');
create trigger sign_requests_throttle before insert on public.sign_requests
  for each row execute function private.throttle('instructor_id', '20', '200');
create trigger feedback_throttle before insert on public.feedback
  for each row execute function private.throttle('profile_id', '5', '30');
create trigger push_subscriptions_throttle before insert on public.push_subscriptions
  for each row execute function private.throttle('profile_id', '10', '50');

-- 3 -------------------------------------------------------------------------------------------
-- Wrap per-row calls in a scalar sub-select so Postgres evaluates them once per statement.
-- Same meaning, rewritten in place; already-wrapped calls are left alone.
create function pg_temp.wrap_rls(t text) returns text language sql immutable as $f$
  select regexp_replace(regexp_replace(regexp_replace(t,
    '(?<!SELECT )auth\.uid\(\)', '( SELECT auth.uid() AS uid)', 'g'),
    '(?<!SELECT )\(private\.my_student\(\)\)\.(\w+)', '( SELECT (private.my_student()).\1 AS \1)', 'g'),
    '(?<!SELECT )private\.my_instructor_id\(\)', '( SELECT private.my_instructor_id() AS my_instructor_id)', 'g')
$f$;

do $$
declare
  p record;
  sql text;
begin
  for p in select * from pg_policies where schemaname = 'public' loop
    sql := null;
    if p.qual is not null and pg_temp.wrap_rls(p.qual) <> p.qual then
      sql := format('alter policy %I on %I.%I using (%s)', p.policyname, p.schemaname, p.tablename, pg_temp.wrap_rls(p.qual));
    end if;
    if p.with_check is not null and pg_temp.wrap_rls(p.with_check) <> p.with_check then
      sql := coalesce(sql, format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename))
             || format(' with check (%s)', pg_temp.wrap_rls(p.with_check));
    end if;
    if sql is not null then execute sql; end if;
  end loop;
end $$;

-- Every foreign key in public gets an index led by its columns, unless one exists already.
do $$
declare
  fk record;
begin
  for fk in
    select c.conrelid::regclass as tbl, c.conname, c.conrelid, c.conkey,
           (select string_agg(quote_ident(a.attname), ', ' order by k.ord)
              from unnest(c.conkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as cols
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey)
  loop
    execute format('create index if not exists %I on %s (%s)', left(fk.conname, 55) || '_idx', fk.tbl, fk.cols);
  end loop;
end $$;

-- 4 -------------------------------------------------------------------------------------------
-- Uploads to the documents bucket: at most 500 stored files and 60 uploads an hour per account.
-- Restrictive, so it narrows the existing upload policies and loosens nothing.
-- Counted by a SECURITY DEFINER function: a policy on storage.objects that read storage.objects
-- itself would recurse.
create function private.document_upload_room(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $f$
  select (select count(*) from storage.objects where bucket_id = 'documents' and owner_id = p_owner::text) < 500
     and (select count(*) from storage.objects where bucket_id = 'documents' and owner_id = p_owner::text
            and created_at > now() - interval '1 hour') < 60
$f$;
revoke execute on function private.document_upload_room(uuid) from public;
grant execute on function private.document_upload_room(uuid) to authenticated;

create policy "documents bucket: upload caps" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'documents' or private.document_upload_room((select auth.uid())));

-- 5 -------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
