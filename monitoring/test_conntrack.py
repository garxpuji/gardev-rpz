import struct, unittest
import conntrack as c

ROW='ipv4     2 {} 17 106 src=10.0.0.2 dst=192.0.2.8 sport={} dport=53 src=192.0.2.8 dst=10.0.0.2 sport={} dport={} [ASSURED] mark=0 zone=0 use=2\n'

class Flows(unittest.TestCase):
    def test_only_standby_flows(self):
        text=(ROW.format('udp      17',40001,15553,40001)+ROW.format('udp      17',40002,53,40002)
              +ROW.format('tcp      6',40003,15553,40003).replace('106 src','106 ESTABLISHED src',1)
              +ROW.format('udp      17',15553,53,15553))
        self.assertEqual(c.parse(text),[(17,'10.0.0.2','192.0.2.8',40001),(6,'10.0.0.2','192.0.2.8',40003)])

    def test_message(self):
        data=c.message(7,(17,'10.0.0.2','192.0.2.8',40001))
        size,kind,flags,seq,_=struct.unpack('=IHHII',data[:16])
        self.assertEqual((size,kind,flags,seq),(len(data),0x102,5,7))
        self.assertIn(struct.pack('>H',40001),data)
