-- CASBS Quest: the gong in the seminar room (2026-12-03). A fellow bangs it, everyone in the game
-- hears it and can come straight in, and the ringer's five ghosts take the back row. One shared
-- conversation while it lasts, and no log: a line is kept only long enough to deliver it (about
-- thirty seconds), and everything goes when the gong ends. Server code: src/lib/semibart/gong.ts.
-- Apply: supabase db query --linked -f apps/semibart/schema/027_semibart_gong.sql

-- One row per gong. channel 'room' is the one every player hears; 'check' is the check accounts'
-- own, so a check never reaches a real player's game. One live gong per channel.
create table if not exists semibart_gongs (
  id bigint generated always as identity primary key,
  channel text not null default 'room' check (channel in ('room', 'check')),
  ringer text not null,                       -- the character who rang it
  name text not null,                         -- their first name, for the message
  ghosts text[] not null default '{}',        -- the ringer's five (ghost ids), in back-row order
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text                             -- 'left', 'empty', 'time'
);
create unique index if not exists semibart_gongs_one_live on semibart_gongs (channel) where ended_at is null;
create index if not exists semibart_gongs_ringer on semibart_gongs (ringer, started_at desc);

-- Who is in the room while a gong is on, by their last poll. Deleted when the gong ends.
create table if not exists semibart_gong_people (
  gong_id bigint not null references semibart_gongs (id) on delete cascade,
  character text not null,
  name text not null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  primary key (gong_id, character)
);

-- A line said in the room: by a person (who = character) or a ghost (who = 'g0'..'g4', its seat in
-- the back row). Deleted about thirty seconds after it was said, and all of them when the gong ends.
create table if not exists semibart_gong_lines (
  id bigint generated always as identity primary key,
  gong_id bigint not null references semibart_gongs (id) on delete cascade,
  who text not null,
  kind text not null check (kind in ('person', 'ghost')),
  text text not null check (char_length(text) between 1 and 400),
  created_at timestamptz not null default now()
);
create index if not exists semibart_gong_lines_gong on semibart_gong_lines (gong_id, id);

-- Only the server (service key) reads or writes these.
alter table semibart_gongs enable row level security;
alter table semibart_gong_people enable row level security;
alter table semibart_gong_lines enable row level security;
