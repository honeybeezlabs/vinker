-- When the person finished or skipped the welcome tour. On the profile, not in the browser, so it
-- follows them across devices and can be reset for one person (set it back to null): the tour then
-- starts again on their next visit to the home screen.
alter table public.profiles add column tour_seen_at timestamptz;
