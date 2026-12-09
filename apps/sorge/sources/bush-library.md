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
