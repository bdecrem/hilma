-- CASBS Quest: what a live ghost wears (2026-12-05). Bart: "Ghosts can trick themselves out from their
-- claude/chat icon. But make it super simple. Let them pick between a sticker, a tattoo, a mark (scar?),
-- a hat. Make it button operated".
-- Four digits, one per kind in this order: hat, sticker, tattoo, mark. 0 is none, 1 to 3 the three of
-- each kind (drawn in public/semibart/index.html, `liveGhost`; picked in public/semibart/wardrobe.js).
-- Apply: supabase db query --linked -f apps/semibart/schema/034_semibart_ghost_style.sql

alter table semibart_users add column if not exists ghost_style text check (ghost_style is null or ghost_style ~ '^[0-3]{4}$');
