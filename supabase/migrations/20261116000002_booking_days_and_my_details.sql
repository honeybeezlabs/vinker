-- How many bookable slots each day in a range has, so the booking strip can
-- mark empty days and jump to the first free one. Same rules as available_slots.
create or replace function public.available_days(p_from date, p_to date, p_instructor uuid default null)
returns table (day date, slots int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_to < p_from or p_to - p_from > 92 then raise exception 'hege:range_too_large'; end if;
  return query
  select g::date, (select count(*)::int from public.available_slots(g::date, p_instructor))
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g;
end $$;

-- A student (or instructor) edits their own name and phone. The student record the
-- instructor sees is kept in step, since students cannot write that table directly.
create or replace function public.update_my_details(p_full_name text, p_phone text)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
begin
  if auth.uid() is null then raise exception 'hege:forbidden'; end if;
  update public.profiles
     set full_name = left(coalesce(nullif(btrim(p_full_name), ''), full_name), 120),
         phone = nullif(p_phone, '')
   where id = auth.uid()
   returning * into p;
  update public.students set full_name = p.full_name, phone = p.phone where profile_id = auth.uid();
  return p;
end $$;

grant execute on function public.available_days(date, date, uuid) to authenticated;
grant execute on function public.update_my_details(text, text) to authenticated;
