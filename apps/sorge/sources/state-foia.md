# State Department FOIA Virtual Reading Room: documents found by hand

Received 2026-12-08. Manifest: `ingest/manifests/state-foia-bart.json` (109 documents).

foia.state.gov still asks robots not to read it (`Disallow: /` for all robots, see `frus-state-cia.md`), so nothing
there was fetched by script. A friend of Bart's searched the reading room by hand and sent the results: 109 PDFs in
two zip files with an index (date, title, from, to, FOIA case number, State's document type code, cable message
number, file name). Bart handed them over the same day. They are recorded as `collected = bart`, chosen by title
(the cable text was not read when choosing).

- What they are: 97 cables, November 10, 1989 to September 19, 1990 (41 from Bonn, 23 from State, 12 from Moscow,
  7 from East and West Berlin, the rest from Paris, the Secretary's party, Vienna, USNATO, London and others),
  a Brussels telegram that State's index calls "Germany Task Force Paper", 6 memos (among them Baker's evening note to the President of January 29, 1990,
  Blackwill's "Message to Kohl" of February 8, 1990, and two copies of INR's "Gorbachev's Summit Agenda: Looking
  Ahead" of May 23, 1990), a "Theme Paper: German Unification" of May 23, 1990, a West German Foreign
  Office telex, the text of Genscher's speech of April 6, 1990, and two congressional letters to Baker.
- Each document's catalogue entry comes from the index; State's codes are spelled out (TE cable, ME memo, CC letter,
  RP paper; the two MD and one MI were read to name them). The FOIA case number, the cable number and the file name
  are in its notes. No source address is given: the index has none, and none was guessed.
- Same cable, two releases: 1990BONN01899 (cases F-2008-06437 and F-2015-10829), 1990BONN07849 (two documents in
  case F-2015-10831), 1990BONN19136 (case F-2015-10833 and one without a case number), and the two Mulholland
  memos. Both copies are kept and each one's notes name the other, so the redactions can be compared.
- The friend compressed five large scans before sending. Most of these PDFs have a poor text layer or none; the
  ingest reads such pages by OCR, and each document's notes say which pages.
- The PDFs are on the mini in `~/sorge/incoming/state-foia/` and, as ingested, in `~/sorge/docs/`; they are not in
  git.
