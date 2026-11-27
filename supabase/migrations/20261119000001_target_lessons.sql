-- The licence test in Israel needs a minimum number of practical lessons (28 today,
-- a cut to 22 for automatic cars has been proposed). The instructor sets the target;
-- the student sees progress toward it.
alter table public.instructors
  add column target_lessons int not null default 28 check (target_lessons between 1 and 100);
