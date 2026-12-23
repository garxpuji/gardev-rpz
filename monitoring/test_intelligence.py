import base64,gzip,json,tempfile,unittest,sys
from pathlib import Path
from unittest.mock import patch
if sys.platform!='linux':raise unittest.SkipTest('Linux observer')
import intelligence as i

class Observation(unittest.TestCase):
    def test_changes(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            with patch.multiple(i,ROOT=root,DB=root/'.intelligence'):
                i.DB.mkdir()
                db=i.database()
                self.addCleanup(db.close)
                try:self.exercise(root,db)
                finally:db.close()

    def exercise(self,root,db):
        (root/'sync.lock').touch()
        state={'review':[dict(name='a.test')]}
        for k,cats in i.ZONES.items():
            (root/(k+'.names')).write_text('a.test\n')
            state[k]=dict(release=1,selective=[],exceptions=[],freshness={})
            for c in cats:
                (root/('category-'+c+'.txt')).write_text('a.test\n')
                state[k]['freshness'][c]=dict(fetched=90,total=1,sources=[dict(url='fixture',total=1)])
        path=root/'category-phishing.txt'
        meta=state['threats']['freshness']['phishing']
        meta.update(sources=[dict(url=x,total=1) for x in ['one','two']],
                    evidence=base64.b64encode(gzip.compress(b'2')).decode())
        def tick(n,content=None):
            if content:
                tmp=root/'new'
                tmp.write_text(content)
                tmp.replace(path)
                state['threats']['release']=n
            (root/'split.json').write_text(json.dumps(state))
            return i.observe(db,n)
        tick(100)
        tick(101)
        report=i.dossier(db,state,'a.test',105)
        self.assertEqual(report['sourceCount'],7)
        self.assertEqual(report['review'],'manual review')
        self.assertEqual(i.reliability(db,'phishing','one')['samples'],1)
        record,_=tick(110,'b.test\n')
        self.assertEqual(record['exclusive']['phishing'],1)
        self.assertEqual(i.review(db,state,120)['due'],0)
        self.assertEqual(i.review(db,state,90+86400*7)['due'],1)
        self.assertEqual(path.read_text(),'b.test\n')
        tick(120,'a.test\n')
        cat=i.dossier(db,state,'a.test',130)['categories'][4]
        self.assertEqual([x['present'] for x in cat['events']],[False,True])
        self.assertEqual(cat['firstObserved'],100)
        self.assertEqual(i.review(db,state,130)['absent'],1)
        self.assertIn('gardev_aging_observe_only 1',i.metrics(db,i.current(db),state,130,{}))
        with self.assertRaises(RuntimeError):tick(130,'b.test\na.test\n')
        self.assertEqual(i.current(db)['at'],120)
        with self.assertRaises(RuntimeError):tick(119,'b.test\n')
        self.assertEqual(i.current(db)['at'],120)
