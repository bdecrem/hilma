# George H.W. Bush Presidential Library: first batch

Looked up and fetched 2026-12-08, from the Mac mini.

## What came in

- **Presidential memcons and telcons, November 1989 to October 1990** (`ingest/manifests/bush-memcons.json`,
  91 entries): every conversation of the President with Kohl, Genscher, Waigel, Lambsdorff, Lafontaine, Momper,
  de Maizière, Gorbachev, Shevardnadze, Moiseyev, Mazowiecki, Wörner, Thatcher, Hurd, Mitterrand and the
  Houston G7 sessions that the library's index marks as released in full or in part. From August 1990 the calls
  with Thatcher and Mitterrand are kept only when their text mentions Germany or unification (13 Gulf-only calls
  left out; the builder prints them).
- **FOIA 2001-1166-F, "Records on the Fall of the Berlin Wall and German Unification"**
  (`ingest/manifests/bush-foia-2001-1166.json`, 20 entries): every folder the finding aid marks "Online", each
  as one document (Condoleezza Rice's 2+4 files, Blackwill's German reunification files, Kanter's Kohl-visit
  file, Baker's Berlin trip briefing book, speech files).

## How

- The index of the memcons and telcons (1,512 rows, with NAIDs) is the table on
  https://www.bush41library.gov/digital-research-room/about-textual-collections/memcons-and-telcons
  (the page fills it from `/nara-datatable/page-data`).
- Titles, dates, folders and the address of each PDF come from NARA's open dataset on AWS
  (s3://nara-national-archives-catalog, collection GB-NSC), read with `ingest/scan-nara.sh`.
- The PDFs are fetched through the library's own document viewer
  (`https://www.bush41library.gov/bush-finding-aids/digital-object-viewer?item_url=…&naid=…`), which serves the
  file. catalog.archives.gov has `Disallow: /` in its robots.txt, so nothing is read from there; its search
  proxy was called once by mistake while looking for the PDF addresses, then not again.
- The old memcon pages at bush41library.tamu.edu now redirect to the new site's home page.
- Released-in-part memcons usually have no text layer: their text is OCR (tesseract), noted on each document.

## Not got

- Memcons and telcons the index marks "Denied" (none released), among them Bush-Mitterrand 1989-11-17,
  Bush-Wörner 1989-12-04, two Washington-summit memcons with Gorbachev (1990-05-31, 1990-06-01) and a
  Bush-Mitterrand telcon of 1990-06-05.
- "No Memcon" / "No Telcon" rows (the call or meeting took place, no record was made).
- FOIA 2001-1166-F folders marked "On Site" (191): listed as materials not online in
  `db/offline-materials.json` (Hutchings, Zelikow, PRS chronological files, numbered NSC files, other staff files).
  The finding aid says most of the material in this FOIA remains restricted.

## Second batch, 2026-12-08

The library's list of FOIA finding aids (https://www.bush41library.gov/digital-research-room/finding-aids/foia,
891 releases) was read for releases on Germany, Malta, NATO, the summits, Baker, the European strategy group and
the NSC staff who worked on Europe; 34 finding aids were read with `ingest/build-bush-foia.py`. Most of what they
list is "On Site". Manifest `ingest/manifests/bush-foia-batch2.json`: 49 online folders, none already in the
library (a folder listed in two releases is taken once, by its NAID):

- FOIA 1999-0273-F, Malta: Arnold Kanter's Malta files (November 1989 [1]-[6], December, follow-up) and Condoleezza
  Rice's Malta preparation papers [1]-[3] and her "[Malta Notes] Notebook".
- FOIA 2011-0003-F, European and Soviet Directorate briefing books: the four Malta books.
- FOIA 2011-0298-F, Robert D. Blackwill's chronological files, September 1989 to March 1990 (six folders).
- FOIA 2010-2612-F, the European Strategy Steering Group: Blackwill's ESSG meetings of March-June 1989, Kanter's
  files of February-April 1990, Gates's meeting of September 17, 1990.
- FOIA 2008-1280-F, Bush-Gorbachev communications: the "Gorbachev (Dobrynin) Sensitive" files, 1989 to December 1990
  (the copy sets left out), Rice's Gorbachev correspondence, incoming and outgoing, her Helsinki file of September
  1990, Kanter's "Gorbachev - November 1989".
- FOIA 2009-0783-F, Germany: the European and Soviet Directorate's book for the President's trip to Czechoslovakia
  and Germany, November 16-18, 1990, and Rice's reading materials on the Soviet Union and Germany.
- FOIA 2002-2036-F: Kanter's "NATO Summit - May 1989".

Dates are from the folder titles; for a range, the first month.

Left out, online but not taken this time (see the README's "next"): the European and Eurasian Directorate's central
chronological file, September 1989 to December 1990 (FOIA 2011-0002-F, 76 folders; one folder probed has 128
scanned pages and no text layer, so about 10,000 pages of OCR), Blackwill's chronological files January-August 1989
(49 folders), the Presidential Briefing Book for the November 1990 trip (10 folders), the Washington summit papers
of Rice and the directorate (FOIA 1999-0301-F, 2008-1295-F), CFE files of 1989-90 (FOIA 2010-2614-F), the CSCE
Paris briefing books of November 1990 (FOIA 2003-0373-F), Rice's USSR subject files (FOIA 2010-0156-F), and the
Malta memcon folders (the memcons are in the library). Not on Germany: 1991-92 folders (Rome NATO summit, Munich
economic summit, ESSG 1992), speech drafts, the G-7.

Marked On Site, added to `db/offline-materials.json`: Hutchings' Germany country files CF01411 and his
chronological files for January-May 1990; FOIA 2009-0788-F "Selected NSC Records Germany" (1,269 folders and case
files, none online); Craig Chellis' three Germany files (FOIA 2021-0033-F); the London NATO summit of July 1990
(FOIA 2003-0370-F); Zelikow's 1989 NSR files; the Irkutsk files of August 1990 (FOIA 2008-1274-F).
