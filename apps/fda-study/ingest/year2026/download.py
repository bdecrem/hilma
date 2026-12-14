"""Step 3: the full record of every study the searches returned, one file each, as clinicaltrials.gov gives it
(protocol, posted results, the documents it lists): dossier/studies/<NCT>.json. A study already there is kept.
  python3 download.py [--again]"""
import json, os, sys, csv
from concurrent.futures import ThreadPoolExecutor
from work import API, DOSSIER, drugs, get, load, step, page

again = '--again' in sys.argv
OUT = os.path.join(DOSSIER, 'studies')
os.makedirs(OUT, exist_ok=True)


def fetch(nct):
    path = os.path.join(OUT, nct + '.json')
    if os.path.exists(path) and not again:
        return nct
    body = get(f'{API}/{nct}')
    rec = json.loads(body)
    assert rec['protocolSection']['identificationModule']['nctId'] == nct
    with open(path + '.part', 'w') as f:
        f.write(body)
    os.replace(path + '.part', path)
    return nct


def main():
    all_drugs = drugs()
    want = {d['no']: load(os.path.join(d['folder'], 'query.json'))['studies'] for d in all_drugs}
    every = sorted({n for v in want.values() for n in v})
    step(3, 'now', f'0 of {len(every)} studies')
    done = set()

    def show():
        def f(s):
            for row, d in zip(s['drugs'], all_drugs):
                row['downloaded'] = sum(1 for n in want[d['no']] if n in done)
        page(f)
        step(3, detail=f'{len(done)} of {len(every)} studies')

    with ThreadPoolExecutor(4) as pool:
        for i, nct in enumerate(pool.map(fetch, every)):
            done.add(nct)
            if i % 25 == 0:
                show()
    show()
    step(3, 'done', f'{len(every)} studies, each kept as its full record')
    print(len(every), 'studies')


if __name__ == '__main__':
    main()
