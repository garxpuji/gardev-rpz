"""Patch the provisioned classic dashboard without replacing unrelated panels."""
def patch(d):
    assert d['uid']=='gardev-dns'
    cats=['adult','cryptomining','gambling','malware','phishing','trustpositif']
    note='Base mulai Warning pada 7 jam dan Stale pada 9 jam. Threats mulai Warning pada 60 menit dan Stale pada 75 menit. Unknown berarti telemetry tidak tersedia.'
    panels={p['id']:p for p in d['panels']}
    for resolver,i in [('dns1',4),('dns2',11)]:
        p=panels[i]
        assert 'Status feed' in p['title'] and resolver in p['targets'][0]['expr']
        q='gardev_rpz_category_status{resolver="'+resolver+'"}'
        for c in cats:
            q+=' or on(category) label_replace(vector(-1),"category","'+c+'","","")'
        p['targets'][0]['expr']=q
        p['options'].update(orientation='horizontal',wideLayout=True)
        p['description']=note
        p['fieldConfig']['defaults'].update(noValue='Unknown',mappings=[dict(type='value',options={
            str(v):dict(text=t,color=c) for v,t,c in [(-1,'Unknown','gray'),(0,'Stale','red'),(1,'Fresh','green'),(2,'Warning','orange')]})])
        age=panels[i+1]
        assert 'Umur data' in age['title']
        age['description']=note
        def limits(w,s):
            return dict(mode='absolute',steps=[dict(color='green',value=None),dict(color='orange',value=w),dict(color='red',value=s)])
        age['fieldConfig']['defaults'].update(max=32400,thresholds=limits(25200,32400))
        age['fieldConfig']['overrides']=[dict(matcher=dict(id='byRegexp',options='^(malware|phishing|cryptomining)$'),properties=[dict(id='max',value=4500),dict(id='thresholds',value=limits(3600,4500))])]
    d['version']=d.get('version',0)+1
    return d
