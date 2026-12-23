'use strict'
const assert = require('node:assert/strict')
const { protectedName, parse, exclusions } = require('../lib/supplement.cjs')
const lists = { popular: new Set(['guard.io', 'lynk.id']), suffix: new Set(['pages.dev']), stars: new Set(['ck']) }
for (const name of ['pages.dev','www.pages.dev','test.ck','guard.io','www.lynk.id','ulm.ac.id','a.desa.id','x.gov','foo.sch.id','a.polri.id'])
  assert(protectedName(name, lists), name)
assert(protectedName('isp.example', lists, ['isp.example']))
assert(protectedName('sub.isp.example', lists, ['isp.example']))
assert(!protectedName('notisp.example', lists, ['isp.example']))
assert.throws(() => exclusions('1,google.com', 'com'))
const tld = new Set(['com','io','id','xyz','top','live','net','art','be'])
const feed = { min: 1, max: 20 }
const data = parse('# header\n0.0.0.0 abc.com\nabc.com\nwww.lynk.id\ntest.go.id', tld, lists, feed)
assert.deepEqual([...data.names], ['abc.com'])
assert.equal(data.excluded, 2)
for (const input of ['bad.com\nhttps://bad.com', 'guard.io','a.com\nb.com\nc.com'])
  assert.throws(() => parse(input, tld, lists, { min: 1, max: 2 }))
const scoped = (scope, input) => [...parse(input.join('\n'), tld, lists, { ...feed, scope }).names]
assert.deepEqual(scoped('judol', ['slot88.com','slot88.shop.com','antislot88.com','slot.com','slot88.co.id','slot88.biz.id']), ['slot88.com'])
assert.deepEqual(scoped('fraud-id', [
  'undian-shopee.com',
  'aktifkaann-danaa-paylateer.dzaun.web.id',
  '0ffcial.web-bantuandna.biz.id',
  'pilih-tarif-bank-bni.newss.my.id',
  'cetak-kupon-bri.cloudns.be',
  'pemesanan-gas-surya-lpg-resmi-pertamina.clowz.my.id',
  'aktiffkan-paylater.tpp.my.id',
  'surat-tilang-coretax.my.id',
  'dana.com',
  'hadiah.com',
  'klaim-dana.guard.io',
  'klaim-dana.go.id',
  'undian-shopee.co.id',
  'toko-kue.biz.id',
  'catatan-harian.my.id',
  'beetlemarket.top',
  'equifaxsettlementbreach.com',
  'bedavagbpaketleri.com'
]), [
  'undian-shopee.com',
  'aktifkaann-danaa-paylateer.dzaun.web.id',
  '0ffcial.web-bantuandna.biz.id',
  'pilih-tarif-bank-bni.newss.my.id',
  'cetak-kupon-bri.cloudns.be',
  'pemesanan-gas-surya-lpg-resmi-pertamina.clowz.my.id',
  'aktiffkan-paylater.tpp.my.id',
  'surat-tilang-coretax.my.id'
])
const indonesia = require('../lib/indonesia.cjs')
for (const d of require('../lib/registry.cjs').normal)
  assert(!indonesia(d, lists, 'fraud-id'), 'Normal control matched fraud-id: ' + d)
assert.throws(() => scoped('other', ['slot88.com']))
console.log('Supplement filters and source guards passed')

if (process.platform === 'win32') return // wc and sort are Linux client dependencies
const fs = require('node:fs')
const path = require('node:path')
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'supplement-'))
const cwd = process.cwd()
try {
  process.chdir(dir)
  fs.writeFileSync('names', 'base.example\n')
  const meta = {}
  require('../lib/supplement.cjs').augment({ supplements: [{ url: 'https://sample.invalid' }] }, meta, null, tld, null)
  assert.equal(meta.supplements[0].skipped, true)
  assert.equal(fs.readFileSync('names','utf8'), 'base.example\n')
} finally {
  process.chdir(cwd)
  fs.rmSync(dir, { recursive: true })
}
