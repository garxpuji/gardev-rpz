'use strict'
const p = require('../lib/policy.cjs')
const profiles = require('../config/profiles.json')
const feeds = require('../config/feeds.json')
const check = (x, msg) => { if (!x) throw Error(msg) }
const throws = f => { try { f() } catch { return true } return false }

const t = new Set(['com', 'id'])
check(p.domain('0.0.0.0 Ad.Test.COM. # hosts', t) === 'ad.test.com', 'hosts')
check(p.domain('\uFEFFexample.id', t) === 'example.id', 'bare+bom')
for (const s of ['localhost', '1.2.3.4', '*.a.com', 'x.com CNAME .', 'https://example.id', 'example.xyz', 'bad..id', 'a.localhost', 'a.onion', '-bad.com', 'co m']) {
  check(!p.domain(s, t), s)
}
check(p.isNormalized('sub.example.id') && !p.isNormalized('Bad.id') && !p.isNormalized('bad..id'), 'isNormalized')
check(p.targetName('.') === '.' && p.targetName('nxdomain') === '.', 'target nxdomain')
check(p.targetName('nodata') === '*.', 'target nodata')
check(p.targetName('drop') === 'rpz-drop.', 'target drop')
check(p.targetName('LamanLabuh.ISP.ID') === 'lamanlabuh.isp.id.', 'target cname')
check(throws(() => p.targetName('https://bad.id')) && throws(() => p.targetName('localhost')), 'bad target')

check(p.records('x.id', false) === 'x.id CNAME .\n', 'exact')
check(p.records('x.id', false, false, 'block.isp.id.') === 'x.id CNAME block.isp.id.\n', 'redirect exact')
check(p.records('x.id', true, true).includes('*.x.id CNAME rpz-passthru.'), 'pass')
check(!p.permitted('a.x.com', new Set(['x.com']), true), 'subtree')
check(p.permitted('a.x.com', new Set(['x.com']), false), 'exact exception')

check(throws(() => p.guard(74, 1, 100, 0.75, 2.5)) && throws(() => p.guard(251, 1, 100, 0.75, 2.5)), 'guard default')
p.guard(75, 1, 100, 0.75, 2.5)
p.guard(40, 10, 100, 0.35, 4.0)
check(throws(() => p.select(['../bad'], feeds)), 'bad name')

for (const [name, list] of Object.entries(profiles)) {
  check(p.token.test(name) && p.select(list, feeds).length === list.length, name)
}
for (const [name, feed] of Object.entries(feeds)) {
  check(p.token.test(name) && Array.isArray(feed.urls) && feed.urls.length > 0, 'feed ' + name)
  check(feed.urls.every(u => u.startsWith('https://')), 'https ' + name)
  if (feed.mirror) check(feed.mirror.startsWith('https://'), 'mirror ' + name)
}
check(Object.keys(feeds).every(x => profiles.ultimate.includes(x)), 'ultimate')
console.log('Policy, target, input and profile checks passed')
