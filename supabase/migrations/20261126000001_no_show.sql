-- A lesson the student did not turn up to. Its own migration: a new enum value
-- cannot be used in the transaction that adds it.
alter type public.lesson_status add value if not exists 'no_show';
