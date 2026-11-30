-- Official check against the Ministry of Transport's public registry of driving schools
-- (data.gov.il, resource 3f06e2f2-e2ad-41ac-9665-37d0625537f2: school code, name, manager, permit,
-- vehicle classes). There is no public registry of individual instructors, so an instructor links
-- the licensed school they teach under; when their name matches the school's listed manager the
-- link is "verified", otherwise it is "linked". Written only by the verify-school edge function
-- (service role), which reads the registry itself: the browser cannot claim a status.
create table public.instructor_registry (
  instructor_id uuid primary key references public.instructors (id) on delete cascade,
  school_code int not null,
  school_name text not null,
  manager text,
  region text,
  permit_code int,
  classes text[] not null default '{}',
  status text not null check (status in ('linked', 'verified')),
  checked_at timestamptz not null default now()
);
alter table public.instructor_registry enable row level security;
create policy "instructor_registry: own read" on public.instructor_registry for select to authenticated
  using (instructor_id = (select auth.uid()));
create policy "instructor_registry: own delete" on public.instructor_registry for delete to authenticated
  using (instructor_id = (select auth.uid()));
revoke all on public.instructor_registry from anon, authenticated;
grant select, delete on public.instructor_registry to authenticated;

-- The public page shows the registered school and whether the instructor runs it.
create or replace function public.public_instructor_page(p_slug text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', pg.slug, 'name', p.full_name, 'business_name', i.business_name, 'headline', pg.headline,
    'area', pg.area, 'about', pg.about,
    'price', case when pg.show_price then i.lesson_price end,
    'lesson_minutes', i.lesson_minutes,
    'categories', coalesce((select jsonb_agg(distinct v.licence_category) from public.vehicles v
                            where v.instructor_id = i.id and v.active and not v.is_demo), '[]'::jsonb),
    'registry', (select jsonb_build_object('school', r.school_name, 'code', r.school_code, 'status', r.status)
                 from public.instructor_registry r where r.instructor_id = i.id)
  )
  from public.instructor_pages pg
  join public.instructors i on i.id = pg.instructor_id
  join public.profiles p on p.id = i.id
  where pg.slug = lower(p_slug) and pg.enabled;
$$;
