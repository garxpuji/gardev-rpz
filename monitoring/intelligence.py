"""Observe local GarDev lists only. Never modify policy or invoke BIND controls."""
import base64, fcntl, json, math, mmap, os, re, shutil, sqlite3
import subprocess as sp
import sys, tempfile, time, zlib
from pathlib import Path

ROOT=Path(os.getenv('GARDEV_ROOT','/etc/bind/gardev-rpz'))
DB=ROOT/'.intelligence'
OUT=Path(os.getenv('GARDEV_OUT','/var/lib/prometheus/node-exporter'))
HERE=Path(__file__).resolve().parent
ZONES={'base':['adult','gambling','trustpositif'],'threats':['malware','phishing','cryptomining']}
CATS={k:z for z,cats in ZONES.items() for k in cats}
DAYS=dict(malware=14,phishing=7,cryptomining=30,adult=30,gambling=30,trustpositif=30)
EVENTS=('signature','checksum','rollback','fallback','expired_or_clock','transport_or_format')
ENV=dict(os.environ,LC_ALL='C')

def read(path):
    return json.loads(path.read_text())

def atomic(path,body,mode=0o600):
    tmp=path.with_name(path.name+'.pending')
    tmp.write_text(body)
    tmp.chmod(mode)
    tmp.replace(path)

def contains(path,name):
    if not path.stat().st_size:return False
    with path.open('rb') as f,mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ) as data:
        lo,hi=0,len(data)
        key=name.encode()
        while lo<hi:
            mid=(lo+hi)//2
            start=data.rfind(b'\n',lo,mid)+1 or lo
            end=data.find(b'\n',mid)
            if end<0:end=len(data)
            value=data[start:end]
            if value==key:return True
            if value<key:lo=end+1
            else:hi=start
    return False

def database():
    db=sqlite3.connect(DB/'history.sqlite',timeout=4)
    db.executescript("""
    CREATE TABLE IF NOT EXISTS events(name TEXT,cat TEXT,observed INT,present INT,release INT,PRIMARY KEY(name,cat,observed));
    CREATE TABLE IF NOT EXISTS absent(name TEXT,cat TEXT,last INT,due INT,PRIMARY KEY(name,cat));
    CREATE INDEX IF NOT EXISTS expiry ON absent(due);
    CREATE TABLE IF NOT EXISTS observations(cat TEXT,release INT,observed INT,added INT,removed INT,PRIMARY KEY(cat,release));
    CREATE TABLE IF NOT EXISTS sources(cat TEXT,url TEXT,ok INT,seen INT,PRIMARY KEY(cat,url));
    CREATE TABLE IF NOT EXISTS current(id INTEGER PRIMARY KEY,value TEXT);
    """)
    return db

def current(db):
    row=db.execute('SELECT value FROM current WHERE id=1').fetchone()
    return json.loads(row[0]) if row else {}

def delta(db,cat,previous,path,at,release,last):
    totals=[]
    for present,flag in [(1,'-13'),(0,'-23')]:
        total=0
        with sp.Popen(['comm','--check-order',flag,previous,path],env=ENV,stdout=sp.PIPE) as proc:
            for raw in proc.stdout:
                name=raw.strip().decode('ascii')
                total+=1
                if total>250000:
                    proc.kill()
                    raise RuntimeError('Observation delta exceeds cap')
                db.execute('INSERT INTO events VALUES (?,?,?,?,?)',(name,cat,at,present,release))
                if present:db.execute('DELETE FROM absent WHERE name=? AND cat=?',(name,cat))
                else:db.execute('INSERT OR REPLACE INTO absent VALUES (?,?,?,?)',(name,cat,last,last+86400*DAYS[cat]))
            if proc.wait():raise RuntimeError('Unsorted snapshot')
        totals.append(total)
    return totals

def exclusive(directory):
    # Each input is unique and C-sorted. Count names found in exactly one category.
    unique=directory/'unique'
    cmd='sort -m -- "$@" | uniq -u'
    with unique.open('wb') as out:
        sp.run(['bash','-o','pipefail','-c',cmd,'unique',*[directory/c for c in CATS]],stdout=out,check=True,env=ENV)
    result={}
    for cat in CATS:
        result[cat]=int(sp.check_output(['bash','-o','pipefail','-c','comm -12 "$1" "$2" | wc -l',
                                         'count',unique,directory/cat],env=ENV))
    unique.unlink()
    return result

