import unittest
from dispatch import decide
from publisher import telemetry

class Watchdog(unittest.TestCase):
    def test_dispatch(self):
        runs=[dict(status='completed',created_at='1970-01-01T00:01:00Z')]
        self.assertEqual(decide(2000,0,380,runs),'dispatch')
        self.assertEqual(decide(2000,0,381,runs),'current')
        self.assertEqual(decide(2000,1450,380,runs),'cooldown')
        self.assertEqual(decide(2000,0,380,[dict(status='queued')]),'busy')
        self.assertEqual(decide(650,0,1,runs),'current')
        self.assertRaises(ValueError,decide,2000,0,380,[])
        self.assertRaises(ValueError,decide,2000,0,3000,runs)

    def test_delay(self):
        state=dict(tag='new',applied_tag='old',poll=120,release=100,verified=300,first_applied=120)
        self.assertNotIn('publisher_apply_seconds',telemetry(state,300))
        state.update(applied_tag='new')
        self.assertEqual(telemetry(state,300)['publisher_apply_seconds'],20)

    def test_observed_intervals(self):
        from publisher_report import report
        r=report([(1,'100'),(2,'100'),(3,'3000')],[(1,'10'),(2,'10'),(3,'20')])
        self.assertEqual(r['gaps_over_45m'],1)
        self.assertEqual(r['apply_seconds']['samples'],2)
        self.assertEqual(r['interval_seconds']['maximum'],2900)
