-- CASBS Quest: a live ghost leans on one thing in its old study (2026-12-05). Bart: "A ghost can cause
-- trouble in their study: they can click on items and that moves them slightly out of place ... we don't
-- want MASSIVE MESSES just 'something's a little off'."
-- One row per lean, never changed except to say who put the thing back. What a study shows is its newest
-- row, if that is under two days old and nobody has put it back. One lean a day per ghost is counted from
-- the same rows. The room's own drawing is not touched: the game draws the thing a pixel or two over
-- (public/semibart/lean.js). Server: src/lib/semibart/lean.ts.
-- Apply: supabase db query --linked -f apps/semibart/schema/033_semibart_leans.sql

create table if not exists semibart_leans (
  id bigint generated always as identity primary key,
  room text not null,
  thing text not null check (char_length(thing) between 1 and 40),
  r int[] not null check (array_length(r, 1) = 4),
  by_character text not null,
  created_at timestamptz not null default now(),
  righted_at timestamptz,
  righted_by text
);
create index if not exists semibart_leans_room on semibart_leans (room, created_at desc);
create index if not exists semibart_leans_by on semibart_leans (by_character, created_at desc);
alter table semibart_leans enable row level security;
