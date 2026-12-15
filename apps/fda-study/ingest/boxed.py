"""Whether the label FDA approved with each drug's original application carries a boxed warning, read from the
label itself (documents.py must have run): drugs.boxed_at_approval (0 / 1) and boxed_warning_about (its heading).
  python ingest/boxed.py
A label has one when its first three pages (the highlights and the contents) say "boxed warning" or carry a heading
"WARNING: ...". The heading is taken from where the full prescribing information begins. A drug without a label in
the library keeps both columns empty. This is the label at approval: a warning FDA added later is not in it, and
the sheet's own boxed_warning column (which is neither, see the README) is left as it is. Safe to run again."""
import re
from common import connect

db = connect()
db.execute('UPDATE drugs SET boxed_at_approval = NULL, boxed_warning_about = NULL')
tidy = lambda s: re.sub(r'\s+', ' ', s).strip(' .:;,-')
n = {0: 0, 1: 0}
for d in db.execute('''SELECT g.id, g.name, group_concat(x.id) docs FROM drugs g JOIN documents x ON x.drug_id = g.id
  AND x.doc_type = 'label' GROUP BY g.id''').fetchall():
    boxed, about = 0, None
    for doc in d['docs'].split(','):
        pages = [r['text'] or '' for r in db.execute('SELECT text FROM pages WHERE document_id = ? ORDER BY page', (doc,))]
        top = ' '.join(pages[:3])
        if re.search(r'boxed\s+warning', top, re.I) or re.search(r'\bWARNING:(?!\s*TITLE OF WARNING)', top):
            boxed = 1
            m = re.search(r'FULL PRESCRIBING INFORMATION\s+WARNINGS?:\s*((?:[A-Z0-9][A-Z0-9,/()\-®™]*\s+)+)', ' '.join(pages))
            if m and not about:
                about = tidy(m.group(1))
                # the sentence that follows often opens with one capital or the drug's name in capitals
                about = re.sub(r'(\s+(?:[A-Z]|' + re.escape(d['name'].upper()) + r'))+$', '', about) or None
    db.execute('UPDATE drugs SET boxed_at_approval = ?, boxed_warning_about = ? WHERE id = ?', (boxed, about, d['id']))
    n[boxed] += 1
db.commit()
print(f'{n[0] + n[1]} drugs with a label in the library: {n[1]} with a boxed warning in it, {n[0]} without')
for r in db.execute('''SELECT approval_year y, count(boxed_at_approval) labels, sum(boxed_at_approval) boxed, sum(boxed_warning) sheet
  FROM drugs GROUP BY 1 ORDER BY 1'''):
    print(f"  {r['y']}: {r['boxed']} of {r['labels']} labels" + (f" (the sheet: {r['sheet']})" if r['sheet'] is not None else ''))
