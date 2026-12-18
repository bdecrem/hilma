#!/usr/bin/env python3
"""Codes GAMI studies into Fran Moore's V3 sheet, one claude call a study. Resumable: out/<id>.json exists = done.
run.py --ids a,b | --all   [-j 6] [--cap 0.75] [--after <epoch>]   (cap = stop at this share of the plan's week)
--until <epoch> stops at that time; --reserve-after <epoch> --cap5 0.70 stops at that share of a five-hour window
when the window ends after that time (so a person can still work then). night.py uses these."""
import hashlib,json,re,sys,os,subprocess,unicodedata,time,argparse,threading,gzip
from concurrent.futures import ThreadPoolExecutor
B=os.path.dirname(os.path.abspath(__file__)); L=threading.Lock(); state={'week':0.0,'five':0.0,'five_reset':0,'week_reset':0,'stop':None,'fails':0}
VT={'time_horizon':['>50 years','15-50 years','5-15 years','1-5 years','1 year','<1 year','NA']}
S5=['Very Low','Low','Moderate','High','Very High']
CAT={'region':'N. America and Caribbean|South and Central America|Europe|Middle East and North Africa|Sub-Saharan Africa|East and Central Asia|South Asia|Southeast Asia|Australasia and Oceania|Global',
'sector':'Agriculture|Forestry|Fisheries|Public Health|Finance|Energy Systems|Water Systems|Tourism|Recreation|Conservation|Disaster Response|Transport|Coastal Infrastructure|Livestock|Urban Infrastructure and Housing',
'actor':'Farmer|Fisher|Pastoralist|National Government|Local or State Government|Business|Individual or Household|Resource Manager|Utility or Infrastructure Planner|NGO|Insurer',
'loss_type':'Match expected climate|Threshold|Investment against future damage|Portfolio|Insurance|Post-event coping and recovery',
'weather_general':'Temperature|Precipitation|Wind Speed|Sea-Level|Streamflow|Aridity|Flooding|Storms and Cyclones|Snow and Ice|Salinity|Fire Weather|Humidity',
'weather_forecast_timescale':'days to weeks|subseasonal|seasonal|annual|decadal|long-term|NA','weather_extreme_central':'Extreme|Central Tendency|Mixed'}
CAT={k:v.split('|') for k,v in CAT.items()}
ONE={'time_horizon':VT['time_horizon'],'decision_status':['Observed','Modelled','Proposed'],'loss_status':['Described','Partly inferred','Inferred'],
'time_status':['Described','Partly inferred','Inferred'],'weather_status':['Described','Partly inferred','Inferred'],'confidence':S5}
K="region country subnational sector actor decision_description outcome_metric loss_type loss_details loss_numerics cost_function time_horizon risk_aversion discount_rate moderating_variables weather_influence constraints_barriers weather_general weather_specific weather_forecast_timescale weather_metric_timescale weather_data_timescale weather_extreme_central decision_status loss_status time_status weather_status confidence notes".split()
def n(s): return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',s)).lower()
def bare(s): return re.sub(r'\s*\((?:partly )?inferred\)','',str(s)).strip()
def pages(i):
    p=re.split(r'===== PDF PAGE (\d+) =====',open(f'{B}/papers/{i}.txt').read()); return {int(p[k]):p[k+1] for k in range(1,len(p),2)}
