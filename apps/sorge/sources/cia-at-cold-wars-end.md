# CIA, "At Cold War's End" (Center for the Study of Intelligence, 1999)

Fetched 2026-12-08 from cia.gov. Manifest: `ingest/manifests/cia-at-cold-wars-end.json`.

The book: Benjamin B. Fischer, ed., "At Cold War's End: US Intelligence on the Soviet Union and Eastern Europe,
1989-1991" (CIA History Staff, 1999), made for the conference "US Intelligence and the End of the Cold War" at
Texas A&M, November 1999. It reprints 24 National Intelligence Estimates and assessments declassified for it. The
page https://www.cia.gov/resources/csi/books-monographs/at-cold-wars-end/ links the whole compendium as one PDF
(450 pages) and in five parts. cia.gov's robots.txt allows these pages (it disallows only the reading room's search
and request pages, scripts and previews); the book page and the PDF answered normally. The CIA reading room
(cia.gov/readingroom), which answered "Access Denied" in the first batch, was not tried again.

## In the library

Eleven documents of 1989-90, each cut from the complete PDF by its page range (the manifest's `file_pages`):
SOV 89-10077 (September 1989), NIE 11-18-89 (November 1989), NIE 11-18-90 (November 1990), NIE 12-90 "The Future of
Eastern Europe" (April 1990, Key Judgments), NIE 11-4-89 "Soviet Policy Toward the West" (April 1989), NIE 11-14-89
(February 1989), M/H NIE 4-1-84 (September 1989, Key Judgments), and the NIC memoranda 89-10002 "The Post-CFE
Environment in Europe", 89-10003, 89-10005 and 90-10002 "The Direction of Change in the Warsaw Pact".

Each document's date is the month the book gives. The PDF's text layer is an old OCR of the scan and is rough in
places; the ingest reads a page again by OCR only where that layer has almost no words.

## Left out

- The 13 other documents: dated 1988 (before the Bush administration) or 1991 (after unification), or on
  Afghanistan and strategic nuclear forces.
- The front matter: Fischer's preface is a historian's essay, not a source. Its chronology (book pages xlv-lvi) and
  the appendix, a list of other estimates released to NARA in 1999, are in the complete PDF (pages 50-65) for anyone who
  wants them.
- NIE 11-18-89 and SOV 89-10077 are also in National Security Archive books 298 and 293; they are in the library
  once, from this book.

# CIA reading room: documents found by hand

Received 2026-12-08. Manifest: `ingest/manifests/cia-foia-bart.json` (36 documents, repository `cia-foia`).

The CIA reading room answered "Access Denied" to a script in the first batch and was not tried again. A friend of
Bart's searched it by hand and sent 40 PDFs in two zip files with an index (title, publication date, document
number, FOIA case, original classification, pages, collection, the searches that found it, the reading-room
address). Bart handed them over the same day; they are `collected = bart`. The reading-room address is recorded as
each document's source; it was not fetched. The PDFs are on the mini in `~/sorge/incoming/cia-foia/`, not in git.

- 32 National Intelligence Dailies, June 4 to July 31, 1990 (FOIA case F-2007-00571), each a whole day's issue of
  about 25 pages, titled "National Intelligence Daily, <date>"; only some items in each are on Germany.
- NIE 11-18-89 as the reading room released it (the same estimate as the book's document 3), "Developments in
  Eastern Europe" (December 5, 1989), "USSR: Developing a Game Plan for Six-Power Meetings on German Unification"
  (February 4, 1990), Les Aspin's letter to Webster (November 27, 1989) on intelligence about Warsaw Pact forces, and
  a Schlesinger op-ed, "Cut U.S. Forces in Europe—Now", clipped into CIA files (marked as a clipping).
- Read and left out as not about Germany or the end of the Cold War in Europe: a Washington Times story on the CIA
  day-care center ("The number of CIA little people is known..."), a Reuters wire on Gaddafi claiming to have
  inspired the fall of the Wall, a clipping on William Colby urging US defense cuts, and Webster's correspondence
  with Justice Lewis F. Powell about a speech to the Eighth Circuit judicial conference (75 pages; the Wall and
  emigration come up only in a world survey drafted before November 9).
- These PDFs have no text layer: the ingest reads every page by OCR, noted on each document.
