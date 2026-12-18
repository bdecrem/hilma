#!/usr/bin/env python3
"""Runs run.py unattended on one plan until a set time, and keeps a status file a person can read without Claude.
night.py --until '2026-12-18 09:45' --reserve-after '2026-12-18 08:00' [-j 6] [--week-cap 0.93] [--cap5 0.70]
         [--mini admin@100.95.51.98:GAMI/coding-full-2026-12-17/] [--repo ~/Documents/hilma] [--status ~/Desktop/gami/STATUS.txt]
When a five-hour window fills it waits for the reset and starts run.py again. It stops for good at --until, at the weekly
cap, or when the window that is still open at --reserve-after reaches --cap5. After every stop it copies out/ and logs/
to the mini and pushes a counts-only PROGRESS.md. Start it with: caffeinate -i nohup python3 night.py ... &"""
import json,os,sys,time,subprocess,threading,argparse
B=os.path.dirname(os.path.abspath(__file__)); ex=os.path.expanduser
p=argparse.ArgumentParser(); p.add_argument('--until',required=True); p.add_argument('--reserve-after',required=True); p.add_argument('-j',type=int,default=6)
p.add_argument('--week-cap',type=float,default=.93); p.add_argument('--cap5',type=float,default=.70); p.add_argument('--mini',default='admin@100.95.51.98:GAMI/coding-full-2026-12-17/')
p.add_argument('--repo',default='~/Documents/hilma'); p.add_argument('--status',default='~/Desktop/gami/STATUS.txt'); p.add_argument('--every',type=int,default=600); a=p.parse_args()
ep=lambda s:int(time.mktime(time.strptime(s,'%Y-%m-%d %H:%M'))); UNTIL=ep(a.until); RES=ep(a.reserve_after); hm=lambda t:time.strftime('%a %H:%M',time.localtime(t)) if t else '?'
S={'state':'starting','note':'','sync':'not yet','push':'not yet','start':None}
def done(): return len([f for f in os.listdir(f'{B}/out') if f.endswith('.json')])
TOTAL=len([f for f in os.listdir(f'{B}/papers') if f.endswith('.txt')])
def lim():
    try: return json.load(open(f'{B}/logs/limits.json'))
    except Exception: return {}
def recent():
    ok=[];err=''
    try:
        for l in open(f'{B}/logs/run.jsonl').read().splitlines()[-400:]:
            m=json.loads(l)
            if 'id' not in m: continue
            t=time.mktime(time.strptime(m['t'],'%Y-%m-%d %H:%M:%S'))
            if m.get('ok'): ok.append(t)
            else: err=f"{m['t']} {m['id']}: {m.get('error','')[:160]}"
    except Exception as x: err=f'log unreadable: {x}'
    return len([t for t in ok if t>time.time()-3600]),err
SL=threading.Lock()
def status():
  with SL:
   try: _status()
   except Exception as x: print('status failed',x,flush=True)
def _status():
    d=done(); l=lim(); h,err=recent()
    if S['start'] is None: S['start']=d
    t=f"""GAMI coding for Fran, on this MacBook Air   (written {time.strftime('%a %b %d %H:%M')}, rewritten every {a.every//60} minutes)

Now:            {S['state']}{('  ' + S['note']) if S['note'] else ''}
Studies done:   {d} of {TOTAL}   ({d-S['start']} since this started, {TOTAL-d} left)
Last hour:      {h} studies
Week used:      {l.get('week',0):.0%}   (the job stops at {a.week_cap:.0%}; the week resets {hm(l.get('week_reset'))})
5-hour window:  {l.get('five',0):.0%} used, resets {hm(l.get('five_reset'))}   (read {hm(l.get('t'))})
Stops for good: {hm(UNTIL)}; a window still open at {hm(RES)} is used only to {a.cap5:.0%}
Copy to mini:   {S['sync']}
Pushed counts:  {S['push']}
Last failure:   {err or 'none'}

If Claude is locked out, by hand in Terminal:
  1. is it running?   pgrep -fl night.py      (stop it: pkill -f night.py; pkill -f run.py)
  2. copy results:    {('rsync -a '+B+'/out '+B+'/logs '+a.mini) if a.mini else ('tar czf ~/Desktop/gami/results.tar.gz -C '+B+' out logs  &&  tailscale file cp ~/Desktop/gami/results.tar.gz <other computer>:')}
  3. the other computer then follows apps/gami/coding/NEXT-STEPS.md from step 1; finished studies are skipped.
"""
    os.makedirs(os.path.dirname(ex(a.status)),exist_ok=True); open(ex(a.status)+'.tmp','w').write(t); os.replace(ex(a.status)+'.tmp',ex(a.status))
