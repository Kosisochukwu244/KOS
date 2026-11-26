-- Safe cleanup script for seeded demo captures.
-- Only removes records whose capture_id starts with 'gv-' (seeded demo rows).
-- Never deletes real robot captures or fake-robot test captures (which use 'fake-').
-- To remove fake-robot test captures separately, run:
--   delete from public.scout_records where capture_id like 'fake-%';

delete from public.scout_records where capture_id like 'gv-%';