def check(i,d):
    e=[]; 
    if not isinstance(d.get('included'),bool): return ['included must be true or false']
    if not str(d.get('study_notes','')).strip(): e.append('study_notes empty')
    for k in ('authors','date','title','journal','doi'):
        if not str(d.get('citation',{}).get(k,'')).strip(): e.append(f'citation.{k} empty')
    if not d['included']: return e+(['excluded study must have no rows'] if d.get('rows') else [])
    if d.get('study_confidence') not in S5: e.append(f'study_confidence must be one of {S5}')
    if not d.get('rows'): e.append('included study has no rows')
    pg={k:n(v) for k,v in pages(i).items()}
    for j,r in enumerate(d.get('rows') or [],1):
        for k in K:
            if not str(r.get(k) if r.get(k) is not None else '').strip(): e.append(f'row {j}: {k} empty')
        for k,v in CAT.items():
            for x in bare(r.get(k,'')).split('; '):
                if x.strip() not in v and not x.startswith('New: '): e.append(f'row {j}: {k}: {x!r} is not a listed category (add "New: " only if none fits)')
        for k,v in ONE.items():
            if bare(r.get(k,'')) not in v: e.append(f'row {j}: {k} must be exactly one of {v}, is {r.get(k)!r}')
        c=str(r.get('country'))
        if c!='NA' and not all(re.fullmatch('[A-Z]{3}',x) for x in c.split('; ')): e.append(f'row {j}: country must be ISO3 codes joined with "; "')
        ev=r.get('evidence') or {}
        if not ev.get('decision'): e.append(f'row {j}: evidence.decision needs a quote')
        for f in ('decision','loss','time','weather'):
            for z in ev.get(f) or []:
                try: p=int(z['page']); t=n(z['quote'])
                except Exception: e.append(f'row {j}: evidence.{f} malformed'); continue
                if t and t in pg.get(p,'')+pg.get(p+1,''): continue
                at=[a for a,b in pg.items() if t and t in b]
                if at: z['page']=at[0]; continue
                e.append(f'row {j}: evidence.{f}: this quote is not in the text: {z["quote"][:120]!r}')
    return e
def log(**k):
    with L: open(f'{B}/logs/run.jsonl','a').write(json.dumps({'t':time.strftime('%F %T'),**k})+'\n')
def call(text,effort,resume=None):
    c=['claude','-p','--model','claude-opus-5-5','--effort',effort,'--tools','','--setting-sources','','--strict-mcp-config','--disable-slash-commands','--system-prompt-file',f'{B}/system.md','--output-format','stream-json','--verbose']
    if resume: c+=['--resume',resume]
    env={k:v for k,v in os.environ.items() if not k.startswith(('ANTHROPIC_','CLAUDECODE','CLAUDE_CODE_'))}; env['CLAUDE_CODE_MAX_OUTPUT_TOKENS']='64000'; env['FORCE_PROMPT_CACHING_5M']='1'
    r=subprocess.run(c,input=text,capture_output=True,text=True,cwd=f'{B}/empty',env=env,timeout=1800); res=None
    for l in r.stdout.splitlines():
        try: m=json.loads(l)
        except ValueError: continue
        if m.get('type')=='rate_limit_event':
            x=m['rate_limit_info']; w=(x.get('unifiedWindows') or {}).get('seven_day',{}).get('utilization')
            if w is not None: state['week']=w
            u=x.get('unifiedWindows') or {}; f=u.get('five_hour',{})
            if f.get('utilization') is not None: state['five']=f['utilization']; state['five_reset']=f.get('resetsAt',0)
            state['week_reset']=u.get('seven_day',{}).get('resetsAt',state['week_reset'])
            with L: json.dump({'t':time.time(),'week':state['week'],'week_reset':state['week_reset'],'five':state['five'],'five_reset':state['five_reset'],'status':x.get('status'),'type':x.get('rateLimitType')},open(f'{B}/logs/limits.json','w'))
            if x.get('status')=='rejected': state['stop']=f"plan limit hit ({x.get('rateLimitType')}), resets {time.strftime('%F %H:%M',time.localtime(x.get('resetsAt',0)))}"
        if m.get('type')=='result': res=m
    if not res or res.get('is_error'): raise RuntimeError((res or {}).get('result') or r.stderr[-400:] or 'no result')
    return res
def parse(s):
    a,b=s.find('{'),s.rfind('}'); return json.loads(s[a:b+1])