def observe(db,now):
    prev=current(db)
    old=DB/prev['dir'] if prev else None
    folder=Path(tempfile.mkdtemp(dir=DB,prefix='snap-'))
    try:
        # Take immutable links under a short shared lock. No lock during diff or network I/O.
        with (ROOT/'sync.lock').open('rb') as lock:
            fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
            if (ROOT/'.guard-active').exists():raise RuntimeError('Recovery in progress')
            state=read(ROOT/'split.json')
            for cat in CATS:os.link(ROOT/('category-'+cat+'.txt'),folder/cat)
        record={'dir':folder.name,'start':prev.get('start',now),'at':now,'cats':{}}
        changed=False
        with db:
            for cat,zone in CATS.items():
                z=state[zone]
                item=z['freshness'][cat]
                prior=prev.get('cats',{}).get(cat)
                release=z['release']
                if prior and release<prior['release']:raise RuntimeError('Observation release regressed')
                new=not prior or prior['release']!=release
                if not prior or not (old/cat).samefile(folder/cat):
                    if int(sp.check_output(['wc','-l',folder/cat]).split()[0])!=item['total']:
                        raise RuntimeError('Invalid category size')
                    sp.run(['sort','-cu',folder/cat],env=ENV,check=True)
                    digest=sp.check_output(['sha256sum',folder/cat]).decode().split()[0]
                    if not new and digest!=prior['digest']:raise RuntimeError('Category changed within release')
                else:digest=prior['digest']
                if not new:
                    record['cats'][cat]=prior
                    continue
                if prior and now<=prev['at']:raise RuntimeError('Observation clock regressed')
                modified=not prior or digest!=prior['digest']
                changed|=modified
                added,removed=delta(db,cat,old/cat,folder/cat,now,release,prior['fetched']) if prior and modified else (0,0)
                record['cats'][cat]=dict(digest=digest,release=release,fetched=item['fetched'],added=added,removed=removed)
                db.execute('INSERT INTO observations VALUES(?,?,?,?,?)',(cat,release,now,added,removed))
                for src in item['sources']:
                    if src.get('expired'):continue
                    db.execute('''INSERT INTO sources VALUES(?,?,?,1) ON CONFLICT(cat,url)
                                  DO UPDATE SET ok=ok+excluded.ok,seen=seen+1''',
                               (cat,src['url'],int(not src.get('skipped') and bool(src.get('total')))))
            record['exclusive']=exclusive(folder) if changed else prev['exclusive']
            db.execute('INSERT OR REPLACE INTO current VALUES(1,?)',(json.dumps(record),))
    except BaseException:
        shutil.rmtree(folder)
        raise
    for item in DB.glob('snap-*'):
        if item!=folder and item.is_dir() and not item.is_symlink():shutil.rmtree(item)
    return record,state

def reliability(db,cat,url):
    row=db.execute('SELECT ok,seen FROM sources WHERE cat=? AND url=?',(cat,url)).fetchone()
    return dict(accepted=row[0],samples=row[1],percent=round(100*row[0]/row[1],2)) if row else None

