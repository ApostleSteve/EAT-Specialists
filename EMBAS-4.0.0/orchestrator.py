#!/usr/bin/env python3
"""EMBAS 2.0: dependency orchestration, role contracts and explicit worker adapters.
Local mode rehearses contracts, never performs the underlying engineering task.
"""
import argparse, concurrent.futures as cf, hashlib, json, os, subprocess, sys, time
from pathlib import Path
from embas import R,D,F,route,ROOT

def digest(s): return hashlib.sha256(s.encode()).hexdigest()
def fusion(brief):
 if not isinstance(brief,str): raise ValueError('Brief must be text')
 lines=brief.splitlines(); unique=list(dict.fromkeys(x for x in lines if x.strip()))
 return {'original':brief,'sha256':digest(brief),'working_outline':'\n'.join(unique),'removed_exact_duplicate_or_blank_lines':len(lines)-len(unique),'review_required':True,'rule':'Original is authoritative; outline is not a semantic replacement.'}
def role_title(kind, department=None, facility=None):
 if department:
  title=D[department].get('role_titles',{}).get(kind)
 elif facility and kind=='archangel':
  title=F[facility].get('supervisor_title')
 else:
  title=None
 return {'title':title} if title else {}

def catalog():
 roles=[{'id':'MASTER','kind':'master','parent':None},{'id':'TASKFUSION','kind':'intake','parent':'MASTER'}]
 for f in F: roles.append({'id':'ARCH-'+f,'kind':'archangel','parent':'MASTER','facility':f,**role_title('archangel',facility=f)})
 for d,x in D.items():
  for prefix,kind,parent in [('ANG','angel','ARCH-'+x['facility']),('EXEC','execution','ANG-'+d),('VERIFY','verification','ANG-'+d)]:
   roles.append({'id':prefix+'-'+d,'kind':kind,'parent':parent,'department':d,'facility':x['facility'],**role_title(kind,department=d)})
 return roles

def make_plan(brief,ids=(),all_departments=False):
 fused=fusion(brief)
 r=route(brief, list(D) if all_departments else ids)
 if r['state']=='registry-ready': return {'state':'registry-ready','version':R['version'],'entities':len(catalog()),'departments':len(D),'facilities':len(F),'external_execution':False,'competency_certified':False}
 selected={x['id'] for x in r['delivery']+r['audit']}; nodes={}
 def add(id,kind,deps=(),**extra): nodes[id]={'id':id,'kind':kind,'depends_on':list(deps),**extra,**role_title(kind,**extra)}
 add('TASKFUSION','intake'); add('MASTER','master',['TASKFUSION'])
 delivery_arch=[]
 for f in F:
  if f=='F6': continue
  members=sorted(d for d in selected if D[d]['facility']==f)
  if not members: continue
  for d in members:
   add('ANG-'+d,'angel',['MASTER'],department=d,facility=f)
   add('EXEC-'+d,'execution',['ANG-'+d],department=d,facility=f)
   add('VERIFY-'+d,'verification',['EXEC-'+d],department=d,facility=f)
  add('ARCH-'+f,'archangel',['VERIFY-'+d for d in members],facility=f);delivery_arch.append('ARCH-'+f)
 audit_members=sorted(d for d in selected if D[d]['facility']=='F6')
 for d in audit_members:
  add('ANG-'+d,'angel',delivery_arch or ['MASTER'],department=d,facility='F6')
  add('EXEC-'+d,'execution',['ANG-'+d],department=d,facility='F6')
  add('VERIFY-'+d,'verification',['EXEC-'+d],department=d,facility='F6')
 if audit_members: add('ARCH-F6','archangel',['VERIFY-'+d for d in audit_members],facility='F6')
 add('RELEASE','human-gate',(['ARCH-F6'] if audit_members else delivery_arch) or ['MASTER'])
 return {'state':'proposed-plan','version':R['version'],'fusion':fused,'selected_departments':sorted(selected),'unclassified':r['unclassified'],'all_entities_registered':len(catalog()),'nodes':nodes,'routing_requires_review':True,'external_execution':False}

