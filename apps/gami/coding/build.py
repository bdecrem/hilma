#!/usr/bin/env python3
"""Fills Fran's V3 template from out/*.json. build.py <out.xlsx>. Needs openpyxl."""
import json,gzip,sys,os,re,copy
from openpyxl import load_workbook
from openpyxl.styles import Alignment,Font
B=os.path.dirname(os.path.abspath(__file__)); meta=json.load(gzip.open(f'{B}/all.json.gz'))
wb=load_workbook(f'{B}/template.xlsx'); ws=wb['Data Sheet']; sc=wb['Study Confidence']
num=lambda x:int(x) if re.fullmatch(r'\d+',str(x)) else x
ILL=re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f]')
def cl(v):
    if isinstance(v,str):
        v=ILL.sub('',v).strip()
        if v[:1] in '=+-@' and len(v)>1 and v[0]=='=': v=' '+v
    return v
def ev(st,l): return st+''.join(f". p. {z['page']}"+(f" ({z['where']})" if z.get('where') else '')+': "'+re.sub(r'\s+',' ',z['quote']).strip()+'"' for z in l or [])
COL="region country subnational sector actor decision_description outcome_metric loss_type loss_details loss_numerics cost_function time_horizon risk_aversion discount_rate moderating_variables weather_influence constraints_barriers weather_general weather_specific weather_forecast_timescale weather_metric_timescale weather_data_timescale weather_extreme_central".split()
r=4; s=2; wrap=Alignment(wrap_text=True,vertical='top'); new={}; inc=exc=nt=left=prob=0
def put(w,row,vals):
    for c,v in enumerate(vals,1): x=w.cell(row,c,cl(v)); x.alignment=wrap
for m in meta:
    i=m['id']; p=f'{B}/out/{i}.json'
    if not os.path.exists(f'{B}/papers/{i}.txt'): put(sc,s,[num(i),'Excluded','NA','Not screened: no readable full text of this study was available.']); s+=1; nt+=1; continue
    if not os.path.exists(p): put(sc,s,[num(i),'Not yet coded','NA','Not coded yet: this study is still waiting its turn.']); s+=1; left+=1; continue
    d=json.load(open(p)); prob+=bool(d['problems'])
    put(sc,s,[num(i),'Included' if d['included'] else 'Excluded',d['study_confidence'] if d['included'] else 'NA',d['study_notes']]); s+=1
    if not d['included']: exc+=1; continue
    inc+=1; c=d['citation']
    for j,x in enumerate(d['rows'],1):
        e=x['evidence']
        for k in COL:
            for z in re.findall(r'New: ([^;]+)',str(x[k])): new.setdefault(k,{}).setdefault(re.sub(r'\s*\(inferred\)','',z).strip(),[]).append(i)
        put(ws,r,[num(i),f'{i}.{j}',c['authors'],num(c['date']),c['title'],c['journal'],c['doi'],d['study_methodology']]+[str(x[k]).replace('New: ','') for k in COL]+
          [ev(x['decision_status'],e.get('decision')),ev(x['loss_status'],e.get('loss')),ev(x['time_status'],e.get('time')),ev(x['weather_status'],e.get('weather')),x['confidence'],x['notes']]); r+=1
for c,w in zip('ABCD',(16,20,26,110)): sc.column_dimensions[c].width=w
for c in 'NQRSWXYAK': pass
for c,w in {'E':34,'F':22,'H':34,'N':44,'O':24,'P':24,'Q':60,'R':50,'S':36,'U':24,'W':36,'X':32,'Y':34,'AF':44,'AG':44,'AH':34,'AI':44,'AK':40}.items(): ws.column_dimensions[c].width=w
ws.auto_filter.ref=f'A3:AK{r-1}'; sc.auto_filter.ref=f'A1:D{s-1}'
wb.save(sys.argv[1])
print(f'{r-4} decisions, {inc} included, {exc} excluded, {nt} without text, {left} not coded yet, {prob} with open problems'); print(json.dumps({k:{z:len(v) for z,v in a.items()} for k,a in new.items()},indent=1,ensure_ascii=False)[:3000])
