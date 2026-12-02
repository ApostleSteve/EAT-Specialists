#!/usr/bin/env python3
"""EMBAS 3: local evidence-producing DAG runner. No arbitrary command execution."""
import argparse, concurrent.futures, hashlib, json, os, shutil, sqlite3, tempfile, time, uuid, sys
if __name__=='__main__': sys.modules['sovereign']=sys.modules[__name__]
from pathlib import Path
from orchestrator import make_plan, catalog
from embas import ROOT, D, F, R

VERSION=R['version']
def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def canonical(x): return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False)
def key(x): return hashlib.sha256(canonical(x).encode()).hexdigest()
def filemap(p):
 p=Path(p); out={}
 for f in sorted(p.rglob('*')):
  if f.is_symlink(): raise ValueError('symlink rejected')
  if f.is_file(): out[f.relative_to(p).as_posix()]=sha(f)
 return out

def verify(p, expected):
 try: return bool(expected) and filemap(p)==expected
 except (OSError,ValueError): return False

def connect(base):
 db=sqlite3.connect(base/'command-centre.sqlite',timeout=30);db.execute('PRAGMA journal_mode=WAL');db.executescript('CREATE TABLE IF NOT EXISTS events (run TEXT, seq INTEGER, node TEXT, state TEXT, detail TEXT, PRIMARY KEY(run,seq)); CREATE TABLE IF NOT EXISTS knowledge (id TEXT PRIMARY KEY, record TEXT);');return db

def validate(nodes, operations):
 if not isinstance(nodes,dict) or not nodes: raise ValueError('Empty graph')
 for n,v in nodes.items():
  if not n or not n.replace('-','').replace('_','').isalnum() or v['op'] not in operations: raise ValueError('Unknown or invalid node')
  if not isinstance(v['deps'],list) or len(set(v['deps']))!=len(v['deps']) or n in v['deps'] or not set(v['deps'])<=nodes.keys(): raise ValueError('Invalid dependencies')
  if not v.get('department') in D: raise ValueError('Unknown department')
  if (D[v['department']]['facility']=='F6') != operations[v['op']]['audit']: raise ValueError('Audit boundary mismatch')
  if operations[v['op']]['audit'] and (not v['deps'] or any(operations[nodes[d]['op']]['audit'] for d in v['deps'])): raise ValueError('Audit must inspect delivery evidence')
  if not operations[v['op']]['audit'] and any(operations[nodes[d]['op']]['audit'] for d in v['deps']): raise ValueError('Delivery cannot depend on audit result in this release graph')
 visited=set()
 while len(visited)<len(nodes):
  ready={n for n,v in nodes.items() if n not in visited and set(v['deps'])<=visited}
  if not ready: raise ValueError('Cyclic graph')
  visited|=ready
 for n,v in nodes.items():
  if not operations[v['op']]['audit'] and not any(n in a['deps'] and operations[a['op']]['audit'] for a in nodes.values()): raise ValueError('Delivery lacks direct audit coverage')

def choose_model(requirement, providers):
 # Selection only: no implicit API call or switching. Unknown estimates are disallowed.
 if requirement.get('kind')=='deterministic': return {'selected':'local-tool','requires_approval':False}
 eligible=[p for p in providers if p.get('approved') is True and p.get('evaluated') is True and p.get('quality',-1)>=requirement.get('min_quality',1) and 0<=p.get('cost',-1)<=requirement.get('max_cost',0) and (not requirement.get('local_only') or p.get('local') is True)]
 if not eligible: return {'selected':None,'requires_approval':True,'reason':'No approved evaluated provider meets constraints'}
 p=min(eligible,key=lambda p:(p['cost'],p.get('latency_ms',float('inf')),p['id']));return {'selected':p['id'],'requires_approval':True,'reason':'Proposal only; no inference dispatched'}

