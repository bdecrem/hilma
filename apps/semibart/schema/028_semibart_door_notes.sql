-- CASBS Quest: a sticky note on the outside of a study's door (2026-12-04). Bart: "On my door, study 16,
-- I want there to be a sticky note on the outside of my door, and it says, 'Keep on reticulating!' And
-- then it's signed by Bryn." A note is on the desk (the message board inside) unless place is 'door':
-- then it is stuck on the door as seen from the walk, on the campus map. Server: social.ts (doorNotes).
-- Apply: supabase db query --linked -f apps/semibart/schema/028_semibart_door_notes.sql

alter table semibart_notes add column if not exists place text not null default 'desk' check (place in ('desk', 'door'));
create index if not exists semibart_notes_door on semibart_notes (created_at) where place = 'door' and removed_at is null;
