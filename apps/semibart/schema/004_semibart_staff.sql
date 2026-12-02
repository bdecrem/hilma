-- CASBS Quest: the staff (2026-12-02). Thirteen more characters, the same kind of account as a
-- fellow. Eight have a number on the door, which is their first passcode. Five work in a room with
-- a name instead (reception, the library office, the kitchen, Janzen's office): `study` holds that
-- name and their first passcode is 000 (auth.ts, firstPasscode).
-- Apply: supabase db query --linked -f apps/semibart/schema/004_semibart_staff.sql
insert into semibart_users (character, login, aliases, name, study, role) values
  ('lara', 'lara', '{larissa}', 'Lara Tiedens', '002', 'user'),
  ('sally', 'sally', '{}', 'Sally Schroeder', '003', 'user'),
  ('laurenn', 'laurenn', '{lauren}', 'Laurenn Vives', '005', 'user'),
  ('mike', 'mike', '{michael}', 'Mike Gaetani', '21', 'user'),
  ('manny', 'manny', '{}', 'Manny Pulido', '22', 'user'),
  ('sejung', 'sejung', '{}', 'Sejung Park', '24', 'user'),
  ('bruce', 'bruce', '{}', 'Bruce Young', '25', 'user'),
  ('wayne', 'wayne', '{}', 'Wayne Thomas', '060', 'user'),
  ('cooper', 'cooper', '{}', 'Cooper Smith', 'reception', 'user'),
  ('janzen', 'janzen', '{}', 'Janzen Alejo', 'office', 'user'),
  ('jason', 'jason', '{}', 'Jason Gonzales', 'library', 'user'),
  ('fatma', 'fatma', '{}', 'Fatma Massoud', 'library', 'user'),
  ('jeremy', 'jeremy', '{}', 'Jeremy Damon', 'kitchen', 'user')
on conflict (character) do nothing;
