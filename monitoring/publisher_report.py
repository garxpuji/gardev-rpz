"""Measure observed release intervals once per distinct publication per resolver."""
import json,os,time
from pathlib import Path
from statistics import median
from urllib.parse import urlencode
from urllib.request import urlopen

def summarize(values):
    return dict(samples=len(values),median=median(values),maximum=max(values)) if values else dict(samples=0)

def series(metric,hours):
    return query_series('gardev_publisher_'+metric+'['+str(hours)+'h]')

def query_series(query):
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

def distribution(samples):
    values=sorted(float(v) for _,v in samples if v not in ('NaN','+Inf','-Inf'))
    if not values:return dict(samples=0)
    return dict(samples=len(values),first_timestamp=int(samples[0][0]),last_timestamp=int(samples[-1][0]),
                p50=round(median(values),4),p95=round(values[int((len(values)-1)*0.95)],4),max=round(values[-1],4))

def traffic(hours):
    result={'dns1':{},'dns2':{}}
    metrics={'timeout_pct':'100*rate(gardev_bind_timeouts_total[5m])/(rate(gardev_bind_upstream_total[5m])>0)',
             'servfail_pct':'100*rate(gardev_bind_servfail_total[5m])/(rate(gardev_bind_answers_total[5m])>0)',
             'probe_max_seconds':'max by(resolver)(max_over_time(gardev_probe_seconds[5m]))',
             'pattern_suspects':'max_over_time(gardev_pattern_suspects[5m])',
             'pattern_stale':'max_over_time(gardev_pattern_stale[5m])',
             'ratio_alarm':'max_over_time(gardev_ratio_alarm[5m])'}
    for name,expr in metrics.items():
        data=query_series('('+expr+')['+str(hours)+'h:5m]')
        for host in result:result[host][name]=distribution(data.get(host,[]))
    return result

if __name__=='__main__':
    output=dict(timestamp=int(time.time()))
    for hours in (24,72):
        releases=series('release',hours)
        delays=series('apply_seconds',hours)
        if not {'dns1','dns2'}<=releases.keys():raise RuntimeError('missing publisher history')
        output[str(hours)+'h']={k:report(v,delays.get(k,[])) for k,v in releases.items()}
    try:
        output['traffic']={str(h)+'h':traffic(h) for h in (24,72)}
    except (OSError,KeyError,ValueError) as error:
        output['traffic_error']=type(error).__name__
    target=Path(os.environ['STATE_DIRECTORY'])/'report.json'
    tmp=target.with_suffix('.tmp')
    tmp.write_text(json.dumps(output,indent=2))
    tmp.replace(target)
    print(json.dumps(output))
