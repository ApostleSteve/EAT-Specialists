"""Routing and evidence contracts for the six new faculty groups."""
import json
import unittest

from embas import D, F, ROOT, route
from orchestrator import catalog, make_plan, run
from sovereign import status


class FacultyExpansionTests(unittest.TestCase):
    def test_new_faculty_coverage_and_audit_handoffs(self):
        cases = {
            'dialogue editing': ('F7', 'D69'),
            'video upscaling and colour management': ('F8', 'D69'),
            'special duties': ('F9', 'D78'),
            'quantity surveying': ('F10', 'D48'),
            'PCB layout': ('F11', 'D74'),
            'office administration': ('F12', 'D72'),
        }
        for brief, (faculty, audit) in cases.items():
            with self.subTest(brief=brief):
                task = '/atlas ' + brief
                plan = make_plan(task)
                self.assertEqual(plan['fusion']['original'], task)
                self.assertIn('ARCH-'+faculty, plan['nodes'])
                self.assertIn('ARCH-'+faculty, plan['nodes']['ANG-'+audit]['depends_on'])
                self.assertEqual(plan['nodes']['RELEASE']['depends_on'], ['ARCH-F6'])
                self.assertFalse(plan['external_execution'])
                roles = [node for node in plan['nodes'].values() if node.get('facility')==faculty]
                self.assertTrue(all(node.get('title') for node in roles))

    def test_exact_faculty_id_or_department_selection(self):
        result = route('/embas F8')
        self.assertEqual(len(result['delivery']),32)
        self.assertTrue(all(row['facility']=='F8' for row in result['delivery']))
        self.assertEqual([row['id'] for row in result['audit']],['D69'])
        selection = route('$atlas D194')
        self.assertEqual([row['id'] for row in selection['delivery']],['D194'])
        self.assertEqual([row['id'] for row in selection['audit']],['D72'])

    def test_public_catalog_and_exercise_counts(self):
        self.assertEqual(json.loads((ROOT/'entity-catalog.json').read_text()), catalog())
        self.assertEqual(status()['training_exercises'],582)
        new_faculties = {'F7','F8','F9','F10','F11','F12'}
        new_departments = [row for row in D.values() if row['facility'] in new_faculties]
        self.assertEqual(len(new_departments),116)
        for faculty in new_faculties:
            self.assertEqual(F[faculty]['count'],sum(r['facility']==faculty for r in new_departments))
        for row in new_departments:
            with self.subTest(department=row['id']):
                self.assertEqual(len(set(row['role_titles'].values())),3)
                self.assertEqual(D[row['audit_programme']]['facility'],'F6')
                skill=ROOT/'skills'/('embas-'+row['id'].lower())/'SKILL.md'
                self.assertIn(row['output'],skill.read_text())

    def test_new_route_rehearsal_keeps_human_release_gate(self):
        result = run(make_plan('/embas HDR and video quality'))
        self.assertEqual(result['counts']['awaiting-human'],1)
        self.assertFalse(result['release_ready'])
        self.assertTrue(all(not row.get('engineering_executed') for row in result['events']))
