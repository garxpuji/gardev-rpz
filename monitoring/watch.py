#!/usr/bin/env python3
"""Local DNS probes and aggregate-only telemetry. No queried names leave the node."""
import collections, concurrent.futures, json, mmap, os, re, subprocess, time
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(os.getenv('GARDEV_ROOT', '/etc/bind/gardev-rpz'))
OUT = Path(os.getenv('GARDEV_OUT', '/var/lib/prometheus/node-exporter'))
DB = Path(os.getenv('GARDEV_DB', '/var/lib/gardev-watch'))
PORT = os.getenv('GARDEV_PORT', '53')
POLICY = {'base': ['adult','gambling','trustpositif'], 'threats':['phishing','malware','cryptomining']}
NAMES = {'gardev-rpz':'base','gardev-threats':'threats'}
MATCH = re.compile(r'rpz QNAME Local-Data rewrite ([a-z0-9_.-]+)/[^ ]+ via [^ ]+\.(gardev-rpz|gardev-threats)\.?$',re.I)
def resolve_target():
    raw = os.getenv('GARDEV_TARGET', '').strip()
    if not raw and (ROOT/'local.json').exists():
        try: raw = str(json.loads((ROOT/'local.json').read_text()).get('target', '.')).strip()
        except (OSError, ValueError): raw = '.'
    raw = raw or '.'
    return raw if raw in ('.', 'nodata', 'drop') else raw.rstrip('.') + '.'

TARGET = resolve_target()

def contains(data, key):
    low, high = 0, len(data)
    while low < high:
        mid = (low+high)//2
        start = data.rfind(b'\n',low,mid)+1 or low
        end = data.find(b'\n',start)
        if end < 0: end = len(data)
        value = data[start:end]
        if value == key: return True
        if value < key: low = end+1
        else: high = start
    return False

def atomic(path, text):
    tmp = path.with_suffix('.pending')
    tmp.write_text(text)
    tmp.chmod(0o644)
    tmp.replace(path)

def indicator(cat):
    # Only final Threats members outside Base qualify, including local allowlist filtering.
    with (ROOT/'base.names').open('rb') as a, (ROOT/'threats.names').open('rb') as b, \
         mmap.mmap(a.fileno(),0,access=mmap.ACCESS_READ) as base, \
         mmap.mmap(b.fileno(),0,access=mmap.ACCESS_READ) as threats, \
         (ROOT/('category-'+cat+'.txt')).open('rb') as stream:
        for row in stream:
            key=row.strip()
            if re.fullmatch(rb'[a-z0-9][a-z0-9.-]+',key) and contains(threats,key) and not contains(base,key):
                return key.decode()
    raise ValueError('No exclusive indicator for '+cat)

def jobs():
    if TARGET == '.':
        return [('normal','bri.co.id','A',None),('wildcard','probe.bet365.com','A','NXDOMAIN'),
                ('safesearch','google.com','CNAME','forcesafesearch.google.com.'),
                ('malware',indicator('malware'),'A','NXDOMAIN'),('phishing',indicator('phishing'),'A','NXDOMAIN'),
                ('hospital','rsup-drsitanala.go.id','A',None)]
    return [('normal','bri.co.id','A',None),('wildcard','probe.bet365.com','CNAME',TARGET),
            ('safesearch','google.com','CNAME','forcesafesearch.google.com.'),
            ('malware',indicator('malware'),'CNAME',TARGET),('phishing',indicator('phishing'),'CNAME',TARGET),
            ('hospital','rsup-drsitanala.go.id','A',None)]

