"""Forget client flows still mapped to the standby resolver (original port 53, reply port 15553)."""
import re, socket, struct
from pathlib import Path

TABLE=Path('/proc/net/nf_conntrack')
FLOW=re.compile(r'ipv4\s+2\s+(?:udp|tcp)\s+(\d+)\s.*?src=(\S+) dst=(\S+) sport=(\d+) dport=53 '
                r'.*?src=\S+ dst=\S+ sport=15553 dport=\d+')
NESTED=0x8000

def parse(text):
    found=map(FLOW.match,text.splitlines())
    return [(int(m[1]),m[2],m[3],int(m[4])) for m in found if m]

def flows():
    return parse(TABLE.read_text())

def attr(kind,data):
    size=4+len(data)
    return struct.pack('=HH',size,kind)+data+b'\0'*(-size%4)

def message(seq,flow):
    proto,src,dst,port=flow
    ips=attr(1|NESTED,attr(1,socket.inet_aton(src))+attr(2,socket.inet_aton(dst)))
    ports=attr(2|NESTED,attr(1,bytes([proto]))+attr(2,struct.pack('>H',port))+attr(3,struct.pack('>H',53)))
    body=struct.pack('>BBH',socket.AF_INET,0,0)+attr(1|NESTED,ips+ports)
    # IPCTNL_MSG_CT_DELETE with NLM_F_REQUEST|NLM_F_ACK
    return struct.pack('=IHHII',16+len(body),1<<8|2,1|4,seq,0)+body

def purge():
    found=flows()
    with socket.socket(socket.AF_NETLINK,socket.SOCK_RAW,12) as link:
        link.bind((0,0))
        link.settimeout(3)
        for seq,flow in enumerate(found,1):
            link.send(message(seq,flow))
            code=-struct.unpack('=i',link.recv(4096)[16:20])[0]
            if code not in (0,2): raise OSError(code,'conntrack delete failed')  # 2: already expired
    return len(found)

if __name__=='__main__':
    total=0
    for _ in range(3):
        n=purge()
        total+=n
        if not n: break
    print('Released',total,'standby flows')
