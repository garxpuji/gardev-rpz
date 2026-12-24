import socket, struct, unittest
import conntrack as c

CLIENT,SERVER=socket.inet_aton('10.0.0.2'),socket.inet_aton('192.0.2.8')

def side(kind,proto,src,dst,sport,dport):
    ports=c.attr(1,bytes([proto]))+c.attr(2,struct.pack('>H',sport))+c.attr(3,struct.pack('>H',dport))
    return c.attr(kind|c.NESTED,c.attr(1|c.NESTED,c.attr(1,src)+c.attr(2,dst))+c.attr(2|c.NESTED,ports))

def entry(proto,sport,dport,reply):
    return b'\2\0\0\0'+side(1,proto,CLIENT,SERVER,sport,dport)+side(2,proto,SERVER,CLIENT,reply,sport)+c.attr(3,b'\0'*4)

class Flows(unittest.TestCase):
    def test_only_standby_flows(self):
        for proto in (6,17):
            self.assertEqual(c.standby(entry(proto,40001,53,15553)),(proto,CLIENT,SERVER,struct.pack('>H',40001)))
        self.assertIsNone(c.standby(entry(17,40002,53,53)))
        self.assertIsNone(c.standby(entry(17,40003,15553,15553)))
        icmp=c.attr(1|c.NESTED,c.attr(1,CLIENT)+c.attr(2,SERVER))+c.attr(2|c.NESTED,c.attr(1,b'\1'))
        self.assertIsNone(c.standby(b'\2\0\0\0'+c.attr(1|c.NESTED,icmp)+c.attr(2|c.NESTED,icmp)))

    def test_delete_targets_original_tuple(self):
        flow=c.standby(entry(17,40001,53,15553))
        (kind,body),=c.messages(c.delete(7,flow))
        self.assertEqual(kind,c.DELETE)
        self.assertEqual(c.endpoints(c.attrs(body[4:])[1]),(17,CLIENT,SERVER,struct.pack('>H',40001),struct.pack('>H',53)))
