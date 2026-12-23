import unittest
from publisher import latest,should_apply,telemetry
class Publisher(unittest.TestCase):
    def test_channel(self):
        def row(tag,n,draft=False):
            return dict(tag_name=tag,published_at=n,draft=draft,prerelease=True)
        self.assertEqual(latest([row('security-3-1',3,True),row('base-4-1',4),row('security-1-1',1),row('security-2-1',2)])['tag_name'],'security-2-1')
    def test_retry(self):
        s=dict(applied_tag='a')
        z=dict(success=1,checked=50)
        self.assertFalse(should_apply(s,z,'a',60))
        self.assertTrue(should_apply(s,z,'b',60))
        self.assertTrue(should_apply(dict(s,error=1),z,'a',60))
        self.assertTrue(should_apply(s,z,'a',1850))
    def test_monitor(self):
        s=dict(poll=100,build_checked=100,release=90,build_failed=1,error=3)
        self.assertEqual(telemetry(s,105)['publisher_api'],0)
        t=telemetry(s,4000)
        self.assertEqual((t['publisher_age'],t['publisher_failed'],t['publisher_api'],t['publisher_error']),(3910,1,1,3))

    def test_index_wait(self):
        from publisher import index_ready
        import json
        def read(url):
            self.assertIn('&slot=',url)
            return dict(payload=json.dumps(dict(repository='a/b',channels=dict(threats=dict(tag='security-3-1')))))
        self.assertTrue(index_ready('a/b','security-3-1',read))
        self.assertFalse(index_ready('a/b','security-2-1',read))
        self.assertFalse(index_ready('x/y','security-3-1',read))
        self.assertFalse(index_ready('a/b','security-3-1',lambda url:{}))
