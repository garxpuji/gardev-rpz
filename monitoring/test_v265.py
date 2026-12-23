import unittest,random,string
from patterns import analyze,random_like
from watch import pressure,patterns
from dispatch import expiry
from token_alert import status
from pathlib import Path
from publisher_alert import message

class Test265(unittest.TestCase):
    def test_sample(self):
        rng=random.Random(265)
        rows=[]
        for i in range(30):
            label=''.join(rng.choices(string.ascii_lowercase+string.digits,k=12))
            rows.append(f'10 eth0 Out IP 1.2.3.4.1234 > 2.3.4.5.53: {i} [1au] A? {label}.example.co.id. (40)')
        def read(lines):return analyze(lines,lambda s:'example.co.id',lambda:15)
        self.assertEqual(read(rows)['suspects'],1)
        self.assertEqual(read(rows*2)['peak'],read(rows)['peak'])
        self.assertEqual(read([rows[0]]*50)['suspects'],0)
        self.assertEqual(read(rows+[f'11 eth0 In IP 2.3.4.5.53 > 1.2.3.4.1234: {i}*- reply' for i in range(30)])['suspects'],0)
        self.assertFalse(random_like('login'))
        self.assertEqual(patterns(123,Path('does-not-exist'))['pattern_stale'],1)

    def test_pressure(self):
        d=dict(answers=10000,upstream=2000,timeouts=61,servfail=5)
        self.assertFalse(pressure(d,0.02,60))
        self.assertTrue(pressure(d,0.6,60))
        self.assertTrue(pressure(dict(d,servfail=55),0.02,60))
        self.assertTrue(pressure(dict(d,timeouts=160),0.02,60))
        self.assertFalse(pressure(dict(d,upstream=10),1,60))
        self.assertFalse(pressure(d,1,500))

    def test_expiry(self):
        now=expiry('2027-01-21 18:55:54 UTC')
        self.assertGreater(now,0)
        self.assertEqual(expiry(None),0)
        self.assertEqual(expiry('invalid'),0)
        def check(days):return status(now,dict(checked=now,expires=now+days*86400))
        for days in (14,7,3,1):self.assertIn(str(days)+' hari',check(days))
        self.assertEqual(check(15),'OK')
        self.assertEqual(check(0),'kedaluwarsa')
        self.assertIn('gagal',status(now,{}))
        self.assertIn('diketahui',status(now,dict(checked=now,expires=0)))

    def test_alert(self):
        for key in ['ratio_alarm','pattern_suspects','pattern_stale']:
            self.assertIn('PROBLEM',message('dns',key,'1',1))
            self.assertIn('RECOVERY',message('dns',key,'0',1))

    def test_report(self):
        from publisher_report import distribution
        self.assertEqual(distribution([]),dict(samples=0))
        self.assertEqual(distribution([(1,'NaN'),(2,'1.5'),(3,'3.5')])['max'],3.5)
        from publisher_report import summarize
        self.assertEqual(summarize([85,176])['median'],130.5)