def run(nodes,base,brief,workers=4,attempts=2,stop=None):
 from pilot_ops import OPS
 validate(nodes,OPS)
 if not 1<=workers<=16 or not 1<=attempts<=3: raise ValueError('invalid limits')
 base=Path(base).resolve();base.mkdir(parents=True,exist_ok=True);runid=uuid.uuid4().hex;root=base/'runs'/runid;root.mkdir(parents=True);cache=base/'cache';cache.mkdir(exist_ok=True);db=connect(base);events=[];results={};start=time.perf_counter();fusion=make_plan(brief).get('fusion')
 if not fusion: db.close();raise ValueError('Nonempty task brief required')
 (root/'brief.json').write_text(canonical(fusion))
 # Cache namespace includes current implementation and fixture sources plus tool versions.
 sources={p.name:sha(p) for p in (ROOT/'sovereign.py',ROOT/'pilot_ops.py',ROOT/'pilot_audit.py',ROOT/'registry.json')}
 sources['fixtures']=filemap(ROOT/'pilots'); from pilot_ops import tool_versions
 fingerprint=key({'sources':sources,'tools':tool_versions()})
 def event(n,state,detail):
  e={'seq':len(events)+1,'node':n,'state':state,'detail':detail};events.append(e);db.execute('INSERT INTO events VALUES (?,?,?,?,?)',(runid,e['seq'],n,state,canonical(detail)));db.commit()
 def work(n):
  v=nodes[n];op=OPS[v['op']]; dest=root/n; deps={d:root/d for d in v['deps']}; manifest={d:results[d]['files'] for d in deps}
  if any(not verify(deps[d],manifest[d]) for d in deps): return {'state':'failed','error':'Dependency integrity check failed'}
  cachekey=key({'version':fingerprint,'op':v['op'],'input':v.get('input',{}),'deps':manifest,'brief':fusion['sha256']});cp=cache/cachekey
  # Audit runs fresh, even when delivery is reused.
  if op['cache'] and cp.is_dir():
   try:
    expected=json.loads((cp/'manifest.json').read_text());
    if verify(cp/'files',expected):
     shutil.copytree(cp/'files',dest)
     if verify(dest,expected): return {'state':'ok','files':expected,'cached':True,'attempts':0}
     shutil.rmtree(dest)
   except (ValueError,OSError): pass
  for a in range(1,attempts+1):
   stage=Path(tempfile.mkdtemp(prefix='stage-',dir=root))
   try:
    if stop and Path(stop).exists(): return {'state':'blocked','error':'Emergency stop requested'}
    op['fn'](stage,deps,v.get('input',{})); files=filemap(stage)
    if not files: raise ValueError('No evidence output')
    stage.rename(dest)
    if op['cache']:
     tmp=Path(tempfile.mkdtemp(prefix='cache-',dir=cache));shutil.copytree(dest,tmp/'files');(tmp/'manifest.json').write_text(canonical(files))
     try: tmp.rename(cp)
     except OSError: shutil.rmtree(tmp,ignore_errors=True)
    return {'state':'ok','files':files,'cached':False,'attempts':a}
   except (TimeoutError,InterruptedError) as e:
    if a==attempts or not op['retry']: return {'state':'failed','error':str(e),'attempts':a}
   except Exception as e: return {'state':'failed','error':f'{type(e).__name__}: {e}','attempts':a}
   finally: shutil.rmtree(stage,ignore_errors=True)
  return {'state':'failed','error':'attempts exhausted'}
 pending=set(nodes); futures={}
 try:
  with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
   while pending or futures:
    for n in sorted(pending):
     deps=nodes[n]['deps']
     if not all(d in results for d in deps): continue
     if (stop and Path(stop).exists()) or any(results[d]['state']!='ok' for d in deps):
      results[n]={'state':'blocked','error':'Stop or failed dependency'};event(n,'blocked',results[n]);pending.remove(n);continue
     if len(futures)>=workers: continue
     event(n,'started',{'department':nodes[n]['department'],'facility':D[nodes[n]['department']]['facility']});futures[pool.submit(work,n)]=n;pending.remove(n)
    if futures:
     done,_=concurrent.futures.wait(futures,return_when=concurrent.futures.FIRST_COMPLETED)
     for f in done:
      n=futures.pop(f)
      try: results[n]=f.result()
      except Exception as e: results[n]={'state':'failed','error':str(e)}
      event(n,results[n]['state'],results[n])
  clean=all(v['state']=='ok' and verify(root/n,v['files']) for n,v in results.items()) and len(results)==len(nodes)
  report={'version':VERSION,'run':runid,'elapsed_ms':round((time.perf_counter()-start)*1000,2),'nodes':results,'audit_checks_passed':clean,'release':'awaiting-human' if clean else 'held','certified_agents':0,'events':events}
  event('RELEASE',report['release'],{'automatic_release':False});(root/'report.json').write_text(json.dumps(report,indent=2))
  return report
 finally: db.close()