def one(i,meta,a):
    if os.path.exists(f'{B}/out/{i}.json') or state['stop']: return
    if state['week']>=a.cap: state['stop']=f"week at {state['week']:.0%}, cap {a.cap:.0%}"; return
    if a.reserve_after and state['five_reset']>a.reserve_after and state['five']>=a.cap5: state['stop']=f"reserve kept: five-hour window at {state['five']:.0%}, cap {a.cap5:.0%}"; return
    if a.until and time.time()>a.until: state['stop']='time is up'; return
    m=meta[i]; cost=0; tok=0; t0=time.time()
    q=f"GAMI record: {m['authors']} ({m['year']}). {m['title']}. {m['journal']}. DOI {m['doi']}\n\n<study>\n{open(f'{B}/papers/{i}.txt').read()}\n</study>\n\nScreen and code this study. Answer with the JSON object only."
    try:
        r=call(q,a.effort); cost+=r['total_cost_usd']; tok+=r['usage']['output_tokens']; sid=r['session_id']; tries=0
        while True:
            try: d=parse(r['result']); e=check(i,d)
            except ValueError as x: d=None; e=[f'not valid JSON: {x}']
            if not e or tries==2: break
            tries+=1
            if d: msg='A script found these problems:\n- '+'\n- '.join(e[:60])+'\n\nAnswer with the corrections only, as one JSON list of {"row": <number, or 0 for a study-level key>, "key": "<field; for a quote evidence.decision, evidence.loss, evidence.time or evidence.weather>", "value": <the whole new value>}. A quote must be copied exactly from the text; give [] if there is none.'
            else: msg='That was not valid JSON ('+e[0]+'). Answer with the whole JSON object again, valid this time.'
            r=call(msg,'low',sid); cost+=r['total_cost_usd']; tok+=r['usage']['output_tokens']; sid=r['session_id']
            if d:
                s=r['result']
                for c in json.loads(s[s.find('['):s.rfind(']')+1]):
                    t=d if not c['row'] else d['rows'][c['row']-1]; k=c['key'].split('.')
                    for x in k[:-1]: t=t.setdefault(x,{})
                    t[k[-1]]=c['value']
                r={'result':json.dumps(d)}
        if d is None: raise RuntimeError(e[0])
        d['id']=i; d['problems']=e; d['model']='claude-opus-5-5'
        json.dump(d,open(f'{B}/out/{i}.tmp','w'),ensure_ascii=False,indent=1); os.rename(f'{B}/out/{i}.tmp',f'{B}/out/{i}.json')
        log(id=i,ok=True,included=d['included'],rows=len(d['rows']),problems=e,fixes=tries,cost=round(cost,3),out=tok,sec=round(time.time()-t0),week=state['week']); state['fails']=0
    except Exception as x:
        log(id=i,ok=False,error=str(x)[:400],cost=round(cost,3),week=state['week']); state['fails']+=1
        if re.search(r'(?i)(usage|session|weekly) limit|hit your limit',str(x)): state['stop']=str(x)[:200]
        elif state['fails']>=8: state['stop']='8 failures in a row: '+str(x)[:200]
        else: time.sleep(20)
if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--ids'); p.add_argument('--all',action='store_true'); p.add_argument('-j',type=int,default=6); p.add_argument('--cap',type=float,default=.75); p.add_argument('--effort',default='high'); p.add_argument('--after',type=int,default=0); p.add_argument('--cap5',type=float,default=.70); p.add_argument('--reserve-after',type=int,default=0); p.add_argument('--until',type=int,default=0); a=p.parse_args()
    meta={m['id']:m for m in json.load(gzip.open(f'{B}/all.json.gz'))}
    ids=a.ids.split(',') if a.ids else sorted((x[:-4] for x in os.listdir(f'{B}/papers')),key=lambda x:hashlib.md5(x.encode()).hexdigest())
    while time.time()<a.after: time.sleep(30)
    log(start=len(ids),cap=a.cap,j=a.j)
    with ThreadPoolExecutor(a.j) as ex: list(ex.map(lambda i:one(i,meta,a),ids))
    log(end=True,stop=state['stop'],done=len([f for f in os.listdir(f'{B}/out') if f.endswith('.json')])); print('stopped:' ,state['stop'],'done',len(os.listdir(f'{B}/out')))
