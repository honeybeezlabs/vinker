-- Official per-licence rules (minimum lessons, minimum ages), loaded from the Ministry of
-- Transport's open dataset by the next migration. Readiness uses them when neither the
-- student nor (for category B) the instructor set a lesson target of their own.
create table public.licence_rules (
  category text primary key,
  description text,
  min_lessons int,
  lessons_note text,
  min_age_theory numeric(4,1),
  min_age_lessons numeric(4,1),
  min_age_test numeric(4,1),
  min_age_licence numeric(4,1),
  prerequisite text,
  seniority text,
  eyesight text,
  source_updated date
);
alter table public.licence_rules enable row level security;
create policy "licence_rules: everyone reads" on public.licence_rules for select to authenticated using (true);
grant select on public.licence_rules to authenticated;
