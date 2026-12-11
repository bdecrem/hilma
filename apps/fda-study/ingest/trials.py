"""Every trial registered on clinicaltrials.gov for each drug in study.db.
  python ingest/trials.py [--only <drug id>] [--again]
For each drug it searches the trials' interventions for the active ingredient or the brand name, and also fetches
the trials the sheet names. Writes trials (the main fields), trial_records (the whole record), trial_results (posted
results) and drug_trials (which trial belongs to which drug). A drug already searched is skipped unless --again.
The search is by name only: it returns every trial that used the drug, for any condition, before or after approval;
which of them FDA relied on is in the review documents, not here."""
import json, re, sys, urllib.parse
from common import connect, fetch_json, now, source

API = 'https://clinicaltrials.gov/api/v2/studies'
args = sys.argv[1:]
only = args[args.index('--only') + 1] if '--only' in args else None
again = '--again' in args
db = connect()


# the salt or the form at the end of an ingredient's name ("defibrotide sodium", "lifitegrast ophthalmic solution"):
# trials name the drug without it
SALT = re.compile(r'(\s+(sodium|disodium|trisodium|potassium|calcium|magnesium|hydrochloride|dihydrochloride|hydrobromide|mesylate|'
                  r'tosylate|maleate|fumarate|hemifumarate|succinate|tartrate|acetate|phosphate|sulfate|citrate|besylate|'
                  r'dimeglumine|meglumine|monohydrate|ophthalmic solution|injection|tablets?|capsules?))+$', re.I)


def term(d):
    """The search for a drug: (ingredient) OR "Brand". A combination's parts are joined with AND; a biologic's
    four-letter suffix (-xvfs) is dropped, since trials were registered before it existed."""
    parts = []
    ing = (d['active_ingredient'] or '').strip()
    if ing:
        ing = re.sub(r'-[a-z]{4}\b', '', ing)
        ing = re.sub(r'[()\[\];:/]', ' ', ing)
        pieces = [SALT.sub('', p.strip()).strip() or p.strip() for p in re.split(r',\s*and\s+|,|\s+and\s+|\s*\+\s*', ing) if p.strip()]
        parts.append('(' + ' AND '.join(f'"{p}"' for p in pieces) + ')')
    name = re.sub(r'[()\[\],;:/]', ' ', d['name']).strip()
    parts.append(f'"{name}"')
    return ' OR '.join(parts)


def date(m, key):
    return (m.get(key) or {}).get('date')


