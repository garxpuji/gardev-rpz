import unittest
from watch import feed_health, missing_categories, POLICY

class FeedTest(unittest.TestCase):
    def test_limits_and_missing(self):
        now=100000
        state={z:{'freshness':{c:{'fetched':now-1} for c in cats}} for z,cats in POLICY.items()}
        for zone,cat,n in [('base','adult',32400),('threats','malware',4500)]:
            for age in (n-1,n,n+1):
                seen={}
                state[zone]['freshness'][cat]['fetched']=now-age
                valid=feed_health(state,now,lambda k,v,l:seen.update({l.split('"')[1]:v}))
                self.assertEqual(len(seen),6)
                self.assertEqual(seen[cat],int(age>=n))
        values=[{'metric':dict(resolver='dns1',category=c)} for c in valid]
        self.assertEqual(missing_categories(valid,values,'dns1'),0)
        self.assertEqual(missing_categories(valid,values,'dns2'),6)
        self.assertEqual(missing_categories(valid,values[1:],'dns1'),1)
        del state['base']['freshness']['adult']
        self.assertEqual(len(feed_health(state,now,lambda *a:None)),5)

    def test_metric_contract_and_unknown(self):
        from feed_dashboard import patch
        import json
        from pathlib import Path
        d={'uid':'gardev-dns','panels':[]}
        for host,i in [('dns1',4),('dns2',11)]:
            for j,title in [(i,'Status feed'),(i+1,'Umur data')]:
                d['panels'].append(dict(id=j,title=title,targets=[dict(expr=host)],options={},fieldConfig={'defaults':{}}))
        result=patch(d)
        for p in result['panels'][::2]:
            self.assertEqual(p['targets'][0]['expr'].count('vector(-1)'),6)
            self.assertIn('gardev_rpz_category_status',p['targets'][0]['expr'])
            self.assertEqual(p['fieldConfig']['defaults']['mappings'][0]['options']['-1']['text'],'Unknown')
        state={z:{'freshness':{c:{'fetched':10} for c in cats}} for z,cats in POLICY.items()}
        rows=[]
        feed_health(state,20,lambda k,v,l:rows.append('gardev_'+k+l))
        self.assertEqual(set(rows),{'gardev_rpz_category_stale{category="'+c+'"}' for cats in POLICY.values() for c in cats})
        items=json.loads(Path(__file__).with_name('zabbix.json').read_text())['zabbix_export']['templates'][0]['items']
        self.assertTrue(any(i['key']=='gardev.feed_missing' and i['triggers'] for i in items))
