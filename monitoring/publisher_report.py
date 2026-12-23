"""Measure observed release intervals once per distinct publication per resolver."""
import json,os,time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

def summarize(values):
    return dict(samples=len(values),median=sorted(values)[len(values)//2],maximum=max(values)) if values else dict(samples=0)

def series(metric,hours):
    query='gardev_publisher_'+metric+'['+str(hours)+'h]'
    url=os.getenv('GARDEV_PROMETHEUS','http://localhost:9090')+'/api/v1/query?'+urlencode(dict(query=query))
    with urlopen(url,timeout=20) as r:
        return {s['metric']['resolver']:s['values'] for s in json.load(r)['data']['result']}

def report(releases,delays):
    unique=sorted(set(int(float(v)) for _,v in releases if v!='NaN' and float(v)>0))
    intervals=[b-a for a,b in zip(unique,unique[1:])]
    lookup={t:int(float(v)) for t,v in delays if v!='NaN'}
    applied={v:lookup[t] for t,v in releases if t in lookup and v!='NaN'}
    return dict(observed=len(unique),interval_seconds=summarize(intervals),
                gaps_over_45m=sum(x>2700 for x in intervals),apply_seconds=summarize(list(applied.values())))

if __name__=='__main__':
    output=dict(timestamp=int(time.time()))
    for hours in (24,72):
        releases=series('release',hours)
        delays=series('apply_seconds',hours)
        if not {'dns1','dns2'}<=releases.keys():raise RuntimeError('missing publisher history')
        output[str(hours)+'h']={k:report(v,delays.get(k,[])) for k,v in releases.items()}
    target=Path(os.environ['STATE_DIRECTORY'])/'report.json'
    tmp=target.with_suffix('.tmp')
    tmp.write_text(json.dumps(output,indent=2))
    tmp.replace(target)
    print(json.dumps(output))
