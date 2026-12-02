import unittest,tempfile,json,copy,sqlite3
from pathlib import Path
from unittest.mock import patch
from sovereign import *
from pilot_ops import OPS,PILOT
from install_antigravity import install

class SovereignTests(unittest.TestCase):
 def small(self): return {n:copy.deepcopy(PILOT[n]) for n in ('app','app-audit')}
 def test_inventory(self): self.assertEqual(status()['skills'],218);self.assertEqual(status()['roles'],596)
 def test_model_local(self): self.assertEqual(choose_model({'kind':'deterministic'},[])['selected'],'local-tool')
 def test_model_no_unapproved(self): self.assertIsNone(choose_model({'min_quality':.8,'max_cost':1},[{'id':'x','approved':False,'evaluated':True,'quality':1,'cost':0}])['selected'])
 def test_model_privacy(self): self.assertIsNone(choose_model({'min_quality':.8,'max_cost':1,'local_only':True},[{'id':'x','approved':True,'evaluated':True,'quality':1,'cost':0,'local':False}])['selected'])
 def test_model_candidate(self): self.assertEqual(choose_model({'min_quality':.8,'max_cost':1},[{'id':'x','approved':True,'evaluated':True,'quality':1,'cost':0.5}])['selected'],'x')
 def test_unknown(self): p=self.small();p['app']['op']='shell';self.assertRaises(ValueError,validate,p,OPS)
 def test_no_audit(self): p=self.small();del p['app-audit'];self.assertRaises(ValueError,validate,p,OPS)
 def test_boundary(self): p=self.small();p['app-audit']['department']='D03';self.assertRaises(ValueError,validate,p,OPS)
 def test_cycle(self): p=copy.deepcopy(PILOT);p['intake']['deps']=['optimize'];self.assertRaises(ValueError,validate,p,OPS)
 def test_cache_and_audit(self):
  with tempfile.TemporaryDirectory() as t:
   p=self.small();a=run(p,t,'app');b=run(p,t,'app');self.assertEqual(a['release'],'awaiting-human');self.assertTrue(b['nodes']['app']['cached']);self.assertFalse(b['nodes']['app-audit']['cached'])
 def test_corrupt_cache(self):
  with tempfile.TemporaryDirectory() as t:
   p=self.small();run(p,t,'app');next(Path(t).glob('cache/*/files/app.py')).write_text('bad');r=run(p,t,'app');self.assertFalse(r['nodes']['app']['cached']);self.assertEqual(r['release'],'awaiting-human')
 def test_retry(self):
  with tempfile.TemporaryDirectory() as t:
   orig=OPS['app']['fn'];attempt=[]
   def f(*args):
    attempt.append(1)
    if len(attempt)==1: raise InterruptedError('injected transient')
    return orig(*args)
   with patch.dict(OPS['app'],{'fn':f}): r=run(self.small(),t,'app')
   self.assertEqual(r['nodes']['app']['attempts'],2);self.assertEqual(r['release'],'awaiting-human')
 def test_fail(self):
  with tempfile.TemporaryDirectory() as t:
   def f(*a): raise ValueError('injected fatal')
   with patch.dict(OPS['app'],{'fn':f}): r=run(self.small(),t,'app')
   self.assertEqual(r['nodes']['app-audit']['state'],'blocked');self.assertEqual(r['release'],'held')
 def test_stop(self):
  with tempfile.TemporaryDirectory() as t:
   stop=Path(t)/'stop';stop.touch();r=run(self.small(),t,'app',stop=stop);self.assertTrue(all(x['state']=='blocked' for x in r['nodes'].values()))
 def test_ledger(self):
  with tempfile.TemporaryDirectory() as t:
   r=run(self.small(),t,'app');db=connect(Path(t));self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0],len(r['events']));db.close()
 def test_assessment(self):
  with tempfile.TemporaryDirectory() as t:
   b=Path(t);p=b/'evidence';p.write_text('test case evidence');c=json.loads((ROOT/'training/D03.json').read_text())['cycles'][0]['pass_criteria'];r={'department':'D03','cycle':1,'reviewer':'Reviewer','builder':'Builder','model':'test fixture','case_id':'case1','criteria':{k:2 for k in c},'evidence':{'path':'evidence','sha256':sha(p)}};self.assertTrue(record_assessment(b,r)['criteria_passed']);r['criteria']={'fake':2};self.assertRaises(ValueError,record_assessment,b,r)
 def test_memory(self):
  with tempfile.TemporaryDirectory() as t:
   b=Path(t);p=b/'e';p.write_text('proof');r={'title':'SQLite','summary':'safe parameters','reviewer':'R','department':'D03','approved':True,'evidence':{'path':'e','sha256':sha(p)}};remember_solution(b,r);self.assertEqual(len(recall(b,'sqlite')),1);p.write_text('tampered');self.assertEqual(recall(b,'sqlite'),[])
 def test_install(self):
  with tempfile.TemporaryDirectory() as t:
   w=Path(t);a=install(w);self.assertTrue(Path(a['installed'],'bundle','sovereign.py').is_file());self.assertRaises(ValueError,install,w);b=install(w,upgrade=True);self.assertTrue(Path(b['backup'],'SKILL.md').is_file())
 def test_legacy(self):
  with tempfile.TemporaryDirectory() as t:
   w=Path(t);p=w/'.agent/skills/embas';p.mkdir(parents=True);(p/'SKILL.md').write_text('old');r=install(w,upgrade=True);self.assertEqual(Path(r['installed']),p);self.assertEqual(Path(r['backup'],'SKILL.md').read_text(),'old')
 def test_duplicate_install(self):
  with tempfile.TemporaryDirectory() as t:
   w=Path(t);(w/'.agents/skills/embas').mkdir(parents=True);(w/'.agent/skills/embas').mkdir(parents=True);self.assertRaises(ValueError,install,w,True)
if __name__=='__main__': unittest.main()
