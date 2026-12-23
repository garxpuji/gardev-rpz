"""Threats watchdog. Uses systemd credentials and a durable dispatch cooldown."""
import json,os,re,sys,time,urllib.request as web
from pathlib import Path
from datetime import datetime

def epoch(text):
    return int(datetime.fromisoformat(text.replace('Z','+00:00')).timestamp())

def decide(now,last,release,runs):
    if not runs or not 0<release<=now+60:raise ValueError('incomplete history')
    if now-release<27*60:return 'current'
    if now-last<600:return 'cooldown'
    if any(r['status']!='completed' or now-epoch(r['created_at'])<600 for r in runs):return 'busy'
    return 'dispatch'

class NoRedirect(web.HTTPRedirectHandler):
    def redirect_request(self,*args):return None

def expiry(value):
    try:return epoch(value.replace(' UTC','+00:00')) if value else 0
    except ValueError:return 0

def main():
    token=(Path(os.environ['CREDENTIALS_DIRECTORY'])/'github').read_text().strip()
    base='https://api.github.com/repos/garxpuji/gardev-rpz/'
    endpoint='actions/workflows/threats.yml/'
    def api(path,body=None):
        req=web.Request(base+path,body,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json','User-Agent':'GarDev-Publisher/2.6.5'})
        with web.build_opener(NoRedirect).open(req,timeout=15) as res:
            if not body:
                data=json.load(res)
                if path.startswith('releases'):
                    tmp=root/'health.tmp'
                    tmp.write_text(json.dumps(dict(checked=now,expires=expiry(res.headers.get('github-authentication-token-expiration')))))
                    tmp.replace(root/'health.json')
                return data
            print('dispatch HTTP',res.status)
    root=Path(os.environ['STATE_DIRECTORY'])
    flag=root/'last'
    now=int(time.time())
    release=max(epoch(r['published_at']) for r in api('releases?per_page=60') if r['prerelease'] and not r['draft'] and re.fullmatch(r'security-\d+-\d+',r['tag_name']))
    runs=api(endpoint+'runs?branch=main&per_page=15')['workflow_runs']
    reason=decide(now,int(flag.read_text()) if flag.exists() else 0,release,runs)
    print('release age',now-release,'decision',reason)
    if reason=='dispatch' and '--check' not in sys.argv:
        tmp=flag.with_suffix('.pending')
        tmp.write_text(str(now))
        tmp.replace(flag)
        api(endpoint+'dispatches',b'{"ref":"main"}')
if __name__=='__main__':main()
