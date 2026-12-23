"""Poll public Threats builds and apply a pinned release under the existing lock."""
import datetime as dt,json,os,re,subprocess,sys,time
from pathlib import Path
from urllib.request import urlopen,Request
ROOT=Path(os.getenv('GARDEV_ROOT','/etc/bind/gardev-rpz'))
FILE=ROOT/'publisher.json'
PHASE=ROOT/'.publisher-phase'
def stamp(s):
    return int(dt.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())

def latest(rows):
    return max((r for r in rows if r['prerelease'] and not r['draft'] and
                re.fullmatch(r'security-\d+-\d+',r['tag_name'])),key=lambda r:r['published_at'])

def get(url):
    with urlopen(Request(url,headers={'User-Agent':'GarDev-RPZ/2.7.1'}),timeout=18) as response:
        return json.load(response)

def record(s):
    tmp=FILE.with_suffix('.pending')
    tmp.write_text(json.dumps(s))
    tmp.chmod(0o644)
    tmp.replace(FILE)

def should_apply(s,z,tag,now):
    return s.get('applied_tag')!=tag or not z['success'] or now-z['checked']>=1800 or bool(s.get('error'))

def index_ready(repo,tag,read=get):
    # Readiness hint only. split.cjs independently verifies the signature and exact tag.
    try:
        doc=read('https://github.com/'+repo+'/releases/download/gardev-index/index.json?tag='+tag+'&slot='+str(int(time.time())//60))
        index=json.loads(doc['payload'])
        return index['repository']==repo and index['channels']['threats']['tag']==tag
    except (OSError,ValueError,TypeError,KeyError):
        return False

def main():
    now=int(time.time())
    cfg=json.loads((ROOT/'local.json').read_text())
    repo=cfg['repository']
    if not re.fullmatch(r'[\w.-]+/[\w.-]+',repo): raise ValueError('repository')
    api='https://api.github.com/repos/'+repo
    s=json.loads(FILE.read_text()) if FILE.exists() else {}
    s.update(poll=now,api_error=0)
    if now-s.get('build_checked',0)>=590:
        try:
            runs=get(api+'/actions/workflows/threats.yml/runs?per_page=20')['workflow_runs']
            run=next(r for r in runs if r['status']=='completed' and r['head_branch']=='main')
            s.update(build=stamp(run['updated_at']),duration=stamp(run['updated_at'])-stamp(run['run_started_at']),
                     build_failed=int(run['conclusion']!='success'),build_checked=now)
        except Exception as exc:
            print('build API',type(exc).__name__)
            s['api_error']=1
    try:
        r=latest(get(api+'/releases?per_page=60'))
        tag=r['tag_name']
        published=stamp(r['published_at'])
        s.update(release=published,tag=tag,release_checked=now)
    except Exception as exc:
        s.update(api_error=1)
        record(s)
        raise RuntimeError('release API unavailable') from exc
    if not 0<=now-published<7200:
        record(s)
        print('Publisher late; keeping verified zone')
        return
    z=json.loads((ROOT/'split.json').read_text())['threats']
    if not should_apply(s,z,tag,now):
        record(s)
        print('Already applied',tag)
        return
    if cfg.get('signedIndex') and now-published<300 and not index_ready(repo,tag):
        record(s)
        print('Waiting for signed channel metadata',tag)
        return
    PHASE.write_text('1')
    record(s)
    env=dict(os.environ,GARDEV_BASE_URL='https://github.com/'+repo+'/releases/download/'+tag+'/',GARDEV_PHASE=str(PHASE))
    result=subprocess.run(['/usr/local/sbin/gardev-rpz','threats'],env=env)
    if result.returncode:
        s.update(error=int(PHASE.read_text()),failure=int(time.time()))
    else:
        if s.get("applied_tag")!=tag:
            s["first_applied"]=int(time.time())
        s.update(error=0,applied_tag=tag,verified=int(time.time()))
    record(s)
    sys.exit(result.returncode)

def telemetry(data,now):
    metrics=dict(publisher_age=max(0,now-data['release']),publisher_failed=data.get('build_failed',0),
                publisher_api=int(bool(data.get('api_error')) or now-data['poll']>900 or now-data.get('build_checked',0)>1500),
                publisher_error=data.get('error',0),publisher_build=data.get('build',0),publisher_duration=data.get('duration',0),
                publisher_release=data['release'],publisher_verified=data.get('verified',0),publisher_poll=data['poll'],
                publisher_pending=int(data.get('tag')!=data.get('applied_tag')))
    if not metrics['publisher_pending'] and data.get('first_applied',0)>=data['release']:
        metrics['publisher_apply_seconds']=data['first_applied']-data['release']
    return metrics
if __name__=='__main__':main()