def record_assessment(base,record):
 # A reviewed competency record, not autonomous certification. Hash evidence inside base.
 base=Path(base).resolve(); required={'department','cycle','reviewer','builder','model','criteria','evidence','case_id'}
 if not required<=record.keys() or record['department'] not in D or type(record['cycle']) is not int or record['cycle'] not in (1,2,3): raise ValueError('Invalid assessment')
 if not all(isinstance(record[k],str) and record[k].strip() for k in ('reviewer','builder','model','case_id')) or record['reviewer'].strip().casefold()==record['builder'].strip().casefold(): raise ValueError('Separate named reviewer required')
 c=record['criteria'];e=record['evidence'];p=(base/e['path']).resolve()
 expected=set(json.loads((ROOT/'training'/(record['department']+'.json')).read_text())['cycles'][record['cycle']-1]['pass_criteria'])
 if not isinstance(c,dict) or set(c)!=expected: raise ValueError('All curriculum criteria required')
 if not p.is_relative_to(base) or not p.is_file() or sha(p)!=e['sha256'] or not isinstance(c,dict) or not c or any(type(v) is not int or v not in (0,1,2) for v in c.values()): raise ValueError('Invalid evidence or scores')
 result={**record,'criteria_passed':all(v==2 for v in c.values()),'certification':'human-review-required'}; db=connect(base)
 try: db.execute('INSERT OR IGNORE INTO knowledge VALUES (?,?)',(key(result),canonical(result)));db.commit()
 finally: db.close()
 return result

def remember_solution(base,record):
 # Explicit human approval and local artifact evidence; no automatic ingestion of briefs.
 base=Path(base).resolve(); required={'title','summary','department','reviewer','approved','evidence'}
 if not required<=record.keys() or record['approved'] is not True or record['department'] not in D or not all(isinstance(record[k],str) and record[k].strip() for k in ('title','summary','reviewer')): raise ValueError('Approved reviewed solution required')
 e=record['evidence'];p=(base/e['path']).resolve()
 if not p.is_relative_to(base) or not p.is_file() or sha(p)!=e['sha256']: raise ValueError('Evidence not verified')
 result={'kind':'reviewed-solution',**record};db=connect(base)
 try: db.execute('INSERT OR IGNORE INTO knowledge VALUES (?,?)',(key(result),canonical(result)));db.commit()
 finally: db.close()
 return result

def recall(base,query):
 base=Path(base).resolve();db=connect(base)
 try: records=[json.loads(x[0]) for x in db.execute('SELECT record FROM knowledge')]
 finally: db.close()
 out=[]
 for r in records:
  if r.get('kind')!='reviewed-solution' or query.casefold() not in (r['title']+' '+r['summary']).casefold(): continue
  p=(base/r['evidence']['path']).resolve()
  if p.is_relative_to(base) and p.is_file() and sha(p)==r['evidence']['sha256']: out.append(r)
 return out

def status():
 exercises=sum(len(json.loads((ROOT/'training'/f'{d}.json').read_text())['cycles']) for d in D)
 return {'version':VERSION,'facilities':len(F),'departments':len(D),'roles':len(catalog()),'skills':len(list((ROOT/'skills').glob('*/SKILL.md'))),'training_exercises':exercises,'model_connections':'not configured','certification':'not established','release':'human approval required'}
def main():
 p=argparse.ArgumentParser();p.add_argument('action',choices=['status','plan','pilot','dashboard','assess','tools','remember','recall']);p.add_argument('brief',nargs='?',default='');p.add_argument('--state',type=Path,default=Path('.embas-state'));p.add_argument('--workers',type=int,default=4);p.add_argument('--stop',type=Path);p.add_argument('--record',type=Path);a=p.parse_args()
 from pilot_ops import OPS, PILOT, tool_versions
 if a.action=='status': r=status()
 elif a.action=='plan': r=make_plan(a.brief)
 elif a.action=='tools': r={'tools':tool_versions(),'operations':{k:{x:v[x] for x in ('audit','retry','cache')} for k,v in OPS.items()}}
 elif a.action=='pilot': r=run(PILOT,a.state,a.brief or '/embas Execute the four local acceptance pilots: app, WordPress, media and asset automation',a.workers,stop=a.stop)
 elif a.action=='assess': r=record_assessment(a.state,json.loads(a.record.read_text()))
 elif a.action=='remember': r=remember_solution(a.state,json.loads(a.record.read_text()))
 elif a.action=='recall': r=recall(a.state,a.brief)
 else:
  a.state.mkdir(parents=True,exist_ok=True);db=connect(a.state);r={'runs':db.execute('SELECT run,state,count(*) FROM events GROUP BY run,state ORDER BY run,state').fetchall(),'assessment_records':db.execute('SELECT count(*) FROM knowledge').fetchone()[0]};db.close()
 print(json.dumps(r,indent=2));return 2 if r.get('release')=='held' else 0
if __name__=='__main__': raise SystemExit(main())
