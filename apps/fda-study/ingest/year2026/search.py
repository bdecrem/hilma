"""Step 2: the search on clinicaltrials.gov for each drug, as Bart briefed it: Condition = the condition read out
of FDA's approved use, Other terms = the active ingredient, plus the drug's other names (conditions.json, "also").
  python3 search.py [--only <no>]
Keeps, per drug, in dossier/searches/<no>-<drug>/:
  query.json     what was asked, the same search as a link on the website, when, how many came back, and which of
                 them the ingredient's name alone finds
  results.csv    the site's own download of the result list, all columns
  results.json   the same studies as full records
A second search without the condition is counted (not kept) so a condition read too narrowly shows."""
import json, os, re, sys, urllib.parse
from work import API, drugs, get, dump, load, now, step, page

only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
CODE = re.compile(r'^[A-Za-z]{1,6}[- ]?\d{2,}[A-Za-z0-9-]*$')


def search(cond, term, fmt='json'):
    studies, token = [], None
    while True:
        p = {'query.term': term, 'pageSize': 1000, 'format': fmt, 'countTotal': 'true'}
        if cond:
            p['query.cond'] = cond
        if token:
            p['pageToken'] = token
        body = get(API, p)
        if fmt == 'csv':
            return body
        d = json.loads(body)
        studies += d.get('studies', [])
        token = d.get('nextPageToken')
        if not token:
            return studies


def count(cond, term):
    p = {'query.term': term, 'pageSize': 1, 'countTotal': 'true', 'fields': 'NCTId'}
    if cond:
        p['query.cond'] = cond
    return json.loads(get(API, p)).get('totalCount', 0)


def nct(s):
    return s['protocolSection']['identificationModule']['nctId']


def other_names(studies, drug):
    """Code names: the other names of an intervention that is named for this drug."""
    words = [w.lower() for w in re.split(r'\s+AND\s+', drug)]
    found = {}
    for s in studies:
        for i in (s['protocolSection'].get('armsInterventionsModule') or {}).get('interventions', []):
            names = [i.get('name', '')] + i.get('otherNames', [])
            if len(words) == 1 and any(words[0] in n.lower() for n in names):
                for n in names:
                    n = n.strip()
                    if CODE.match(n) and words[0] not in n.lower():
                        found.setdefault(n.upper().replace(' ', '-'), set()).add(nct(s))
    return {k: sorted(v) for k, v in found.items()}


def main():
    all_drugs = drugs()
    step(1, 'done', f'{len(all_drugs)} conditions written by reading each approved use')
    step(2, 'now')
    rows = {d['no']: dict(name=d['name'], ingredient=d['ingredient'], approved=d['approved'], condition=d['condition']) for d in all_drugs}
    for d in all_drugs:
        q = load(os.path.join(d['folder'], 'query.json')) or {}
        rows[d['no']].update(found=q.get('found'), downloaded=None)
    page(lambda s: s.update(drugs=[rows[k] for k in sorted(rows)]))

    for n, d in enumerate(all_drugs):
        if only and str(d['no']) != only:
            continue
        step(2, detail=f"{d['name']} ({n + 1} of {len(all_drugs)})")
        also = d.get('also', [])
        term = d['drug'] if not also else f"({d['drug']}) OR " + ' OR '.join(f'"{a}"' for a in also)
        studies = search(d['condition'], term)
        csv = search(d['condition'], term, 'csv')
        assert csv.count('\nNCT') == len(studies), (d['name'], csv.count('\nNCT'), len(studies))
        by_ingredient = {nct(s) for s in search(d['condition'], d['drug'])} if also else {nct(s) for s in studies}
        os.makedirs(d['folder'], exist_ok=True)
        open(os.path.join(d['folder'], 'results.csv'), 'w').write(csv)
        dump(os.path.join(d['folder'], 'results.json'), studies)
        anywhere = count(None, term)
        have = {nct(s) for s in studies}
        dump(os.path.join(d['folder'], 'query.json'), dict(
            no=d['no'], drug=d['name'], active_ingredient=d['ingredient'], approved=d['approved'], approved_use=d['use'],
            condition=d['condition'], other_terms=term, ingredient_searched_as=d['drug'], other_names=also, why=d.get('why'),
            on_the_website='https://clinicaltrials.gov/search?' + urllib.parse.urlencode({'cond': d['condition'], 'term': term}),
            asked_at=now(), found=len(studies), found_by_the_ingredient_name=len(by_ingredient),
            found_without_the_condition=anywhere, studies=sorted(have), by_ingredient_name=sorted(by_ingredient)))
        rows[d['no']].update(found=len(studies), condition=d['condition'])
        page(lambda s: s.update(drugs=[rows[k] for k in sorted(rows)]))
        print(f"{d['no']:>2} {d['name']:<12} {len(studies):>4} found, {len(by_ingredient):>4} by the ingredient name, {anywhere:>4} without the condition", flush=True)
    step(2, 'done', 'every drug searched')


if __name__ == '__main__':
    main()
