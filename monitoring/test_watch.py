import unittest, tempfile, mmap, random
from watch import contains, MATCH

class TestWatch(unittest.TestCase):
    def test_sorted(self):
        rng=random.Random(42)
        keys=sorted(set(str(rng.randrange(20000)).encode()+b'.id' for _ in range(4000)))
        truth=set(keys)
        with tempfile.TemporaryFile() as f:
            f.write(b'\n'.join(keys)+b'\n')
            f.flush()
            with mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ) as idx:
                for i in range(20001):
                    d=str(i).encode()+b'.id'
                    self.assertEqual(contains(idx,d),d in truth)
    def test_log(self):
        self.assertIsNotNone(MATCH.search('rpz QNAME Local-Data rewrite a.example/A/IN via a.example.gardev-threats'))
        self.assertIsNone(MATCH.search('rpz QNAME Local-Data rewrite a.example/A/IN via a.example.safesearch'))
if __name__=='__main__':unittest.main()
