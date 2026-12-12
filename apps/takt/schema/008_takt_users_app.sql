-- Which app a person uses (2026-12-12). Wrong Note (apps/wrongnote) is a fork of Takt on the
-- same accounts and tables, and the daily text names the app ("Wrong Note: you're on a …").
-- Set by /api/takt/progress and /api/takt/daily/* from the request's User-Agent (CFNetwork's
-- default, "Wrong%20Note/1 CFNetwork/…" or "Takt/157 CFNetwork/…"), only when it changes;
-- 'takt' or 'wrongnote', null when never seen (the text then says Takt, as before).
-- Apply: supabase db query --linked -f apps/takt/schema/008_takt_users_app.sql

alter table takt_users add column if not exists app text;