def metrics(db,record,state,now,network):
    output=[]
    def emit(key,value,labels=''):
        output.append('gardev_'+key+labels+' '+str(value))
    emit('observation_timestamp_seconds',now)
    emit('aging_observe_only',1)
    for cat,z in CATS.items():
        label='{category="'+cat+'"}'
        emit('unique_category_domains',record['exclusive'][cat],label)
        emit('indicator_snapshot_age_seconds',max(0,now-record['cats'][cat]['fetched']),label)
        for key in ('added','removed'):
            val=db.execute('SELECT coalesce(sum('+key+'),0) FROM observations WHERE cat=? AND observed>=?',(cat,now-86400)).fetchone()[0]
            emit('indicator_'+key+'_24h',val,label)
        emit('aging_due',db.execute('SELECT count(*) FROM absent WHERE cat=? AND due<=?',(cat,now)).fetchone()[0],label)
        emit('aging_absent',db.execute('SELECT count(*) FROM absent WHERE cat=?',(cat,)).fetchone()[0],label)
        for slot,s in enumerate(state[z]['freshness'][cat]['sources']):
            rel=reliability(db,cat,s['url'])
            if not rel:continue
            src='{category="%s",slot="%d"}'%(cat,slot)
            emit('source_acceptance_percent',rel['percent'],src)
            emit('source_skips',rel['samples']-rel['accepted'],src)
            emit('source_samples',rel['samples'],src)
    for k in ZONES:
        label='{zone="'+k+'"}'
        path=ROOT/('.distribution-'+k+'.json')
        counters=read(path) if path.exists() else {}
        for event in EVENTS:
            emit('distribution_events_total',int(counters.get(event,0)),'{zone="%s",event="%s"}'%(k,event))
        c=network.get('channels',{}).get(k,{})
        for name in ('primary','mirror'):
            endpoint=c.get(name) or {}
            emit('distribution_available',int(endpoint.get('reachable',False)),'{zone="%s",endpoint="%s"}'%(k,name))
            emit('distribution_valid',int(endpoint.get('valid',False)),'{zone="%s",endpoint="%s"}'%(k,name))
        emit('mirror_consistent',int(c.get('inSync',False)),label)
        emit('mirror_lag_seconds',c.get('lag') if c.get('lag') is not None else -1,label)
        emit('signing_v2_verified',int(c.get('primary',{}).get('v2',False)),label)
    return '\n'.join(output)+'\n'

def collect():
    os.umask(0o077)
    DB.mkdir(mode=0o700,exist_ok=True)
    with (DB/'writer.lock').open('a') as guard:
        fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if shutil.disk_usage(DB).free<8*2**30:raise RuntimeError('Insufficient observation headroom')
        if int(Path('/proc/meminfo').read_text().split('MemAvailable:')[1].split()[0])<4*1024**2:
            raise RuntimeError('Low memory')
        db=database()
        if (DB/'history.sqlite').stat().st_size>1024**3:raise RuntimeError('Archive observation history')
        now=int(time.time())
        record,state=observe(db,now)
        try:
            res=sp.run(['node',HERE/'lib/distribution.cjs','mirror-status'],capture_output=True,timeout=35)
            network=json.loads(res.stdout)
        except (OSError,ValueError,sp.TimeoutExpired):
            network={}
        atomic(DB/'distribution.json',json.dumps(network))
        atomic(OUT/'gardev_intelligence.prom',metrics(db,record,state,now,network),0o644)
        print(json.dumps(dict(observation=record['at'],mode='observe-only',exclusive=record['exclusive'])))
        db.close()

def evidence_count(path,name,meta):
    active=[s for s in meta['sources'] if not s.get('expired') and not s.get('skipped') and s.get('total')]
    if len(active)==1:return 1
    if not meta.get('evidence') or not 0<meta['total']<=5000000:return None
    try:
        buf=zlib.decompressobj(31)
        data=buf.decompress(base64.b64decode(meta['evidence'],validate=True),meta['total']+1)
        if not buf.eof or len(data)!=meta['total']:return None
        line=sp.check_output(['grep','-n','-m1','-F','-x','--',name,path],env=ENV)
        n=data[int(line.split(b':')[0])-1]-48
        return n if 1<=n<=len(active) else None
    except (ValueError,IndexError,zlib.error,sp.CalledProcessError):return None

