import json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import guard as g
import watch

class Transactions(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=p=Path(tmp.name)
        for key,val in dict(LOG=p/'test.log',ROOT=p,ACTIVE=p/'active',DRAIN=p/'drain',FAILED=p/'failed',PROM=p/'metrics.prom').items():
            self.enterContext(patch.object(g,key,val))
        for file in g.FILES:
            (p/file).write_text('{"base":{"serial":42}}')
        self.run_cmd=self.enterContext(patch.object(g,'run',side_effect=self.cmd))
        self.route=self.enterContext(patch.object(g,'route'))
        self.validate=self.enterContext(patch.object(g,'validate',return_value=0.02))
        self.start=self.enterContext(patch.object(g,'start'))

    def cmd(self,*args,**kw):
        if args[0]=='rndc': return 'serial: 42'
        if args[0]=='journalctl': return 'rpz: gardev-rpz: reload done: success'
        return ''

    def update(self):
        with patch.object(g,'preflight'):
            g.begin()
        for file in g.FILES:
            g.mark(self.path/file,'new')

    def test_restore_after_process_loss(self):
        self.update()
        g.recover()
        for f in g.FILES: self.assertEqual(json.loads((self.path/f).read_text())['base']['serial'],42)
        self.assertTrue(g.FAILED.exists())
        self.route.assert_called_with('direct')
        g.mark(g.DRAIN,'0')
        g.recover()
        self.route.assert_called_with('clean')

    def test_reject_unhealthy_and_retry(self):
        self.update()
        self.validate.side_effect=RuntimeError('wrong CNAME')
        with self.assertRaises(RuntimeError): g.commit()
        with self.assertRaises(RuntimeError): g.recover()
        self.assertTrue(g.ACTIVE.exists())
        self.route.assert_called_once_with('start')
        self.validate.side_effect=None
        g.recover()
        self.assertIn('rollback 1',g.PROM.read_text())

    def test_commit(self):
        self.update()
        g.commit()
        self.assertFalse(g.ACTIVE.exists())
        self.assertEqual((self.path/'base.names').read_text(),'new')
        self.assertIn('rollback 0',g.PROM.read_text())

    def test_no_ram(self):
        with patch.object(Path,'read_text',return_value='MemAvailable: 100 kB'):
            with self.assertRaises(RuntimeError): g.begin()
        self.route.assert_not_called()

    def test_start_failure(self):
        self.start.side_effect=RuntimeError()
        with patch.object(g,'preflight'):
            with self.assertRaises(RuntimeError): g.begin()
        g.recover()
        self.route.assert_called_once_with('clean')
        self.assertFalse(g.ACTIVE.exists())

    def test_probe_failure_saved(self):
        with patch.object(watch,'DB',self.path), patch.object(watch.subprocess,'run') as dig:
            dig.return_value.stdout='status: SERVFAIL'
            dig.return_value.stderr=''
            self.assertEqual('servfail',watch.probe(('normal','example.org','A',None,False))[2])
            self.assertIn('SERVFAIL',next(self.path.glob('failure-*')).read_text())

    def test_indicators(self):
        with patch.object(watch,'ROOT',self.path):
            for f,v in [('base.names','a.id\n'),('threats.names','a.id\nc.id\n'),('category-malware.txt','a.id\nb.id\nc.id\n')]:
                (self.path/f).write_bytes(v.encode())
            self.assertEqual(watch.indicator('malware'),'c.id')
