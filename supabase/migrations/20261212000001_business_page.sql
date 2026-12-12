-- The public join page grows into the instructor's business page and digital business card, at
-- vinker.honeybeez.io/<slug> (2026-12-12). Same row (instructor_pages), more of it: a look
-- (template), a portrait and a cover, services with prices, languages, years of experience and
-- contact links. Images live in a PUBLIC bucket `pages`, one folder per instructor, because the
-- page is public; nothing private ever goes there.
--
-- Also: lessons booked while the instructor's price was 0 carry no charge, so no debt appears.
-- price_unpriced_lessons() gives them the price now (per unit, the test price for tests).

alter table public.instructor_pages
  add column template text not null default 'night' check (template in ('night', 'road', 'sunrise', 'paper')),
  add column photo_path text check (photo_path is null or char_length(photo_path) <= 200),
  add column cover_path text check (cover_path is null or char_length(cover_path) <= 200),
  -- Opt-in: pages made before this one never showed a phone, and must not start to on their own.
  add column show_phone boolean not null default false,
  add column whatsapp boolean not null default false,
  add column email text check (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column website text check (website is null or (char_length(website) <= 200 and website ~ '^https://')),
  add column instagram text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  add column facebook text check (facebook is null or (char_length(facebook) <= 200 and facebook ~ '^https://(www\.|m\.)?facebook\.com/')),
  add column tiktok text check (tiktok is null or tiktok ~ '^[A-Za-z0-9._]{1,30}$'),
  add column languages text[] not null default '{he}' check (cardinality(languages) <= 8),
  add column years_experience smallint check (years_experience is null or years_experience between 0 and 60),
  add column services jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array' and jsonb_array_length(services) <= 8),
  add column updated_at timestamptz not null default now();

-- Bounds the public sees: a small services list, language codes only, and images from my own folder.
alter table public.instructor_pages
  add constraint instructor_pages_services_size check (octet_length(services::text) <= 6000),
  add constraint instructor_pages_languages_codes check (cardinality(languages) = 0 or array_to_string(languages, ',') ~ '^[a-z]{2,3}(,[a-z]{2,3})*$'),
  add constraint instructor_pages_images_own check (
    (photo_path is null or photo_path like instructor_id::text || '/%') and (cover_path is null or cover_path like instructor_id::text || '/%'));

-- Addresses the app itself uses can never be a page.
create function private.slug_reserved(p text) returns boolean
language sql immutable set search_path = '' as $$
  select lower(p) = any (array['auth', 'i', 's', 't', 'join', 'school', 'reset', 'privacy', 'terms', 'accessibility',
    'onboarding', 'admin', 'api', 'app', 'assets', 'help', 'login', 'signup', 'settings', 'support', 'winker', 'vinker',
    'www', 'about', 'blog', 'pricing', 'contact', 'static', 'public', 'sw', 'manifest'])
$$;
grant execute on function private.slug_reserved(text) to authenticated;
alter table public.instructor_pages add constraint instructor_pages_slug_not_reserved check (not private.slug_reserved(slug));

create function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select lower(p_slug) ~ '^[a-z0-9][a-z0-9-]{2,39}$' and not private.slug_reserved(p_slug)
     and not exists (select 1 from public.instructor_pages where slug = lower(p_slug) and instructor_id <> auth.uid())
$$;
revoke execute on function public.slug_available(text) from public, anon;
grant execute on function public.slug_available(text) to authenticated;

-- What the public sees. The phone only when the instructor chose to show it; empty fields are
-- left out entirely (a page that shares nothing carries no phone or email key at all).
create or replace function public.public_instructor_page(p_slug text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'slug', pg.slug, 'name', p.full_name, 'business_name', i.business_name, 'headline', pg.headline,
    'area', pg.area, 'about', pg.about,
    'price', case when pg.show_price then i.lesson_price end,
    'lesson_minutes', i.lesson_minutes,
    'categories', coalesce((select jsonb_agg(distinct v.licence_category) from public.vehicles v
                            where v.instructor_id = i.id and v.active and not v.is_demo), '[]'::jsonb),
    'registry', (select jsonb_build_object('school', r.school_name, 'code', r.school_code, 'status', r.status)
                 from public.instructor_registry r where r.instructor_id = i.id),
    'template', pg.template, 'photo_path', pg.photo_path, 'cover_path', pg.cover_path,
    'phone', case when pg.show_phone or pg.whatsapp then p.phone end,
    'show_phone', pg.show_phone, 'whatsapp', pg.whatsapp,
    'email', pg.email, 'website', pg.website, 'instagram', pg.instagram, 'facebook', pg.facebook, 'tiktok', pg.tiktok,
    'languages', to_jsonb(pg.languages), 'years_experience', pg.years_experience,
    'services', case when pg.show_price then pg.services
                     else (select coalesce(jsonb_agg(s - 'price'), '[]'::jsonb) from jsonb_array_elements(pg.services) s) end
  ))
  from public.instructor_pages pg
  join public.instructors i on i.id = pg.instructor_id
  join public.profiles p on p.id = i.id
  where pg.slug = lower(p_slug) and pg.enabled;
$$;

-- Images: a public bucket, images only, 3 MB, each instructor writes only their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pages', 'pages', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "pages bucket: instructor writes own" on storage.objects for insert to authenticated
  with check (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text and private.is_instructor());
create policy "pages bucket: instructor updates own" on storage.objects for update to authenticated
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "pages bucket: instructor deletes own" on storage.objects for delete to authenticated
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Lessons without a price ----------------------------------------------------------------------
create function public.price_unpriced_lessons() returns int
language plpgsql security definer set search_path = '' as $$
declare
  i public.instructors;
  n int;
begin
  if not private.may('money') then raise exception 'hege:forbidden'; end if;
  select * into i from public.instructors where id = private.acting_instructor();
  if not found then raise exception 'hege:forbidden'; end if;
  if coalesce(i.lesson_price, 0) <= 0 then raise exception 'hege:no_price'; end if;
  update public.lessons l
     set price = case when l.kind = 'test' then coalesce(i.test_price, 0)
                      else coalesce((select s.lesson_price from public.students s where s.id = l.student_id), i.lesson_price) * greatest(l.units, 1) end
   where l.instructor_id = i.id and l.price = 0 and l.status = 'scheduled' -- a waived no-show stays waived
     and (l.kind <> 'test' or coalesce(i.test_price, 0) > 0);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.price_unpriced_lessons() from public, anon;
grant execute on function public.price_unpriced_lessons() to authenticated;

create function public.unpriced_lessons_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.lessons
  where instructor_id = private.acting_instructor() and price = 0 and status = 'scheduled' and kind <> 'test'
$$;
revoke execute on function public.unpriced_lessons_count() from public, anon;
grant execute on function public.unpriced_lessons_count() to authenticated;
