-- The instructor's business number: ח.פ (company) or עוסק מורשה / פטור (sole trader).
--
-- Its own table, not a column on public.instructors: students may read their instructor's row
-- ("instructors: students read rules"), and a sole trader's business number IS their personal ID.
-- Only the instructor reads and writes it (never the school owner acting for them).
--
-- Validation: the Israeli check digit (the same rule as a תעודת זהות; company numbers use it too),
-- stored as nine digits. `verified_at` is set only by the server (service role), for a later check
-- against an official source; changing the number clears it.

create function private.valid_il_id(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p ~ '^[0-9]{9}$' and (
    select sum(case when d > 9 then d - 9 else d end) % 10 = 0
    from (select substr(p, i, 1)::int * (2 - i % 2) as d from generate_series(1, 9) as i) as digits
  )
$$;
revoke execute on function private.valid_il_id(text) from public;
-- The check constraint runs with the writer's rights, so the signed-in role needs it.
grant execute on function private.valid_il_id(text) to authenticated, service_role;

create table public.instructor_business (
  instructor_id uuid primary key references public.instructors (id) on delete cascade,
  business_id text not null check (private.valid_il_id(business_id)),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.instructor_business enable row level security;

create policy "instructor_business: own" on public.instructor_business
  for all to authenticated using (instructor_id = auth.uid()) with check (instructor_id = auth.uid());

revoke all on public.instructor_business from anon, authenticated;
grant select, delete on public.instructor_business to authenticated;
grant insert (instructor_id, business_id) on public.instructor_business to authenticated;
grant update (business_id) on public.instructor_business to authenticated;

-- A new number is an unverified number.
create function private.instructor_business_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.business_id is distinct from old.business_id then new.verified_at := null; end if;
  return new;
end $$;
create trigger instructor_business_touch before update on public.instructor_business
  for each row execute function private.instructor_business_touch();
