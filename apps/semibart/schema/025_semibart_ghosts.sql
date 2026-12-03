-- CASBS Quest: the ghosts in the studies, picked by the fellows (2026-12-03).
-- Each fellow picks up to five of the people who had their study before (the "Ghosts in the Study"
-- card on their wall; the list is src/lib/semibart/ghost-roster.json, from the Center's own data).
-- The first pick of a ghost has the server write a note about that person once, from a web search,
-- for everyone. Every player's conversation with every ghost is kept. Server code:
-- src/lib/semibart/ghost-picks.ts and ghosts.ts.
-- Apply: supabase db query --linked -f apps/semibart/schema/025_semibart_ghosts.sql

create table if not exists semibart_ghost_picks (
  character text not null,                    -- who picked (the game's slug)
  study text not null,                        -- the study the ghost belongs to ('36'); the check account may pick in any
  ghost_id text not null,                     -- an id from ghost-roster.json (lastname-firstname-startyear)
  picked_at timestamptz not null default now(),
  primary key (character, study, ghost_id)
);
create index if not exists semibart_ghost_picks_study on semibart_ghost_picks (study);

create table if not exists semibart_ghost_notes (
  ghost_id text primary key,
  status text not null default 'writing',     -- 'writing' | 'ready' | 'failed'
  note jsonb,                                 -- { record, who, field, work, views, manner, era, died, openers[2], sources[] }
  error text,
  updated_at timestamptz not null default now()
);

create table if not exists semibart_ghost_turns (
  id bigserial primary key,
  character text not null,                    -- the player
  ghost_id text not null,                     -- a roster id, or one of the ten hand-written ghosts (parsons, friedman, ...)
  role text not null check (role in ('user', 'ghost')),
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists semibart_ghost_turns_talk on semibart_ghost_turns (character, ghost_id, id);

-- Only the server (service key) reads or writes them.
alter table semibart_ghost_picks enable row level security;
alter table semibart_ghost_notes enable row level security;
alter table semibart_ghost_turns enable row level security;