def dossier(db,state,name,now):
    record=current(db)
    if not record:raise RuntimeError('No observations yet')
    if any(state[z]['release']!=record['cats'][c]['release'] for c,z in CATS.items()):
        raise RuntimeError('Observation pending for current release')
    parents=[w for w in state['base']['selective'] if name.endswith('.'+w)]
    exact=any(contains(ROOT/(z+'.names'),name) for z in ZONES)
    owner=name if exact or not parents else max(parents,key=len)
    matches=[]
    for cat,z in CATS.items():
        path=ROOT/('category-'+cat+'.txt')
        present=contains(path,owner)
        events=[dict(observed=at,present=bool(flag),release=release) for at,flag,release in db.execute(
            'SELECT observed,present,release FROM events WHERE name=? AND cat=? ORDER BY observed',(owner,cat))]
        if not events and not present:continue
        first=events[0]['observed'] if events and events[0]['present'] else record['start']
        row=db.execute('SELECT last,due FROM absent WHERE name=? AND cat=?',(owner,cat)).fetchone()
        item=state[z]['freshness'][cat]
        last=row[0] if row else item['fetched']
        due=row[1] if row else last+DAYS[cat]*86400
        sources=[dict(url=s['url'],reliability=reliability(db,cat,s['url'])) for s in item['sources']
                 if not s.get('skipped') and not s.get('expired') and s.get('total')] if present else []
        n=evidence_count(path,owner,item) if present else 0
        matches.append(dict(category=cat,firstObserved=first,lastFeedConfirmation=last,present=present,
            reviewAfter=due,aging='due' if now>=due else ('current' if present else 'absent'),
            sourceCount=n,possibleSources=sources,events=events))
    active=[m for m in matches if m['present']]
    low=sum(m['sourceCount'] or 1 for m in active)
    high=sum(m['sourceCount'] or max(1,len(m['possibleSources'])) for m in active)
    reviewed=any(x['name']==owner for x in state['review'])
    exception=any(owner in state[z]['exceptions'] for z in ZONES)
    return dict(domain=name,owner=owner,observationOnly=True,observedAt=record['at'],exact=exact,wildcard=parents,
        review='scoped exception' if exception else 'manual review' if reviewed else 'unreviewed',
        sourceCount=low if low==high else None,sourceCountBounds=[low,high],
        confidence='no active feed evidence' if not active else 'multiple feed entries' if low>1 else 'limited',
        categories=matches)

def review(db,state,now):
    return dict(observationOnly=True,observedAt=current(db).get('at'),institutions=state['review'],
        exceptions={k:state[k]['exceptions'] for k in ZONES},
        absent=db.execute('SELECT count(*) FROM absent').fetchone()[0],
        due=db.execute('SELECT count(*) FROM absent WHERE due<=?',(now,)).fetchone()[0],
        oldestDue=db.execute('SELECT name,cat,last,due FROM absent WHERE due<=? ORDER BY due LIMIT 100',(now,)).fetchall())

def benchmark():
    result={}
    for proto in ['tcp','notcp']:
        values=[]
        for _ in range(5):
            for name in ['bri.co.id','www.google.com','probe.bet365.com']:
                text=sp.check_output(['dig','@127.0.0.1',name,'A','+'+proto,'+tries=1','+time=2'],timeout=4,text=True)
                if not re.search(r'status: (NOERROR|NXDOMAIN)',text):raise RuntimeError('DNS probe failed')
                values.append(int(re.search(r'Query time: (\d+)',text)[1]))
                time.sleep(.1)
        result['udp' if proto=='notcp' else 'tcp']={'samples':len(values),**{
            'p%d_ms'%p:sorted(values)[math.ceil(len(values)*p/100)-1] for p in (50,95,99)}}
    return result

def main():
    cmd=sys.argv[1]
    if cmd=='collect':
        try:return collect()
        except BlockingIOError:
            print('Busy, retry on next observation')
            return
    if cmd=='benchmark':print(json.dumps(benchmark(),indent=2));return
    if not (DB/'history.sqlite').exists():raise SystemExit('Enable the optional intelligence collector first')
    with (ROOT/'sync.lock').open('rb') as lock:
        fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
        db=sqlite3.connect((DB/'history.sqlite').resolve().as_uri()+'?mode=ro',uri=True)
        db.execute('BEGIN')
        state=read(ROOT/'split.json')
        now=int(time.time())
        if cmd=='review':result=review(db,state,now)
        else:
            name=sys.argv[2].lower().removesuffix('.') if len(sys.argv)==3 else ''
            if not re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)+',name) or len(name)>235:raise SystemExit('Expected domain')
            result=dossier(db,state,name,now)
            for cat in result['categories']:
                cat.pop('events' if cmd=='reputation' else 'possibleSources')
        print(json.dumps(result,indent=2))

if __name__=='__main__':main()
