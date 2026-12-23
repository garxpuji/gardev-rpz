import json, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent


class TestDashboards(unittest.TestCase):
    def load(self, name):
        return json.loads((ROOT / name).read_text(encoding='utf8'))

    def test_v270_dashboard_panel_counts(self):
        si = self.load('source-intelligence.json')
        pa = self.load('protection-analytics.json')
        ds = self.load('distribution-security.json')
        self.assertEqual(len(si['panels']), 12)
        self.assertEqual(len(pa['panels']), 10)
        self.assertEqual(len(ds['panels']), 10)
        self.assertEqual([p['id'] for p in si['panels']], list(range(1, 13)))
        self.assertEqual(si['panels'][0]['title'], 'Observasi saja (1 = aktif)')
        self.assertEqual(si['panels'][0]['gridPos']['y'], 0)

    def test_protection_analytics_instance_labels(self):
        pa = self.load('protection-analytics.json')
        q1 = pa['panels'][0]['targets'][0]['expr']
        q3 = pa['panels'][2]['targets'][0]['expr']
        self.assertIn('sum by(instance)', q1)
        self.assertEqual(q3.count('sum by(instance)'), 2)


if __name__ == '__main__':
    unittest.main()
