#!/usr/bin/env python3
"""Offline planning and evidence validation; never runs external agents or certifies releases."""
import argparse, hashlib, json, re, sys
from pathlib import Path
from datetime import date
ROOT=Path(__file__).resolve().parent
R=json.loads((ROOT/'registry.json').read_text())
D=R['departments']; F=R['faculties']
ROUTES={
 'wordpress': ['D02','D03','D30','D33','D18','D56','D64','D67'],
 'application': ['D03','D19','D18','D31','D62','D64'],
 'automation': ['D24','D31','D32','D60','D65'],
 'graphics': ['D51','D53','D46','D68','D69'],
 'plugin': ['D03','D30','D18','D56','D63','D64'],
 'website': ['D51','D02','D03','D53','D18','D67','D68'],
 'interface': ['D02','D53','D44','D18','D67'],
 'illustration': ['D52','D44','D67','D77'],
 'bug': ['D54','D55','D03','D18','D62'],
 'refactor': ['D54','D55','D19','D18','D62'],
 'security': ['D14','D56','D57','D63'],
 'ai': ['D22','D24','D25','D28','D59','D60'],
 'data': ['D26','D27','D61','D58'],
 'media': ['D42','D46','D69'],
 'video': ['D42','D43','D46','D69'],
 'release': ['D33','D18','D64','D63'],
 'backup': ['D35','D66'],
 'robot': ['D39','D36','D48','D74'],
 'hardware': ['D37','D40','D48','D74'],
 'energy': ['D38','D75'],
 'finance': ['D04','D70'],
 'research': ['D12','D77'],
 'marketing': ['D08','D68'],
 'procurement': ['D47','D71'],
 'performance': ['D32','D50','D76'],
}
def route(brief, ids=()):
 original=brief
 brief=re.sub(r'^\s*[/$](?:embas|atlas)(?=\s|$)\s*','',brief,flags=re.I)
 if not brief.strip() and not ids: return {'version':R['version'],'state':'registry-ready','facilities':len(F),'departments':len(D),'audit_departments':sum(x['facility']=='F6' for x in D.values()),'external_execution':False}
 chosen=set(ids); unknown=chosen-set(D)
 if unknown: raise ValueError('Unknown departments: '+', '.join(sorted(unknown)))
 for k, vals in ROUTES.items():
  if re.search(r'\b'+re.escape(k)+r'(?:s|ing)?\b',brief,re.I): chosen.update(vals)
 for k,v in D.items():
  if (v['trigger'].lower() in brief.lower()
      or re.search(r'\b'+k+r'\b',brief,re.I)
      or re.search(r'\b'+v['facility']+r'\b',brief,re.I)
      or any(re.search(r'(?<!\w)'+re.escape(term)+r'(?!\w)',brief,re.I)
             for term in v.get('routing_terms',()))):
   chosen.add(k)
 if not chosen: chosen.update(['D10','D19']); unresolved=True
 else: unresolved=False
 chosen.update({D[k]['audit_programme'] for k in chosen if 'audit_programme' in D[k]})
 delivery=[D[k] for k in sorted(chosen) if D[k]['facility']!='F6']
 audit=[D[k] for k in sorted(chosen) if D[k]['facility']=='F6']
 return {'version':R['version'],'state':'proposed-plan','brief':original,'routing_requires_review':True,'unclassified':unresolved,'delivery':delivery,'audit':audit,'gates':['Define scope and acceptance criteria','Confirm permissions and dependencies','Execute authorized work and capture evidence','Independent review and remediation','Human release decision'],'external_execution':False}
def check(doc, base):
 errors=[]; blockers=[]; base=Path(base).resolve()
 if not isinstance(doc,dict): return {'valid':False,'release_ready':False,'errors':['Expected a JSON object'],'blockers':[]}
 for key in ('asset','version','scope','release_owner'):
  if not isinstance(doc.get(key),str) or not doc[key].strip(): errors.append('Missing '+key)
 rows=doc.get('controls'); seen=set()
 if not isinstance(rows,list) or not rows: errors.append('At least one scoped control required');rows=[]
 for i,c in enumerate(rows,1):
  label=f'Control {i}'
  if not isinstance(c,dict): errors.append(label+': expected object');continue
  for k in ('id','programme','criterion','builder','reviewer','state'):
   if not isinstance(c.get(k),str) or not c[k].strip(): errors.append(label+': missing '+k)
  if c.get('id') in seen: errors.append(label+': duplicate ID')
  seen.add(c.get('id'))
  if D.get(c.get('programme'),{}).get('facility')!='F6': errors.append(label+': not an audit programme')
  if str(c.get('builder','')).strip().casefold()==str(c.get('reviewer','')).strip().casefold(): errors.append(label+': reviewer not independent')
  state=c.get('state'); severity=c.get('severity')
  if state not in ('unexamined','open','passed','closed'): errors.append(label+': invalid state')
  if severity not in ('none','low','medium','high','critical'): errors.append(label+': invalid severity')
  if state in ('unexamined','open'): blockers.append(label+': unresolved control')
  if state=='open':
   if not c.get('finding_owner'): errors.append(label+': missing finding owner')
   try: date.fromisoformat(c.get('due_date',''))
   except (TypeError,ValueError): errors.append(label+': invalid due date')
  if state in ('passed','closed'):
   if not c.get('observation'): errors.append(label+': missing observation')
   if state=='closed' and not c.get('retest_observation'): errors.append(label+': missing retest observation')
   for field in (['evidence']+(['retest_evidence'] if state=='closed' else [])):
    ev=c.get(field)
    if not isinstance(ev,dict) or not isinstance(ev.get('path'),str) or not isinstance(ev.get('sha256'),str): errors.append(label+': missing '+field+' path/hash');continue
    p=(base/ev['path']).resolve()
    if not p.is_relative_to(base) or not p.is_file(): errors.append(label+': invalid evidence path');continue
    if hashlib.sha256(p.read_bytes()).hexdigest()!=ev['sha256'].lower(): errors.append(label+': evidence hash mismatch')
 return {'valid':not errors,'release_ready':False,'structural_evidence_gate_passed':not errors and not blockers,'errors':errors,'blockers':blockers,'notice':'Structural validation only; a qualified independent reviewer and human release owner must assess effectiveness, completeness, identity and authenticity.'}
def main():
 p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(dest='cmd'); sub.add_parser('status'); s=sub.add_parser('plan');s.add_argument('brief',nargs='?',default='');s.add_argument('--department',action='append',default=[]); a=sub.add_parser('audit');a.add_argument('file',type=Path);a.add_argument('--base',type=Path);args=p.parse_args()
 try:
  out=route('') if args.cmd in (None,'status') else route(args.brief,args.department) if args.cmd=='plan' else check(json.loads(args.file.read_text()),args.base or args.file.parent)
  print(json.dumps(out,indent=2,ensure_ascii=False));return 0 if args.cmd!='audit' or out.get('structural_evidence_gate_passed') else 2
 except (ValueError,OSError,TypeError) as e: print(str(e),file=sys.stderr);return 2
if __name__=='__main__': raise SystemExit(main())
