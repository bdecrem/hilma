-- CASBS Quest: the announcement board in front of the dining room (2026-12-04). Bart: "Add an
-- announcement board to Casper's Quest ... Put it in front of the cafeteria, because that's where our
-- real announcement board lives ... let anybody be able to post to it and write on it ... have a checkbox
-- on there where people can ask to be sent an email update from time to time."
-- A notice is a note with place 'board': it is for everyone, so it has no to_user, and it may run to 280
-- characters (a desk or door note stays at 140). Server: src/lib/semibart/board.ts.
-- The checkbox, corrected the same day (Bart: "not simply what's pinned here, but it's to be emailed
-- periodic updates on new features"): news_mail asks for the occasional email about what is new in the
-- game, which Bart sends from the desk (scripts/semibart/send-update.mjs). The address is the one
-- Notifications holds. semibart_updates records each send, so one is not sent twice by mistake.
-- Apply: supabase db query --linked -f apps/semibart/schema/032_semibart_board.sql

alter table semibart_notes alter column to_user drop not null;
alter table semibart_notes drop constraint if exists semibart_notes_place_check;
alter table semibart_notes add constraint semibart_notes_place_check check (place in ('desk', 'door', 'board'));
alter table semibart_notes drop constraint if exists semibart_notes_to_user_needed;
alter table semibart_notes add constraint semibart_notes_to_user_needed check (place = 'board' or to_user is not null);
alter table semibart_notes drop constraint if exists semibart_notes_body_check;
alter table semibart_notes add constraint semibart_notes_body_check check (char_length(body) between 1 and (case when place = 'board' then 280 else 140 end));
create index if not exists semibart_notes_board on semibart_notes (created_at desc) where place = 'board' and removed_at is null;

alter table semibart_users add column if not exists news_mail boolean not null default false;
update semibart_users set news_mail = true where character = 'bart';

create table if not exists semibart_updates (
  id bigint generated always as identity primary key,
  subject text not null,
  body text not null,
  recipients int not null,
  sent_at timestamptz not null default now()
);
alter table semibart_updates enable row level security;

-- the first notice, from Bart, put here in the data: no wire line, no email
insert into semibart_notes (to_user, from_user, body, color, place)
select null, u.id, 'This board is open. Pin what the others should know.', 'yellow', 'board'
from semibart_users u
where u.character = 'bart'
  and not exists (select 1 from semibart_notes n where n.place = 'board' and n.from_user = u.id and n.body = 'This board is open. Pin what the others should know.');
