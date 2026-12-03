-- CASBS Quest: the book your five ghosts write (2026-12-03). Leaves no longer fall; semibart_pages
-- and semibart_pick_leaf stay as they were, so a book finished from leaves stays finished.
-- When a fellow has had a real talk (three exchanges) with each of their own five ghosts, the
-- server writes their book with those five, one step at a time (src/lib/semibart/ghost-book.ts);
-- the steps done so far are kept in semibart_ghost_books.work, so a step that dies is resumed.
-- Apply: supabase db query --linked -f apps/semibart/schema/026_semibart_ghost_books.sql

-- Who wrote a book: null for the books written ahead of time (the leaves), else the five ghosts
-- with what each did: [{ id, name, year, role: 'preface' | 'chapter' | 'drawings', ink? }].
alter table semibart_books add column if not exists ghosts jsonb;

create table if not exists semibart_ghost_books (
  character text primary key,                 -- whose book
  ghosts text[] not null,                     -- the five, sorted
  status text not null default 'writing',     -- 'writing' | 'ready' | 'failed'
  work jsonb not null default '{}'::jsonb,    -- the steps done so far: plan, chapters, notes, preface, drawings
  error text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table semibart_ghost_books enable row level security;

-- How many of their own five ghosts each fellow has really talked with (p_min exchanges or more),
-- for the grey spines on the shelves. Picks count only in the fellow's own study.
create or replace function semibart_real_talks(p_min integer default 3) returns table (who text, talked integer)
language sql stable as $$
  select p.character, count(*)::int
  from semibart_ghost_picks p
  join semibart_users u on u.character = p.character and u.study = p.study
  where (select count(*) from semibart_ghost_turns t where t.character = p.character and t.ghost_id = p.ghost_id and t.role = 'user') >= p_min
  group by p.character
$$;
revoke all on function semibart_real_talks(integer) from public, anon, authenticated;
grant execute on function semibart_real_talks(integer) to service_role;
