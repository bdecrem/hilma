-- CASBS Quest: email notifications (2026-12-04). Bart: "It's gonna live in people's profile, and they
-- can toggle it on and add their email address. And the default behavior will be that it sends you an
-- email ... when somebody leaves a message for you on your board in your room. And then for me, Bart, it
-- will have an additional notification each time somebody does something in the app."
-- The address is private: only its owner's own /me reads it back. Server: src/lib/semibart/notify.ts.
-- Apply: supabase db query --linked -f apps/semibart/schema/029_semibart_notify.sql

alter table semibart_users add column if not exists email text;
alter table semibart_users add column if not exists notify boolean not null default false;
update semibart_users set email = 'bdecrem@gmail.com', notify = true where character = 'bart' and email is null;
