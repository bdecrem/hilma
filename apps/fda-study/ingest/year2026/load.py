"""Step 6: the 2026 drugs and their studies into study.db, from the dossier. Run on the machine that holds the
database, after the dossier was copied there:
  FDA_2026_WORK=~/fda-study/2026 python3 ingest/year2026/load.py
Adds one row per drug to drugs (the sheet's columns stay empty: these drugs are not in the sheet), every study to
trials / trial_records / trial_results, and the links in drug_trials (in_search = 1). trial_search holds the search
as it was run. Safe to run again. A 2026 drug whose name is already a drug of another year stops the run."""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import connect, save_trial, source   # noqa: E402  (ingest/common.py)
import work                                        # noqa: E402

db = connect()
report = work.load(os.path.join(work.DOSSIER, 'report', 'report.json'))
clash = [r['name'] for r in report['drugs']
         if db.execute('SELECT 1 FROM drugs WHERE id = ? AND approval_year != 2026', (r['id'],)).fetchone()]
if clash:
    raise SystemExit(f'already in the database under another year: {clash}')

saved = set()
for r in report['drugs']:
    search = f"Condition: {r['condition']} | Other terms: {r['other_terms']}"
    db.execute('''INSERT INTO drugs (id, name, active_ingredient, approval_date, listed_approval_date, approval_year, indication, trial_search, trials_found)
      VALUES (?,?,?,?,?,2026,?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, active_ingredient = excluded.active_ingredient,
      approval_date = COALESCE(drugs.fda_approval_date, excluded.approval_date),
      listed_approval_date = excluded.listed_approval_date, indication = excluded.indication, trial_search = excluded.trial_search,
      trials_found = excluded.trials_found''',
               (r['id'], r['name'], r['ingredient'], r['approved'], r['approved'], r['use'], search, len(r['studies'])))
    db.execute('DELETE FROM drug_trials WHERE drug_id = ?', (r['id'],))
    for s in r['studies']:
        nct = s['NCT Number']
        if nct not in saved:
            assert save_trial(db, work.load(os.path.join(work.DOSSIER, 'studies', nct + '.json'))) == nct
            saved.add(nct)
        db.execute('INSERT INTO drug_trials (drug_id, nct_id, in_sheet, in_search) VALUES (?,?,0,1)', (r['id'], nct))
source(db, 'fda-novel-2026', 'Novel Drug Approvals for 2026', 'FDA, Center for Drug Evaluation and Research', report['source'],
       f"{len(report['drugs'])} drugs as listed on {report['made_at'][:10]}; their studies are a search on clinicaltrials.gov by "
       f"condition and drug name ({len(saved)} studies). The page, every search's download and every study's record are kept "
       f"in the 2026 dossier.")
db.commit()
n = db.execute('SELECT count(*) d, (SELECT count(*) FROM drug_trials dt JOIN drugs g ON g.id = dt.drug_id WHERE g.approval_year = 2026) l FROM drugs WHERE approval_year = 2026').fetchone()
print(f"{n['d']} drugs of 2026 in the database, {n['l']} links to {len(saved)} studies")