def tick():
    while True:
        try: status()
        except Exception as x: print('status failed',x,flush=True)
        time.sleep(a.every)
def sh(c,**k): return subprocess.run(c,capture_output=True,text=True,timeout=900,**k)
def save():
    try:
      if not a.mini: S['sync']=f'not used; the results stay in {B}/out on this computer'
      else: r=sh(['rsync','-a','-e','ssh -o BatchMode=yes -o ConnectTimeout=15',f'{B}/out',f'{B}/logs',a.mini]); S['sync']=f"{hm(time.time())} ok" if r.returncode==0 else f"{hm(time.time())} FAILED: {r.stderr.strip()[-160:]}"
    except Exception as x: S['sync']=f'{hm(time.time())} FAILED: {x}'
    try:
        R=ex(a.repo); f='apps/gami/coding/PROGRESS.md'; d=done(); l=lim()
        open(f'{R}/{f}','w').write(f"# GAMI coding for Fran: progress\n\nWritten by night.py on the MacBook Air, {time.strftime('%Y-%m-%d %H:%M')}.\n\n- Studies done: **{d} of {TOTAL}** ({TOTAL-d} left)\n- State: {S['state']} {S['note']}\n- This plan: week {l.get('week',0):.0%} used\n- Results: {('in the work folder on the mini (see NEXT-STEPS.md), last copied '+S['sync']) if a.mini else 'on the MacBook Air in ~/gami-coding-2026-12-17/out, not yet copied anywhere else'}\n")
        sh(['git','add',f],cwd=R); r=sh(['git','commit','-q','-m',f'GAMI coding: {d} of {TOTAL} studies done (written by night.py)\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>','--',f],cwd=R)
        r=sh(['git','push','-q'],cwd=R)
        if r.returncode: sh(['git','pull','-q','--rebase','--autostash'],cwd=R); r=sh(['git','push','-q'],cwd=R)
        S['push']=f"{hm(time.time())} ok ({d})" if r.returncode==0 else f"{hm(time.time())} FAILED: {r.stderr.strip()[-160:]}"
    except Exception as x: S['push']=f'{hm(time.time())} FAILED: {x}'
    status()
threading.Thread(target=tick,daemon=True).start(); odd=0
while True:
    if time.time()>=UNTIL: S['state']='STOPPED'; S['note']='time is up'; break
    if done()>=TOTAL: S['state']='FINISHED'; S['note']='every study is coded'; break
    S['state']='RUNNING'; S['note']=f'{a.j} studies at a time'; status(); n0=done()
    subprocess.run([sys.executable,f'{B}/run.py','--all','-j',str(a.j),'--cap',str(a.week_cap),'--cap5',str(a.cap5),'--reserve-after',str(RES),'--until',str(UNTIL)],stdout=open(f'{B}/logs/night.out','a'),stderr=subprocess.STDOUT)
    stop=''
    try: stop=[json.loads(x) for x in open(f'{B}/logs/run.jsonl').read().splitlines()[-5:] if '"end"' in x][-1].get('stop') or ''
    except Exception: pass
    l=lim(); S['state']='SAVING'; S['note']=stop[:120]; save()
    if stop.startswith('week at') or l.get('week',0)>=a.week_cap or (l.get('status')=='rejected' and 'seven' in str(l.get('type'))): S['state']='STOPPED'; S['note']=f"weekly reserve reached ({l.get('week',0):.0%})"; break
    if stop.startswith('reserve kept'): S['state']='STOPPED'; S['note']=stop; break
    if stop=='time is up': continue
    if l.get('five',0)>=.97 or 'five_hour' in stop or (l.get('status')=='rejected' and l.get('five_reset',0)>time.time()):
        w=min(l.get('five_reset',time.time()+600)+90,UNTIL); S['state']='WAITING'; S['note']=f"five-hour window full, starts again {hm(w)}"; status(); odd=0
        while time.time()<w: time.sleep(30)
        continue
    odd=0 if done()>n0 else odd+1
    if odd>=5: S['state']='STOPPED'; S['note']='run.py stopped five times without coding a study: '+stop[:120]; break
    S['state']='WAITING'; S['note']='run.py stopped ('+stop[:100]+'), trying again in 10 minutes'; status(); time.sleep(600)
save(); print('night.py ended:',S['state'],S['note'],flush=True)
