import unittest,tempfile,hashlib
from pathlib import Path
from collections import Counter
from embas import R,D,F,route,check,ROOT
class TestEMBAS(unittest.TestCase):
 def test_count(self): self.assertEqual(len(D),194);self.assertEqual(len(F),12)
 def test_distribution(self): self.assertEqual(Counter(x['facility'] for x in D.values()),{'F1':13,'F2':13,'F3':9,'F4':10,'F5':9,'F6':24,'F7':26,'F8':32,'F9':12,'F10':16,'F11':16,'F12':14})
 def test_files(self): self.assertEqual(len(list((ROOT/'skills').glob('*/SKILL.md'))),218)
 def test_status(self): self.assertFalse(route('')['external_execution'])
 def test_web(self): self.assertIn('D51',[x['id'] for x in route('website')['delivery']]);self.assertIn('D67',[x['id'] for x in route('website')['audit']])
 def test_bug(self): self.assertIn('D54',[x['id'] for x in route('bug')['delivery']])
 def test_specialist(self): self.assertIn('D52',[x['id'] for x in route('/eaanatomix')['delivery']])
 def test_unknown_id(self): self.assertRaises(ValueError,route,'',['D999'])
 def test_fallback(self): self.assertTrue(route('unclassified phrase')['unclassified'])
 def doc(self): return {'asset':'x','version':'1','scope':'s','release_owner':'r','controls':[{'id':'1','programme':'D56','criterion':'c','builder':'a','reviewer':'b','state':'unexamined','severity':'none'}]}
 def test_unexamined(self): self.assertFalse(check(self.doc(),ROOT)['structural_evidence_gate_passed'])
 def test_independence(self): d=self.doc();d['controls'][0]['reviewer']=' A ';self.assertFalse(check(d,ROOT)['valid'])
 def test_wrong_programme(self): d=self.doc();d['controls'][0]['programme']='D03';self.assertFalse(check(d,ROOT)['valid'])
 def test_duplicate(self): d=self.doc();d['controls']*=2;self.assertFalse(check(d,ROOT)['valid'])
 def test_pass_requires_evidence(self): d=self.doc();d['controls'][0]['state']='passed';self.assertFalse(check(d,ROOT)['valid'])
 def test_real_evidence(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t)/'e.txt';p.write_text('sample evidence');d=self.doc();c=d['controls'][0];c.update(state='passed',observation='sample observation',evidence={'path':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()});r=check(d,t);self.assertTrue(r['structural_evidence_gate_passed']);self.assertFalse(r['release_ready']);p.write_text('changed');self.assertFalse(check(d,t)['valid'])
 def test_traversal(self):
  d=self.doc();d['controls'][0].update(state='passed',observation='x',evidence={'path':'../outside','sha256':'0'*64});self.assertFalse(check(d,ROOT)['valid'])
 def test_closed_retest(self): d=self.doc();d['controls'][0]['state']='closed';self.assertFalse(check(d,ROOT)['valid'])
if __name__=='__main__': unittest.main(verbosity=2)
