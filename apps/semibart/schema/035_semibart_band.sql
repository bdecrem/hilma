-- CASBS Quest: a revived ghost's gong starts a band (2026-12-05). Bart: "Seminar Room: when a revived
-- ghosts bangs the gong, the room is emptied and they are starting a band, they can pick what instrument to
-- play and choose between Jazz, Blues, Rocky, Heavy Metal music, then the band just plays - all ghosts. Party
-- in the seminar room and a message is sent to everyone in the game at that time."
-- A band is a gong (027) with this one column set: the genre, the ringer's full name for the wire's
-- message, and the five players in stage order (the ringer first, then the four behind it on the table):
-- { genre: 'jazz' | 'blues' | 'rock' | 'metal', full: text, players: [{ instrument, character?, name?,
-- style? }] }. A player with no character is a ghost the game made up. Null for an ordinary gong.
-- Server: src/lib/semibart/gong.ts. Game: public/semibart/band.js.
-- Apply: supabase db query --linked -f apps/semibart/schema/035_semibart_band.sql

alter table semibart_gongs add column if not exists band jsonb;
