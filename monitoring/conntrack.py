"""Forget client flows still mapped to the standby resolver (original port 53, reply port 15553)."""
import socket, struct

NESTED=0x8000
GET,DELETE=1<<8|1,1<<8|2  # NFNL_SUBSYS_CTNETLINK messages
REQUEST,ACK,DUMP=1,4,0x300
ERROR,DONE=2,3

def attr(kind,data):
    size=4+len(data)
    return struct.pack('=HH',size,kind)+data+b'\0'*(-size%4)

def attrs(data):
    found={}
    while len(data)>=4:
        size,kind=struct.unpack_from('=HH',data)
        if size<4: break
        found[kind&0x3fff]=data[4:size]
        data=data[size+3&~3:]
    return found

def endpoints(data):
    part=attrs(data)
    ip,proto=attrs(part[1]),attrs(part[2])
    return proto[1][0],ip[1],ip[2],proto.get(2),proto.get(3)

def standby(body):
    """Return the original tuple when this entry maps port 53 to the standby."""
    entry=attrs(body[4:])
    proto,src,dst,sport,dport=endpoints(entry[1])
    if proto not in (6,17) or dport!=struct.pack('>H',53): return None
    if endpoints(entry[2])[3]!=struct.pack('>H',15553): return None
    return proto,src,dst,sport

def packet(kind,flags,seq,data=b''):
    body=struct.pack('>BBH',socket.AF_INET,0,0)+data
    return struct.pack('=IHHII',16+len(body),kind,flags,seq,0)+body

def delete(seq,flow):
    proto,src,dst,sport=flow
    ips=attr(1|NESTED,attr(1,src)+attr(2,dst))
    ports=attr(2|NESTED,attr(1,bytes([proto]))+attr(2,sport)+attr(3,struct.pack('>H',53)))
    return packet(DELETE,REQUEST|ACK,seq,attr(1|NESTED,ips+ports))

def messages(data):
    while len(data)>=16:
        size,kind=struct.unpack_from('=IH',data)
        yield kind,data[16:size]
        data=data[size+3&~3:]

def code(body):
    return -struct.unpack_from('=i',body)[0]

def flows(link):
    link.send(packet(GET,REQUEST|DUMP,0))
    found=[]
    while True:
        for kind,body in messages(link.recv(1<<17)):
            if kind==DONE: return found
            if kind==ERROR: raise OSError(code(body),'conntrack dump failed')
            flow=standby(body)
            if flow: found.append(flow)

def purge():
    with socket.socket(socket.AF_NETLINK,socket.SOCK_RAW,12) as link:
        link.bind((0,0))
        link.settimeout(3)
        found=flows(link)
        for seq,flow in enumerate(found,1):
            link.send(delete(seq,flow))
            for _,body in messages(link.recv(4096)):
                if code(body) not in (0,2): raise OSError(code(body),'conntrack delete failed')  # 2: already expired
    return len(found)

if __name__=='__main__':
    total=0
    for _ in range(3):
        n=purge()
        total+=n
        if not n: break
    print('Released',total,'standby flows')