def save(study):
    p = study.get('protocolSection', {})
    ident, status, design = p.get('identificationModule', {}), p.get('statusModule', {}), p.get('designModule', {})
    spons, out = p.get('sponsorCollaboratorsModule', {}), p.get('outcomesModule', {})
    info = design.get('designInfo', {})
    nct = ident.get('nctId')
    if not nct:
        return None
    measures = lambda k: ' | '.join(o.get('measure', '') + (f" ({o['timeFrame']})" if o.get('timeFrame') else '') for o in out.get(k, [])) or None
    db.execute('''INSERT OR REPLACE INTO trials (nct_id, title, official_title, acronym, status, why_stopped, study_type, phases,
      allocation, intervention_model, masking, primary_purpose, enrollment, enrollment_type, sponsor, sponsor_class, collaborators,
      start_date, primary_completion_date, completion_date, first_posted, results_first_posted, last_update_posted, has_results,
      conditions, interventions, primary_outcomes, secondary_outcomes, brief_summary, fetched_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', (
        nct, ident.get('briefTitle'), ident.get('officialTitle'), ident.get('acronym'), status.get('overallStatus'),
        status.get('whyStopped'), design.get('studyType'), '|'.join(design.get('phases', [])) or None,
        info.get('allocation'), info.get('interventionModel'), (info.get('maskingInfo') or {}).get('masking'),
        info.get('primaryPurpose'), (design.get('enrollmentInfo') or {}).get('count'), (design.get('enrollmentInfo') or {}).get('type'),
        (spons.get('leadSponsor') or {}).get('name'), (spons.get('leadSponsor') or {}).get('class'),
        ' | '.join(c.get('name', '') for c in spons.get('collaborators', [])) or None,
        date(status, 'startDateStruct'), date(status, 'primaryCompletionDateStruct'), date(status, 'completionDateStruct'),
        date(status, 'studyFirstPostDateStruct'), date(status, 'resultsFirstPostDateStruct'), date(status, 'lastUpdatePostDateStruct'),
        1 if study.get('hasResults') else 0,
        ' | '.join((p.get('conditionsModule') or {}).get('conditions', [])) or None,
        ' | '.join(f"{i.get('type', '')}: {i.get('name', '')}" for i in (p.get('armsInterventionsModule') or {}).get('interventions', [])) or None,
        measures('primaryOutcomes'), measures('secondaryOutcomes'), (p.get('descriptionModule') or {}).get('briefSummary'), now()))
    results = study.get('resultsSection')
    db.execute('INSERT OR REPLACE INTO trial_records (nct_id, record) VALUES (?,?)',
               (nct, json.dumps({k: v for k, v in study.items() if k != 'resultsSection'})))
    if results:
        db.execute('INSERT OR REPLACE INTO trial_results (nct_id, results) VALUES (?,?)', (nct, json.dumps(results)))
    return nct


drugs = db.execute('SELECT * FROM drugs ORDER BY approval_date').fetchall()
done = 0
for d in drugs:
    if only and d['id'] != only:
        continue
    if d['trials_found'] is not None and not again and not only:
        continue
    q = term(d)
    found, token = [], None
    try:
        while True:
            url = f'{API}?query.intr={urllib.parse.quote(q)}&pageSize=200' + (f'&pageToken={token}' if token else '')
            page = fetch_json(url, pause=0.5, timeout=180)
            for s in page.get('studies', []):
                nct = save(s)
                if nct:
                    found.append(nct)
            token = page.get('nextPageToken')
            if not token:
                break
    except Exception as e:
        db.rollback()
        print(f'FAILED {d["name"]}: {e}', flush=True)
        continue
    db.execute('UPDATE drug_trials SET in_search = 0 WHERE drug_id = ?', (d['id'],))
    for nct in found:
        db.execute('''INSERT INTO drug_trials (drug_id, nct_id, in_search) VALUES (?,?,1)
          ON CONFLICT(drug_id, nct_id) DO UPDATE SET in_search = 1''', (d['id'], nct))
    db.execute('DELETE FROM drug_trials WHERE drug_id = ? AND in_sheet = 0 AND in_search = 0', (d['id'],))
    db.execute('UPDATE drugs SET trial_search = ?, trials_found = ? WHERE id = ?', (q, len(found), d['id']))
    db.commit()
    done += 1
    print(f'{d["name"]}: {len(found)} trials   [{q}]', flush=True)

# the trials the sheet names that no search returned
missing = [r[0] for r in db.execute('''SELECT DISTINCT nct_id FROM drug_trials WHERE in_sheet = 1
  AND nct_id NOT IN (SELECT nct_id FROM trials)''')]
got = 0
for nct in missing:
    if not re.fullmatch(r'NCT\d{8}', nct or ''):
        continue
    try:
        if save(fetch_json(f'{API}/{nct}', pause=0.5)):
            got += 1
            db.commit()
    except Exception as e:
        print(f'FAILED {nct}: {e}', flush=True)
n = db.execute('SELECT count(*) t, (SELECT count(*) FROM drug_trials) l, (SELECT count(*) FROM trial_results) r FROM trials').fetchone()
source(db, 'ctgov', 'ClinicalTrials.gov', 'US National Library of Medicine', 'https://clinicaltrials.gov',
       f'{n["t"]} trials: every trial whose interventions name a drug\'s active ingredient or brand name, and the trials the sheet names.')
db.commit()
print(f'\n{done} drugs searched, {got} of {len(missing)} sheet trials fetched by number')
print(f'{n["t"]} trials, {n["l"]} drug-trial links, {n["r"]} with posted results')
