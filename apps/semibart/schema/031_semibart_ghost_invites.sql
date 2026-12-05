-- CASBS Quest: a live ghost is brought to life with an invite link (2026-12-04), not a typed passcode.
-- Bart: "Yes - but we need a ui for picking someone to revive - so make sure that's covered". The fellow
-- presses "Bring to life" on a row of the Ghosts in the Study card; the ghost's row is made with no
-- passcode and a single-use token, kept here only as its sha256, good for 14 days. Opening
-- https://casbs.quest/?ghost=<token> signs the visitor in as the ghost. Since Dec 4 evening the token no
-- longer dies on first use: the first opening sets invite_expires to 24 hours on, and it opens until then.
-- Server: src/lib/semibart/live-ghosts.ts. Apply: supabase db query --linked -f apps/semibart/schema/031_semibart_ghost_invites.sql

alter table semibart_users add column if not exists invite_hash text unique;
alter table semibart_users add column if not exists invite_expires timestamptz;
