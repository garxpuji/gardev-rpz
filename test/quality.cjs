'use strict'
const assert = require('node:assert/strict')
const { decide } = require('../lib/quality.cjs')
const hospital = 'rsup-drsitanala.go.id'
const bet = 'bet365.com'
const both = ['trustpositif', 'gambling']
function test(name, sources, allow = [], block = [], target = 'redirect.example.') {
  return decide(new Map([[name, new Set(sources)]]), new Set(allow), new Set(block), target)
}
assert(test(bet, both).wildcard.has(bet))
for (const d of ['r2.dev', 'firm.in', 'mybluehost.me', 'other.com', 'test.sch.id', 'ulm.ac.id'])
  assert.equal(test(d, both).wildcard.size, 0)
for (const s of both) assert.equal(test(bet, [s]).wildcard.size, 0)
for (const d of [bet, 'login.' + bet]) {
  assert.equal(test(bet, both, [d]).wildcard.size, 0)
  assert.equal(test(bet, both, [], [], d + '.').wildcard.size, 0)
}
assert(test(hospital, ['adult']).exceptions.has(hospital))
for (const s of ['malware', 'phishing', 'trustpositif', 'gambling'])
  assert.equal(test(hospital, ['adult', s]).exceptions.size, 0)
assert.equal(test(hospital, ['adult'], [], [hospital]).exceptions.size, 0)
assert.equal(test('www.' + hospital, ['adult']).exceptions.size, 0)
assert.equal(test('ulm.ac.id', ['malware']).review.length, 1)
assert.equal(test('ulm.ac.id', ['malware']).exceptions.size, 0)
assert.equal(test('bca.co.id', ['malware']).review[0].critical, true)
assert.equal(test('bca.co.id', ['malware']).exceptions.size, 0)
console.log('Selective wildcard, clinical exception and institutional review checks passed')
const registry = require('../lib/registry.cjs')
assert(new Set(registry.normal).size >= 2000)
for (const d of registry.protected) assert(test(d, ['malware']).review[0].critical)
for (const record of Object.values(registry.records)) {
  assert(Number.isFinite(Date.parse(record.until)))
  for (const d of record.domains) {
    assert.equal(require('../lib/policy.cjs').domain(d), d)
    assert(!registry.normal.includes(d))
    assert(!test(d, ['malware']).review.length)
  }
}