def run(plan,workers=8,adapter=None,audit_adapter=None,timeout=30,approved=False,ledger=None):
 if plan.get('state')!='proposed-plan': raise ValueError('A scoped plan is required')
 if not 1<=workers<=32 or not 0<timeout<=600: raise ValueError('Invalid concurrency or timeout')
 if adapter and not approved: raise ValueError('Explicit approval required for live adapter execution')
 if adapter and audit_adapter and Path(adapter).resolve()==Path(audit_adapter).resolve(): raise ValueError('Audit adapter must be distinct; human independence must also be verified')
 if adapter and any(n.get('facility')=='F6' for n in plan['nodes'].values()) and not audit_adapter: raise ValueError('Separate audit adapter required')
 nodes=plan['nodes']; pending=set(nodes); results={}; futures={}; events=[]; started=time.perf_counter()
 def record(n,res):
  results[n]=res; events.append({'sequence':len(events)+1,'node':n,**res})
  if ledger:
   with open(ledger,'a',encoding='utf8') as f: f.write(json.dumps(events[-1],ensure_ascii=False)+'\n'); f.flush(); os.fsync(f.fileno())
 def work(n,parents):
  node=nodes[n]; kind=node['kind']; department=D.get(node.get('department')); facility=F.get(node.get('facility'))
  if kind=='human-gate': return {'status':'awaiting-human','message':'No automated release or certification.'}
  request={'job':plan['fusion']['sha256'],'node':node,'brief':plan['fusion']['original'],'outline':plan['fusion']['working_outline'],'department':department,'facility':facility,'prior_results':parents,'authorization':'Do not perform consequential external actions without separate approval.'}
  if not adapter or kind in ('intake','master'):
   return {'status':'ok','mode':'contract-rehearsal' if not adapter else 'local-planning','output':{'role':n,'required_output':(department or {}).get('output',(facility or {}).get('handoff','Preserve requirements and coordinate work'))},'engineering_executed':False}
  executable=audit_adapter if node.get('facility')=='F6' else adapter
  try:
   p=subprocess.run([str(Path(executable).resolve())],input=json.dumps(request),text=True,capture_output=True,timeout=timeout,check=False)
   if p.returncode: return {'status':'failed','message':f'Worker exit {p.returncode}'}
   v=json.loads(p.stdout)
   if not isinstance(v,dict) or v.get('status')!='ok' or v.get('node')!=n or v.get('job')!=request['job'] or not isinstance(v.get('output'),dict) or not v['output']: return {'status':'failed','message':'Invalid worker response contract'}
   return {'status':'ok','mode':'adapter-reported','output':v['output'],'engineering_executed':'unverified','notice':'Worker claims require independent evidence review.'}
  except (OSError,ValueError,subprocess.TimeoutExpired) as e: return {'status':'failed','message':type(e).__name__}
 with cf.ThreadPoolExecutor(max_workers=workers) as pool:
  while pending or futures:
   progress=False
   for n in sorted(pending):
    deps=nodes[n]['depends_on']
    if not all(d in results for d in deps): continue
    if any(results[d]['status']!='ok' for d in deps): record(n,{'status':'blocked','message':'Dependency did not pass'});pending.remove(n);progress=True;continue
    if len(futures)>=workers: continue
    futures[pool.submit(work,n,{d:results[d] for d in deps})]=n;pending.remove(n);progress=True
   if futures:
    done,_=cf.wait(futures,return_when=cf.FIRST_COMPLETED)
    for f in done:
     n=futures.pop(f)
     try: record(n,f.result())
     except Exception as e: record(n,{'status':'failed','message':type(e).__name__})
   elif pending and not progress: raise ValueError('Dependency graph is cyclic or incomplete')
 return {'mode':'adapter' if adapter else 'rehearsal','elapsed_ms':round((time.perf_counter()-started)*1000,3),'events':events,'counts':{s:sum(v['status']==s for v in results.values()) for s in ('ok','failed','blocked','awaiting-human')},'release_ready':False}

def main():
 p=argparse.ArgumentParser();p.add_argument('action',choices=['status','plan','rehearse','execute','catalog']);p.add_argument('brief',nargs='?',default='');p.add_argument('--all',action='store_true');p.add_argument('--department',action='append',default=[]);p.add_argument('--workers',type=int,default=8);p.add_argument('--adapter');p.add_argument('--audit-adapter');p.add_argument('--approve-adapter',action='store_true');p.add_argument('--ledger',type=Path);p.add_argument('--timeout',type=float,default=30);a=p.parse_args()
 try:
  if a.action=='catalog': out=catalog()
  else:
   plan=make_plan(a.brief,a.department,a.all)
   if a.action=='status': out=make_plan('')
   elif a.action=='plan': out=plan
   else:
    if a.action=='execute' and not a.adapter: raise ValueError('Provide an authorized adapter executable')
    out=run(plan,a.workers,a.adapter if a.action=='execute' else None,a.audit_adapter,a.timeout,a.approve_adapter,a.ledger)
  print(json.dumps(out,indent=2,ensure_ascii=False));return 2 if isinstance(out,dict) and out.get('counts',{}).get('failed',0) else 0
 except (ValueError,OSError) as e: print(str(e),file=sys.stderr);return 2
if __name__=='__main__': raise SystemExit(main())
