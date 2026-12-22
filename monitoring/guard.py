"""Base transaction. All commands run under the updater's exclusive sync.lock."""
import concurrent.futures, json, os, shutil, subprocess, sys, time
from pathlib import Path
import watch

ROOT=watch.ROOT
HERE=Path(__file__).resolve().parent
ACTIVE=ROOT/'.guard-active'
FAILED=ROOT/'.guard-failed'
DRAIN=ROOT/'.guard-drain'
SERVICE='gardev-sidecar.service'
FILES=['rpz.zone','split.json','state.json','base.names']+['category-'+c+'.txt' for c in watch.POLICY['base']]
LOG=Path('/run/gardev-sidecar.log')
PROM=watch.OUT/'gardev_guard.prom'

def run(*args,timeout=30):
    return subprocess.check_output(args,text=True,timeout=timeout).strip()

def route(action):
    run('bash',str(HERE/'route.sh'),action)

def healthy(port):
    watch.PORT=str(port)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        results=list(pool.map(watch.probe,[(*job,t) for job in watch.jobs() for t in (False,True)]))
    failures=[r for r in results if r[2]!='ok']
    if failures:
        raise RuntimeError(str(failures))
    return max(r[3] for r in results)

def validate(port):
    for n in range(3):
        try:
            return healthy(port)
        except RuntimeError:
            if n==2: raise
            time.sleep(2)

def mark(path,text=''):
    tmp=path.with_name(path.name+'.new')
    tmp.write_text(text)
    tmp.replace(path)

def report(outcome,after):
    before=(ACTIVE/'before').read_text()
    watch.atomic(PROM,f'gardev_guard_before_seconds {before}\ngardev_guard_after_seconds {after}\n'
                 f'gardev_guard_rollback {outcome}\ngardev_guard_timestamp_seconds {int(time.time())}\n')

def preflight():
    available=int(Path('/proc/meminfo').read_text().split('MemAvailable:')[1].split()[0])
    if available<18*1024**2: raise RuntimeError('Need 18 GiB available for overlap')
    if shutil.disk_usage(ROOT).free<3*1024**3: raise RuntimeError('Low disk')
    run('systemctl','is-active','--quiet','named')
    run('named-checkconf')

def start():
    run('systemctl','start',SERVICE)
    for n in range(270):
        run('systemctl','is-active','--quiet',SERVICE)
        if LOG.exists():
            data=LOG.read_bytes()[:4000000]
            if all(('rpz: '+zone+': reload done: success').encode() in data for zone in watch.NAMES):
                validate(15553)
                return
        time.sleep(1)
    raise RuntimeError('Sidecar readiness timeout')

def stop():
    route('clean')
    run('systemctl','stop',SERVICE,timeout=100)
    LOG.unlink(missing_ok=True)
    DRAIN.unlink(missing_ok=True)

def begin():
    if ACTIVE.exists() or DRAIN.exists(): raise RuntimeError('Unfinished transaction')
    preflight()
    before=validate(53)
    staging=ROOT/'.guard-preparing'
    if staging.exists(): shutil.rmtree(staging)
    staging.mkdir(mode=0o700)
    for name in FILES: os.link(ROOT/name,staging/name)
    mark(staging/'before',str(before))
    staging.rename(ACTIVE)
    start()
    mark(ACTIVE/'routing')
    route('start')
    mark(ACTIVE/'armed')

def finish():
    if (ACTIVE/'routing').exists():
        route('direct')
        mark(DRAIN,str(time.time()+130))
    else: stop()
    done=ROOT/'.guard-done'
    if done.exists(): shutil.rmtree(done)
    ACTIVE.rename(done)
    shutil.rmtree(done)

def commit():
    run('systemctl','is-active','--quiet',SERVICE)
    after=validate(53)
    report(0,after)
    FAILED.unlink(missing_ok=True)
    finish()

def restore():
    for name in FILES:
        tmp=ROOT/('.restore-'+name)
        tmp.unlink(missing_ok=True)
        if (ROOT/name).exists() and (ROOT/name).samefile(ACTIVE/name): continue
        os.link(ACTIVE/name,tmp)
        os.replace(tmp,ROOT/name)
    # BIND can skip a restored hard link with mtime older than the last load.
    time.sleep(1.1)
    os.utime(ROOT/'rpz.zone',None)
    run('rndc','reload','gardev-rpz')
    expected=json.loads((ROOT/'split.json').read_text())['base']['serial']
    for n in range(310):
        if f'serial: {expected}' in run('rndc','zonestatus','gardev-rpz').splitlines():
            logs=run('journalctl','-u','named.service','-o','cat','-n','1','--no-pager','-g','^rpz: gardev-rpz: reload')
            if logs.endswith('reload done: success'): return
        time.sleep(1)
    raise RuntimeError('Restore timeout')

def recover():
    if not ACTIVE.exists():
        if DRAIN.exists() and time.time()>=float(DRAIN.read_text()) and not run('ss','-Hnt','sport','=','15553'):
            stop()
        return
    mark(FAILED,str(time.time()))
    if (ACTIVE/'armed').exists():
        restore()
        run('node',str(HERE/'split.cjs'),'metrics')
        report(1,validate(53))
    finish()

if __name__=='__main__':
    {'begin':begin,'check':lambda:validate(53),'commit':commit,'recover':recover}[sys.argv[1]]()
