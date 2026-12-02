import unittest,tempfile,os,json
from pathlib import Path
from orchestrator import *
class Tests(unittest.TestCase):
 def test_catalog(self):
  c=catalog();self.assertEqual(len(c),596);self.assertEqual(len({x['id'] for x in c}),596); ids={x['id'] for x in c};self.assertTrue(all(x['parent'] in ids or x['parent'] is None for x in c))
 def test_aliases(self):
  for s in ['/embas','$embas','/atlas','$atlas']: self.assertEqual(make_plan(s)['state'],'registry-ready')
 def test_preserve(self):
  b='Do NOT delete.\nWidth 1920.\nWidth 1920.\n'; f=fusion(b);self.assertEqual(f['original'],b);self.assertEqual(f['sha256'],digest(b));self.assertIn('Do NOT delete.',f['working_outline'])
 def test_all_routes(self):
  for d in D:
   with self.subTest(d=d):
    p=make_plan('',[d]);self.assertIn(d,p['selected_departments']);self.assertIn('EXEC-'+d,p['nodes']); self.assertEqual(p['nodes']['VERIFY-'+d]['depends_on'],['EXEC-'+d])
 def test_all_training(self):
  for d in D:
   with self.subTest(d=d):
    x=json.loads((ROOT/'training'/f'{d}.json').read_text());self.assertEqual(x['department'],d);self.assertEqual(len(x['cycles']),3);self.assertEqual(x['competency_status'],'not-assessed')
 def test_full_graph(self):
  p=make_plan('full rehearsal',all_departments=True); self.assertEqual(len(p['nodes']),597);r=run(p);self.assertEqual(r['counts'],{'ok':596,'failed':0,'blocked':0,'awaiting-human':1});self.assertFalse(r['release_ready']);seq={x['node']:x['sequence'] for x in r['events']};self.assertTrue(all(seq[d]<seq[k] for k,v in p['nodes'].items() for d in v['depends_on']))
 def test_audit_order(self):
  p=make_plan('website security');self.assertIn('ARCH-F2',p['nodes']['ANG-D56']['depends_on']);self.assertIn('ARCH-F4',p['nodes']['ANG-D56']['depends_on'])
 def test_approval(self): self.assertRaises(ValueError,run,make_plan('website'),adapter='/bin/false')
 def test_same_adapter(self): self.assertRaises(ValueError,run,make_plan('website'),adapter='/bin/false',audit_adapter='/bin/false',approved=True)
 def test_missing_audit_adapter(self): self.assertRaises(ValueError,run,make_plan('website'),adapter='/bin/false',approved=True)
 def test_failure_blocks(self):
  r=run(make_plan('', ['D03']),adapter='/bin/false',approved=True);self.assertEqual(r['counts']['failed'],1);self.assertGreater(r['counts']['blocked'],0);self.assertFalse(r['release_ready'])
 def test_bad_graph(self):
  p=make_plan('', ['D03']);p['nodes']['TASKFUSION']['depends_on']=['RELEASE'];self.assertRaises(ValueError,run,p)
 def test_ledger(self):
  with tempfile.TemporaryDirectory() as t:
   file=Path(t)/'events.jsonl';r=run(make_plan('', ['D03']),ledger=file);self.assertEqual(len(file.read_text().splitlines()),len(r['events']))
 def test_adapter_contract(self):
  with tempfile.TemporaryDirectory() as t:
   file=Path(t)/'worker';file.write_text('#!'+sys.executable+'\nimport json,sys\nx=json.load(sys.stdin);print(json.dumps(dict(job=x["job"],node=x["node"]["id"],status="ok",output={"test":"fixture"})))\n');file.chmod(0o700);r=run(make_plan('', ['D03']),adapter=str(file),approved=True);self.assertEqual(r['counts']['failed'],0);self.assertFalse(r['release_ready'])
if __name__=='__main__': unittest.main(verbosity=2)
