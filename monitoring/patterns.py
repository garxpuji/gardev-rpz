"""Sample outgoing IPv4 DNS resolution only. Persist counts, never clients or labels."""
import collections,ctypes,ipaddress,json,math,os,re,subprocess,time
from pathlib import Path

def random_like(label):
    if not re.fullmatch('[a-z0-9]{6,48}',label) or label.isdigit():return False
    if label.isalpha() and len(label)<12:return False
    return -sum(p*math.log2(p) for n in collections.Counter(label).values()
                for p in [n/len(label)])>=2.2

def suffix():
    lib=ctypes.CDLL('libpsl.so.5')
    lib.psl_builtin.restype=ctypes.c_void_p
    lib.psl_registrable_domain.argtypes=[ctypes.c_void_p,ctypes.c_char_p]
    lib.psl_registrable_domain.restype=ctypes.c_char_p
    ctx=lib.psl_builtin()
    if not ctx:raise RuntimeError('public suffix list unavailable')
    return lambda name:(lib.psl_registrable_domain(ctx,name.encode()) or b'').decode()

def analyze(lines,base,end):
    pending={}
    groups=collections.defaultdict(set)
    seen=0
    limited=False
    for line in lines:
        fields=line.split()
        if len(fields)<9 or fields[3]!='IP' or fields[5]!='>':continue
        match=re.match('[0-9]+',fields[7])
        if not match:continue
        tx=match[0]
        src,dst=fields[4],fields[6].rstrip(':')
        if fields[2]=='In':
            pending.pop((dst,src,tx),None)
            continue
        if fields[2]!='Out' or not dst.endswith('.53'):continue
        q=re.search(r' (?:A|AAAA|HTTPS)\? ([a-zA-Z0-9.-]{1,253})\. ',line)
        if not q:continue
        seen+=1
        name=q[1].lower()
        label=name.split('.')[0]
        if not random_like(label):continue
        root=base(name)
        if not root or name==root:continue
        if len(groups)>=4096 or len(pending)>=20000 or len(groups[root])>=2048:
            limited=True
            continue
        key=hash(label)
        groups[root].add(key)
        pending[src,dst,tx]=(root,key,float(fields[0]))
    missed=collections.defaultdict(set)
    for root,key,ts in pending.values():
        if ts<=end()-2:missed[root].add(key)
    hits={r:len(v) for r,v in groups.items() if len(v)>=15 and len(missed[r])>=len(v)*0.5}
    return dict(observed=seen,peak=max(map(len,groups.values()),default=0),suspects=len(hits),
                limited=int(limited),candidates=dict(sorted(hits.items(),key=lambda x:-x[1])[:10]))

def main():
    ip=str(ipaddress.IPv4Address(os.environ['RESOLVER_IP']))
    expr=f'udp and ((src host {ip} and src portrange 1024-65535 and dst port 53) or (src port 53 and dst host {ip} and dst portrange 1024-65535))'
    duration=int(os.getenv('SAMPLE_SECONDS','50'))
    args=['timeout',str(duration),'tcpdump','-p','-nn','-tt','-l','-i','any','-s','384',expr]
    with subprocess.Popen(args,stdout=subprocess.PIPE,text=True,errors='replace') as proc:
        result=analyze(proc.stdout,suffix(),time.time)
        if proc.wait()!=124 or not result['observed']:raise RuntimeError('incomplete sample')
    result.update(timestamp=int(time.time()),seconds=duration)
    target=Path(os.environ['STATE_DIRECTORY'])/'patterns.json'
    tmp=target.with_suffix('.pending')
    tmp.write_text(json.dumps(result))
    tmp.replace(target)
    print({k:v for k,v in result.items() if k!='candidates'})

if __name__=='__main__':main()