def probe(job):
    label,name,kind,expected,tcp = job
    t = time.monotonic()
    raw=''
    try:
        p = subprocess.run(['dig','@127.0.0.1','-p',PORT,name,kind,'+tcp' if tcp else '+notcp',
                 '+tries=1','+time=2','+noall','+answer','+comments'],capture_output=True,text=True,timeout=4)
        raw=p.stdout+p.stderr
        if expected == 'NXDOMAIN':
            valid = 'status: NXDOMAIN' in p.stdout
            result = 'timeout' if 'timed out' in raw else 'servfail' if 'status: SERVFAIL' in p.stdout else 'ok' if not p.returncode and valid else 'wrong'
        else:
            answers = [l.split() for l in p.stdout.splitlines() if l.startswith(name+'.')]
            valid = any(len(l)>=5 and l[3]==kind and (not expected or l[4]==expected) for l in answers)
            result = 'timeout' if 'timed out' in raw else 'servfail' if 'status: SERVFAIL' in p.stdout else 'ok' if not p.returncode and 'status: NOERROR' in p.stdout and valid else 'wrong'
    except subprocess.TimeoutExpired as exc:
        raw=(exc.stdout or b'').decode(errors='replace')+(exc.stderr or b'').decode(errors='replace')
        result='timeout'
    if result!='ok':
        import tempfile
        DB.mkdir(mode=0o700,parents=True,exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w',prefix='failure-',dir=DB,delete=False) as f:
            f.write(json.dumps([time.time(),PORT,job,result])+'\n'+raw[:16384])
    return label,'tcp' if tcp else 'udp',result,round(time.monotonic()-t,4)

def feed_health(state,now,metric):
    valid=set()
    for zone,limit in [('base',32400),('threats',4500)]:
        for cat in POLICY[zone]:
            info=state[zone].get('freshness',{}).get(cat,{})
            fetched=info.get('fetched')
            if type(fetched) is not int or not 0<fetched<=now+300: continue
            valid.add(cat)
            flag=int(bool(info.get('stale')) or now-fetched>=limit)
            metric('rpz_category_stale',flag,'{category="'+cat+'"}')
    return valid

def missing_categories(valid,series,resolver):
    expected=set(POLICY['base']+POLICY['threats'])
    reported=collections.Counter(s['metric']['category'] for s in series
        if s['metric'].get('resolver')==resolver and 'category' in s['metric'])
    return len(expected-{c for c in valid if reported[c]==1})

def pressure(delta,latency,elapsed):
    if not 30<=elapsed<=120 or delta['upstream']<500 or delta['answers']<1000:return 0
    timeout=delta['timeouts']/delta['upstream']
    return int(timeout>=0.08 or (timeout>=0.03 and (delta['servfail']/delta['answers']>=0.005 or latency>=0.5)))

def patterns(now,path):
    try:
        d=json.loads(path.read_text())
        if 0<=now-d['timestamp']<150:
            return dict(pattern_stale=int(d['limited']),pattern_peak=int(d['peak']),pattern_suspects=int(d['suspects']),pattern_observed=int(d['observed']))
    except (OSError,ValueError,KeyError,TypeError):pass
    return dict(pattern_stale=1,pattern_peak=0,pattern_suspects=0,pattern_observed=0)

def main():
    now = int(time.time())
    state = json.loads((ROOT/'split.json').read_text())
    DB.mkdir(parents=True,exist_ok=True)
    OUT.mkdir(parents=True,exist_ok=True)
    for path in sorted(DB.glob('failure-*'),key=lambda p:p.stat().st_mtime,reverse=True)[100:]:
        path.unlink(missing_ok=True)
    cache = DB/'watch.json'
    prev = json.loads(cache.read_text()) if cache.exists() else {}
    data = []
    zbx = {'timestamp':now}
    def metric(name,value,labels=''):
        data.append('gardev_'+name+labels+' '+str(value))
    zbx['deferred']=int(any(state[k].get('deferred') for k in POLICY))
    zbx['quarantined']=int(any(state[k].get('quarantine') for k in POLICY))
    for key in ['deferred','quarantined']:
        metric('update_'+key,zbx[key])
    for zone in POLICY:
        checkpoint=ROOT/('.verified-'+zone+'.json')
        if checkpoint.exists():
            try:
                trust=json.loads(checkpoint.read_text())
                metric('index_expires_seconds',int(trust['expires']),'{zone="'+zone+'"}')
                metric('index_issued_seconds',int(trust['issued']),'{zone="'+zone+'"}')
            except (OSError,ValueError,KeyError,TypeError):
                metric('index_expires_seconds',0,'{zone="'+zone+'"}')
        for key in ['skipped','deferrals']:
            metric('update_'+key+'_total',state[zone].get(key,0),'{zone="'+zone+'"}')
    mem=Path('/proc/meminfo').read_text()
    metric('available_bytes',int(mem.split('MemAvailable:')[1].split()[0])*1024)
    disk=os.statvfs(ROOT)
    metric('free_bytes',disk.f_bavail*disk.f_frsize)
    metric('load_per_cpu',os.getloadavg()[0]/os.cpu_count())
    for key in ['cpu','io','memory']:
        path=Path('/proc/pressure')/key
        if path.exists():
            metric('pressure_percent',float(path.read_text().split('avg10=')[1].split()[0]),'{resource="'+key+'"}')
    valid=feed_health(state,now,metric)
    indexes={}
    for zone,cats in POLICY.items():
        z=state[zone]
        for cat in cats:
            with (ROOT/('category-'+cat+'.txt')).open('rb') as f:
                indexes[cat]=mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ)
            if cat not in valid: continue
            info=z['freshness'][cat]
            metric('feed_domains',info['total'],'{category="'+cat+'"}')
            metric('feed_mirror',int(info['origin']=='mirror'),'{category="'+cat+'"}')
            for i,src in enumerate(info['sources']):
                short=src['url'].split('/')[2] if src['url'].startswith('https://') else src['url']
                if not re.fullmatch(r'[a-zA-Z0-9.:-]+',short): raise ValueError('Bad source label')
                label='{category="%s",source="%s",slot="%d"}'%(cat,short,i)
                for field in ['total','exclusive','excluded','rejected','expired']:
                    metric('source_'+field,int(src.get(field) or 0),label)
        zbx[zone+'_age']=max(0,now-z['fetched'])
        zbx[zone+'_release']=z['release']
        zbx[zone+'_ok']=z['success']
        if zone=='base' and (ROOT/'.guard-failed').exists(): zbx['base_ok']=0
        zbx[zone+'_hash']=int(z['hash'][:12],16)
        if PORT=='53':
            status=subprocess.check_output(['rndc','zonestatus','gardev-rpz' if zone=='base' else 'gardev-threats'],text=True,timeout=5)
            active=re.search(r'^serial:\s*(\d+)',status,re.M)
            zbx[zone+'_ok']*=int(bool(active) and int(active[1])==z['serial'])
        metric('index_ok',zbx[zone+'_ok'],'{zone="'+zone+'"}')
    # All RPZ hits below are approximate log counts, excluding loopback clients.
    start=prev.get('timestamp',now-60)
    truncated=int(now-start>180)
    cmd=['journalctl','-u','named.service','-o','cat','--since','@'+str(max(start,now-180)),
         '--until','@'+str(now-1)+'.999999','-n','20001','--no-pager','-g','rpz QNAME Local-Data rewrite']
    logs=subprocess.run(cmd,text=True,capture_output=True,timeout=12)
    if logs.returncode not in (0,1) or (logs.returncode and logs.stderr.strip()): raise RuntimeError('journal error')
    lines=logs.stdout.splitlines()
    counts=collections.Counter(prev.get('counts',{}))
    for line in lines:
        if ' 127.0.0.1#' in line or ' ::1#' in line: continue
        hit=MATCH.search(line)
        if not hit: continue
        host,zone=hit[1].lower().rstrip('.'),NAMES[hit[2].lower()]
        if zone=='base':
            host=next((d for d in state['base']['selective'] if host.endswith('.'+d)),host)
        cat=next((k for k in POLICY[zone] if contains(indexes[k],host.encode())), 'other')
        counts[zone+':'+cat]+=1
    for zone,cats in POLICY.items():
        for cat in cats+['other']:
            metric('policy_rewrites_total',counts[zone+':'+cat],'{zone="%s",category="%s"}'%(zone,cat))
    metric('journal_partial',int(truncated or len(lines)>20000))
    worst=0
    checks=jobs()
    fails=collections.Counter()
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for label,proto,result,duration in pool.map(probe,[(*job,t) for job in checks for t in [False,True]]):
            labels='{check="%s",transport="%s"}'%(label,proto)
            metric('probe_success',int(result=='ok'),labels)
            metric('probe_seconds',duration,labels)
            worst=max(worst,duration)
            if result!='ok': fails[result]+=1
    zbx['failed']=sum(fails.values())
    for kind in ['servfail','timeout','wrong']:
        metric('probe_failures',fails[kind],'{reason="'+kind+'"}')
        zbx[kind]=fails[kind]
    with urlopen('http://127.0.0.1:8053/json/v1/server',timeout=4) as response:
        stats=json.load(response)
    if 'QUERY' in stats.get('opcodes',{}):metric('bind_queries_total',stats['opcodes']['QUERY'])
    rc=stats['rcodes']
    totals={'answers':sum(rc.values()),'servfail':rc.get('SERVFAIL',0),
            'timeouts':stats['views']['_default']['resolver']['stats'].get('QueryTimeout',0),
            'rewrites':stats['nsstats'].get('RPZRewrites',0)}
    resolver=stats['views']['_default']['resolver']
    counters=resolver['stats']
    cache_stats=resolver['cachestats']
    totals.update(upstream=sum(counters.get('Query'+v,0) for v in ('v4','v6')),
                  retry=counters.get('Retry',0),valfail=counters.get('ValFail',0),
                  refused=counters.get('REFUSED',0),upstream_servfail=counters.get('SERVFAIL',0),
                  hits=cache_stats['QueryHits'],misses=cache_stats['QueryMisses'])
    metric('bind_fetches',counters.get('NumFetch',0))
    for bucket in ('10','100','500','800','1600','1600+'):
        metric('bind_rtt_total',counters.get('QryRTT'+bucket,0),'{bucket="'+bucket+'"}')
    delta={k:max(0,v-prev.get('totals',{}).get(k,v)) for k,v in totals.items()}
    for k,v in totals.items(): metric('bind_'+k+'_total',v)
    zbx['servfail_pct']=round(100*delta['servfail']/max(1,delta['answers']),3) if delta['answers']>=100 else 0
    if delta['upstream']:
        zbx['timeout_pct']=round(100*delta['timeouts']/delta['upstream'],3)
    zbx['timeouts']=delta['timeouts']
    zbx.setdefault('timeout_pct',0)
    values=patterns(now,Path(os.getenv('GARDEV_SAMPLE','/var/lib/gardev-patterns/patterns.json')))
    values.update(ratio_alarm=pressure(delta,worst,now-start),upstream_count=delta['upstream'],probe_max=round(worst,4))
    for key,val in values.items():
        zbx[key]=val
        metric(key,val)
    # Compare published serials, never the per-machine SOA generation times.
    endpoint=os.getenv('GARDEV_PROMETHEUS')
    zbx['drift']=2
    if endpoint:
        try:
            with urlopen(endpoint.rstrip('/')+'/api/v1/query?query=gardev_rpz_zone_release',timeout=4) as response:
                values=json.load(response)['data']['result']
            seen={zone:[int(float(x['value'][1])) for x in values if x['metric'].get('zone')==zone] for zone in POLICY}
            if all(len(v)==2 for v in seen.values()):
                zbx['drift']=int(any(len(set(v))!=1 for v in seen.values()))
        except (OSError,ValueError,KeyError):
            pass
    metric('release_comparison',zbx['drift'])
    resolver=os.getenv('GARDEV_RESOLVER')
    zbx['feed_missing']=6-len(valid)
    if endpoint and resolver:
        from urllib.parse import urlencode
        q='gardev_rpz_category_status >= 0'
        try:
            with urlopen(endpoint.rstrip('/')+'/api/v1/query?'+urlencode({'query':q}),timeout=4) as response:
                zbx['feed_missing']=missing_categories(valid,json.load(response)['data']['result'],resolver)
        except (OSError,ValueError,KeyError,TypeError):
            zbx['feed_missing']=6
    metric('feed_missing',zbx['feed_missing'])
    current={r['name']:sorted(r['sources']) for r in state['review']}
    old=prev.get('review',current)
    changes=[d for d in current.keys()|old.keys() if current.get(d)!=old.get(d)]
    if changes:
        atomic(DB/'review-diff.json',json.dumps({'timestamp':now,'changes':{d:[old.get(d),current.get(d)] for d in changes}},indent=2))
    for cat in indexes:
        metric('review_domains',sum(cat in v for v in current.values()),'{category="'+cat+'"}')
    changed=prev.get('changes',0)+len(changes)
    zbx['review_changes']=changed
    metric('review_changes_total',changed)
    if (ROOT/'publisher.json').exists():
        from publisher import telemetry
        pub=json.loads((ROOT/'publisher.json').read_text())
        if 'release' in pub:
            for key,value in telemetry(pub,now).items():
                metric(key,value)
                zbx[key]=value
        else:
            zbx['publisher_api']=1
    metric('watch_timestamp_seconds',now)
    atomic(cache,json.dumps(dict(timestamp=now,totals=totals,counts=counts,review=current,changes=changed)))
    atomic(OUT/'gardev_watch.json',json.dumps(zbx))
    atomic(OUT/'gardev_watch.prom','\n'.join(data)+'\n')
    print(json.dumps(zbx))

if __name__=='__main__': main()
