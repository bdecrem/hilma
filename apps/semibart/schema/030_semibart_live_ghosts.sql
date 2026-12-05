-- CASBS Quest: ghosts as live accounts (2026-12-04). Bart: "ghosts can be live in the app ... by clicking
-- on the icon for Claude in their room, they can just type the name of a ghost and ask for that ghost to
-- be activated, and then that user will specify a login code ... They will live in this virtual way in
-- their old study with a little message board presence, and they'll be able to leave notes on message
-- boards and otherwise participate in the app, except they don't have a full office."
-- A live ghost is a row in semibart_users with kind 'ghost': character = login = e.g. 'elinorghost',
-- study = the study the ghost list gives for them, ghost_id = its id in ghost-roster.json, activated_by =
-- the character of whoever activated it. Server: src/lib/semibart/live-ghosts.ts.
-- Apply: supabase db query --linked -f apps/semibart/schema/030_semibart_live_ghosts.sql

alter table semibart_users add column if not exists kind text not null default 'person' check (kind in ('person', 'ghost'));
alter table semibart_users add column if not exists ghost_id text unique;
alter table semibart_users add column if not exists activated_by text;
