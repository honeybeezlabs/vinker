-- Two more business-page looks (2026-12-12): track (racing kerbs, for motorcycle and sport instructors)
-- and city (a skyline at night).
alter table public.instructor_pages drop constraint if exists instructor_pages_template_check;
alter table public.instructor_pages add constraint instructor_pages_template_check
  check (template in ('night', 'road', 'sunrise', 'paper', 'track', 'city'));
