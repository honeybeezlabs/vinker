-- What an employed instructor may do in their own app, set by the school owner per employee.
-- Keys (missing = allowed, so nothing changes until the owner turns something off):
--   money    see and record payments, balances and income
--   students add, import or delete students and send invitations
--   settings change their own rules, prices and working hours
-- Enforced in the database (restrictive policies and the money/students functions), not only in
-- the UI. The owner acting for an employee is never limited by them.
alter table public.school_members add column permissions jsonb not null default '{}'::jsonb
  check (jsonb_typeof(permissions) = 'object');

create function private.may(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce((m.permissions ->> p)::boolean, true)
    from public.school_members m
    where m.instructor_id = (select auth.uid()) and m.role = 'employee'
  ), true)
$$;
revoke execute on function private.may(text) from public;
grant execute on function private.may(text) to authenticated;

-- Money
create policy "transactions: employee may handle money" on public.transactions as restrictive for all to authenticated
  using ((select private.may('money'))) with check ((select private.may('money')));

create or replace function public.accounts()
returns table (student_id uuid, full_name text, status text, charged numeric, paid numeric, balance numeric)
language sql stable security definer set search_path = '' as $$
  select s.id, s.full_name, s.status, a.charged, a.paid, a.balance
  from public.students s cross join lateral private.account(s.id) a
  where s.instructor_id = private.acting_instructor() and private.may('money')
  order by a.balance, s.full_name;
$$;

-- Students
create policy "students: employee may add" on public.students as restrictive for insert to authenticated
  with check ((select private.may('students')));
create policy "students: employee may delete" on public.students as restrictive for delete to authenticated
  using ((select private.may('students')));
create policy "invitations: employee may invite" on public.invitations as restrictive for insert to authenticated
  with check ((select private.may('students')));

-- Settings
create policy "instructors: employee may change rules" on public.instructors as restrictive for update to authenticated
  using ((select private.may('settings'))) with check ((select private.may('settings')));
create policy "availability: employee may change hours" on public.instructor_availability as restrictive for all to authenticated
  using (true) with check ((select private.may('settings')));
create policy "availability: employee may remove hours" on public.instructor_availability as restrictive for delete to authenticated
  using ((select private.may('settings')));

-- The plpgsql functions that read money or create students: a guard right after BEGIN.
do $$
declare
  f record;
  def text;
begin
  for f in select * from (values
    ('public.monthly_report(date)'::regprocedure, 'money'),
    ('public.import_students(jsonb)'::regprocedure, 'students')) as x(fn, perm)
  loop
    def := pg_get_functiondef(f.fn);
    def := regexp_replace(def, '\mbegin\M',
      format('begin%s  if not private.may(%L) then raise exception ''hege:forbidden''; end if;', E'\n', f.perm), 'i');
    execute def;
  end loop;
end $$;

-- The owner sets them (and only for an employee of their own school).
create function public.set_employee_permissions(p_instructor_id uuid, p_permissions jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  if jsonb_typeof(p_permissions) <> 'object'
     or exists (select 1 from jsonb_each(p_permissions) e where e.key not in ('money', 'students', 'settings') or jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'hege:invalid_permissions';
  end if;
  update public.school_members m set permissions = p_permissions
   where m.instructor_id = p_instructor_id and m.role = 'employee'
     and m.school_id in (select id from public.schools where owner_id = auth.uid())
  returning m.permissions into v;
  if v is null then raise exception 'hege:forbidden'; end if;
  insert into public.notifications (recipient_id, kind, title, body, params)
  values (p_instructor_id, 'permissions_changed', 'ההרשאות שלך עודכנו', '', jsonb_build_object('permissions', v));
  return v;
end $$;
revoke execute on function public.set_employee_permissions(uuid, jsonb) from public, anon;
grant execute on function public.set_employee_permissions(uuid, jsonb) to authenticated;

-- What I may do (for the UI); the owner gets every employee's set with my_team_permissions().
create function public.my_permissions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('money', private.may('money'), 'students', private.may('students'), 'settings', private.may('settings'))
$$;
grant execute on function public.my_permissions() to authenticated;

create function public.team_permissions()
returns table (instructor_id uuid, permissions jsonb)
language sql stable security definer set search_path = '' as $$
  select m.instructor_id, m.permissions
  from public.school_members m join public.schools s on s.id = m.school_id
  where s.owner_id = auth.uid() and m.role = 'employee'
$$;
revoke execute on function public.team_permissions() from public, anon;
grant execute on function public.team_permissions() to authenticated;
revoke execute on function public.my_permissions() from public, anon;
