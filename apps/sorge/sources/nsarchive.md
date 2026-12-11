# National Security Archive briefing books

Fetched 2026-12-08 (robots.txt allows the document pages). Manifest: `ingest/manifests/nsarchive-germany.json`,
built with `ingest/build-nsarchive.py` from:

- "NATO Expansion: What Gorbachev Heard" (2017-12-12)
- "The Washington/Camp David Summit 30 Years Ago" (2020-06-02)

Only documents of US origin are in (State Department, Bush Library, CIA, Defense releases, and Baker's letter to
Kohl as printed in the German edition). The Archive's description of each document is kept in its notes, marked as
the Archive's words. Left out:

- Soviet, British and German records in the same books (Gorbachev Foundation, Documents on British Policy
  Overseas, Stepanov-Mamaladze at Hoover, Deutsche Einheit): 20 documents, listed by the builder.
- Copies of Bush Library memcons already in the library from the library itself (Kohl 1990-02-24,
  Shevardnadze 1990-04-06, Kohl telcons 1990-05-30 and 1990-06-01, Gorbachev telcon 1990-07-17).
- Two summit papers not about Germany (NSD 40 on START; perestroika and economic relations).

The site footer says: "For educational or noncommercial use, contact the Archive … for permission."

## Second batch, 2026-12-08

Manifest `ingest/manifests/nsarchive-batch2.json` (14 documents, US origin only, except Kohl's letter):

- No. 296 "The Soviet Origins of Helmut Kohl's 10 Points" (2009): Kohl's letter to Bush of November 28, 1989, the
  day of the 10 Points (a German letter in US files, marked so). Its Bush-Kohl telcon of November 17 and memcon of
  December 3 are in the library from the Bush Library; Malta excerpts, Gorbachev-Genscher, Teltschik and Braithwaite
  are Soviet, German and British records.
- No. 298 "Bush and Gorbachev at Malta" (2009): Matlock's cable, the INR memos, Baker's memo to the President, the
  NSC meeting papers before and after Malta (Scowcroft, Rice) and excerpts of the President's briefing book.
  Left out: NIE 11-18-89 (in the library from the CIA's own book), Rowny's memo (taken from "The Last Superpower
  Summits", the same memo), the Soviet transcript of Malta, the Soviet draft directives, Yakovlev's notes of
  Gorbachev and the Pope, Chernyaev's diary.
- No. 293 "Fall of Berlin Wall Caused Anxiety More than Joy at Highest Levels" (2009): NSD 23, the Bush-Kohl telcon
  of October 23, 1989 (the library's Bush Library telcons start in November), Bush's remarks of November 9, 1989.
  Left out: the CIA assessment SOV 89-10077 (from the CIA's book), the Bush-Kohl telcon of November 10 (held), a
  Sofia cable on Bulgaria, and the Soviet, British and Polish records.
- "The Last Superpower Summits" (2017-01-23): Scowcroft's memos to Bush on short-range nuclear forces and NATO's
  "comprehensive concept" (circa February 1989) and "Getting Ahead of Gorbachev" (March 1, 1989), and Rowny's memo
  to Baker before Malta. The Baker-Gorbachev memcon of May 18, 1990, the Washington summit briefing points and the
  Gates-Kryuchkov memcon are already in the library from the 2017 and 2020 books; the Paris memcon of November 19,
  1990 is about the Gulf and the Baltics; the rest is 1984-88.

The old books (nsarchive2.gwu.edu/NSAEBB/...) list their documents as links to `docNN.pdf` with the Archive's
heading and description; their entries were written from those pages (title as the Archive gives it, the
description kept in the notes). nsarchive2's robots.txt redirects to nsarchive.gwu.edu's, which allows the
document pages and refuses only `/search/` and admin paths; the site search was not used. The list of postings
(`/postings/briefing-books`, 409 postings back to 2016) and the Russia program's list were read for other books on
Germany, Malta, NATO or Two Plus Four: none beyond these. No. 290 ("A Different October Revolution") and No. 294
("Through Prague to Freedom") hold Soviet, East German and Czechoslovak records only.

## Fifth batch, 2026-12-09

Bart: "Yes all four". Manifest `ingest/manifests/nsarchive-foreign.json` (38 documents, 331 pages): the records of
foreign origin in the same six books, 1989-90 only. The three books on nsarchive.gwu.edu went through
`build-nsarchive.py --foreign --skip <the two earlier manifests>`; the 2009 books' entries were written from their
index pages, as in the second batch. Each entry's notes name its origin (Soviet, British, West German) and keep the
Archive's source line and description. Every text came in English (none of them is mostly Cyrillic).

- From "NATO Expansion: What Gorbachev Heard": 13, among them the Soviet records of Gorbachev with Baker (February 9
  and May 18, 1990), Kohl (February 10 and July 15), Mitterrand (May 25) and Bush (May 31), Stepanov-Mamaladze's
  Ottawa notes and diary, Falin's memo of April 18, and three British telegrams and letters from Documents on British
  Policy Overseas.
- From "The Washington/Camp David Summit 30 Years Ago": 6, the Central Committee's directives for Baker's visit and
  the Soviet records of the Baker talks and the summit.
- From No. 293: 12 (Gorbachev with Thatcher, Brandt, Krenz, Kohl, Mitterrand; Medvedev-Hager; Yakovlev-Brzezinski;
  Politburo notes of November 3 and 9; Chernyaev's diary of October 9 and November 10; Kohl-Wałęsa).
- From No. 296: 3 (Gorbachev-Genscher, Teltschik's memo of December 6, Braithwaite's telegram of December 8).
  Its Malta excerpts are left out: No. 298's full Soviet transcript is in.
- From No. 298: 4 (Gorbachev and the Pope, the Soviet Malta transcript, the Soviet draft directives, Chernyaev's
  diary of January 2, 1990).

Left out: "The Last Superpower Summits" records of 1984-88 and its Paris memcon of November 19, 1990 (the Gulf and
the Baltics); two NATO-book records of 1991 (Braithwaite's diary, a memo to Yeltsin).
