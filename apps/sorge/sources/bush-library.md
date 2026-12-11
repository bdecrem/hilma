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

Left out, online and not taken: 1991-92 folders (Rome NATO summit, Munich economic summit, ESSG 1992), speech
drafts, the G-7. (The chronological files, the Washington summit folders, the November 1990 trip book, the CFE files,
the CSCE Paris books and Rice's subject files came in with the third and fourth batches, below.)

Marked On Site, added to `db/offline-materials.json`: Hutchings' Germany country files CF01411 and his
chronological files for January-May 1990; FOIA 2009-0788-F "Selected NSC Records Germany" (1,269 folders and case
files, none online); Craig Chellis' three Germany files (FOIA 2021-0033-F); the London NATO summit of July 1990
(FOIA 2003-0370-F); Zelikow's 1989 NSR files; the Irkutsk files of August 1990 (FOIA 2008-1274-F).

## Third batch (2026-12-08)

Same method (`ingest/build-bush-foia.py` on the finding aid, one document per folder, collected by the agent).
Manifest `ingest/manifests/bush-foia-batch3.json`, 141 online folders, none already in the library, 16,266 scanned
pages, every folder read by OCR (none has a text layer):

- FOIA 2011-0002-F, the European and Eurasian Directorate's central chronological file, September 1989 to December
  1990: 80 folders, 9,691 pages (the finding aid goes on to January 1993; 1991-92 left out). The earlier count of 76
  folders was wrong: the finding aid lists 80 for these months.
- FOIA 2011-0298-F, Robert D. Blackwill's chronological files, January to August 1989: 49 folders, 5,735 pages.
- The Washington summit of May 30 to June 3, 1990: Rice's "Washington Summit June 1990" [1]-[4] and "Summit Ideas -
  June 1990" [1]-[4] (FOIA 1999-0301-F; the first four are listed again in 2008-1295-F and taken once), and the
  European and Soviet Directorate's summit briefing books (FOIA 2008-1295-F, four folders): 12 folders, 840 pages.
  The Helsinki summit book listed in the same release was left out.

How much of it concerns Germany, measured on the OCR text: in the central chron file 231 of 3,314 subject lines
(7%) name Germany, Kohl, Genscher, Berlin, the GDR, unification or the Two Plus Four, and 13% of its pages mention
Germany at all. The rest is the whole directorate's traffic: the Soviet Union, Poland, Hungary, Romania, Yugoslavia,
the Baltics, visits and letters to and from every European leader, scheduling. The German share is highest in
February 1990 (Kohl's trip to Moscow, the call from Kohl, Momper's visit, Woerner's Berlin speech) and in August and
September 1990 (the Two Plus Four endgame). Blackwill's 1989 files: 8% of subject lines, 13% of pages. The summit
folders: almost no subject line, 8-12% of pages. These are counts of subject lines found by a pattern in OCR text,
a guide and not a census.

## Fourth batch (2026-12-09)

Same method; manifest `ingest/manifests/bush-foia-batch4.json`, 145 online folders, none already in the library,
10,073 pages, all read by OCR:

- FOIA 2009-0783-F: the Presidential Briefing Book for the trip to Czechoslovakia and Germany, November 16-18, 1990,
  in three copies (John Sununu's [1]-[3], the President's [1]-[4], Robert Gates's [1]-[3]): 10 folders, 412 pages.
  About 40% of the pages mention Germany.
- FOIA 2010-2614-F: Arnold Kanter's CFE files, April 1989 to April 1990, with the Deputies Committee meetings of
  July 21 and September 5, 1989 and the NSC meeting of January 4, 1990: 19 folders, 878 pages (the European Steering
  Group CFE meeting was already in). About 7% of pages mention Germany.
- FOIA 2003-0373-F: the CSCE Paris summit of November 18-21, 1990, the directorate's book [1]-[3] and the
  Presidential Briefing Book [1]-[4] and Sununu's copy [1]-[2]: 9 folders, 316 pages. The two speech files of the
  CSCE ministerial of October 1, 1990 were left out. About 8% of pages mention Germany.
- FOIA 2010-0156-F: Condoleezza Rice's 1989-90 subject files and her Soviet Union subject files: 107 folders, 8,467
  pages: arms control, START, the Baltics and Lithuania, the master chron logs for the USSR, memcons and telcons with
  the Soviets, Shevardnadze, Jackson Hole, her handwritten notepads and travel notes, East European contingency
  plans, Poland and Hungary, USSR economics. Already in, so not taken again (25): her 2+4 Germany files, "German
  Unification", the Helsinki notepad, the Washington summit, Summit Ideas, Malta preparation, the Malta notebook,
  Gorbachev correspondence, Helsinki. Left out as off the subject (10): two taxi reimbursement files, Children in Crisis, China,
  the Space Council, the empty SCC folder, Soviet assistance to Cuba, space cooperation, two student exchange files.
  About 8% of pages and 2% of subject lines mention Germany.
