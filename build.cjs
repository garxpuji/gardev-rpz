'use strict'
const fs = require('node:fs')
const { domain, guard, select, token } = require('./lib/policy.cjs')
const { run, download, extractFeed, digest, json, save, gzip, unpack, rm, count, sort, rules, scan, zone } = require('./lib/io.cjs')
const feeds = require('./config/feeds.json'), profiles = require('./config/profiles.json')
const { validateBody, retryContent, reusable } = require('./lib/feed.cjs')
const { prepare, augment } = require('./lib/supplement.cjs')
let exclusions
const baseOnly = process.argv.includes('--base')
const baseCats = ['trustpositif','adult','gambling']
const fast = process.argv.includes('--threats')
const fixture = process.argv.includes('--fixture')
const now = Math.floor(Date.now() / 1000)
const old = fs.existsSync('previous/statistics.json') ? json('previous/statistics.json') : {}
const stats = { version: 2, release: '2.7.2', serial: Math.max(now, (old.serial || 0) + 1), built: new Date().toISOString(), categories: {}, profiles: {} }
const dir = 'dist/'

function delta(current, previous) {
  if (!previous) return { added: null, removed: null }
  const num = flag => Number(run('bash', ['-o', 'pipefail', '-c', 'comm "$1" "$2" "$3" | wc -l', 'delta', flag, previous, current]).trim())
  return { added: num('-13'), removed: num('-23') }
}

function previous(k) {
  if (!old.categories?.[k]) return null
  const file = 'previous/' + k + '.txt.gz'
  if (!fs.existsSync(file)) return null
  if (digest(file) !== old.categories[k].sha256) throw Error('Previous hash mismatch ' + k)
  unpack(file, 'prev')
  return 'prev'
}

async function category(k, feed, tlds) {
  if (!token.test(k)) throw Error('Invalid category')
  const before = old.categories?.[k]
  const prev = previous(k)
  const base = dir + k + '.txt.gz'
  let meta = { fetched: now, origin: 'primary', sources: [] }
  const min = fixture ? 1 : feed.min
  const minRatio = feed.minRatio ?? 0.75
  const maxRatio = feed.maxRatio ?? 2.5

  async function fetchList(urls, origin) {
    const files = []
    meta.sources = []
    meta.origin = origin
    try {
      for (const [i, url] of urls.entries()) {
        if (fixture) {
          fs.writeFileSync('raw', '0.0.0.0 ' + k + '.example\n' + k + '.example\nshared.example\ninvalid\n')
        } else {
          let info
          try {
            info = download(url, 'dl')
          } catch (error) {
            // curl already retried transport errors.
            error.transport = true
            throw error
          }
          console.log(k, origin, 'source', i, JSON.stringify(info))
          extractFeed('dl', url, 'raw')
          validateBody('raw', info.type)
        }
        let rejected = 0
        await scan('raw', 'parsed', line => {
          const trimmed = line.trim()
          if (!trimmed || trimmed.startsWith('#')) return
          const d = domain(trimmed, tlds)
          if (!d) { rejected++; return }
          return d + '\n'
        })
        rm('dl', 'raw')
        const name = 'part' + i
        files.push(name)
        sort(['parsed'], name)
        rm('parsed')
        const n = count(name)
        console.log(k, origin, 'unique', n, 'rejected', rejected)
        const prior = before?.sources?.find(x => x.url === url)
        const baseline = k === 'phishing' ? (before?.primaryTotal ?? before?.total) : prior?.total
        guard(n, urls.length === 1 ? min : 1, baseline, minRatio, maxRatio)
        meta.sources.push({ url, total: n, rejected })
      }
      sort(files, 'names')
      files.forEach((file, i) => fs.copyFileSync(file, 'src-' + k + '-' + i))
      const sameOrigin = before && !before.stale && before.origin === origin
      guard(count('names'), min, sameOrigin ? (before.primaryTotal ?? before.total) : null, minRatio, maxRatio)
    } finally {
      rm('dl', 'raw', 'parsed', ...files)
    }
  }

  const fetchChecked = (urls, origin) => retryContent(k, origin, () => fetchList(urls, origin))
  try {
    try {
      await fetchChecked(feed.urls, 'primary')
    } catch (e) {
      if (!feed.mirror || process.env.ALLOW_MIRROR !== 'yes') throw e
      console.warn('::warning::Primary failed for ' + k + ' (' + e.message + '); falling back to mirror')
      await fetchChecked([feed.mirror], 'mirror')
    }
  } catch (e) {
    if (fixture || !prev || !reusable(before)) {
      rm('prev', 'names', 'zone')
      throw e
    }
    console.warn('::warning::Reusing last known good category ' + k + ' (' + e.message + ')')
    fs.copyFileSync(prev, 'names')
    meta = { ...before, stale: true }
  }

  try {
    if (feed.supplements && !fixture && !meta.stale) augment(feed, meta, before, tlds, exclusions)
    if (k === 'trustpositif' && !meta.stale) fs.linkSync('names', 'trust-current')
    meta.total = count('names')
    Object.assign(meta, delta('names', prev))
    meta.unchangedSince = meta.added === 0 && meta.removed === 0
      ? (before?.unchangedSince || before?.fetched || meta.fetched) : meta.fetched
    gzip('names', base)
    meta.sha256 = digest(base)
    stats.categories[k] = meta
    await zone('names', 'zone', stats.serial)
    gzip('zone', dir + 'rpz-' + k + '.zone.gz')
    console.log(k, meta.total, meta.origin, meta.stale ? 'stale' : 'fresh')
  } finally {
    rm('prev', 'names', 'zone')
  }
}

async function main() {
  fs.mkdirSync(dir)
  fs.mkdirSync('work')
  const root = process.cwd()
  const allow = fixture ? new Set() : rules('config/allow.txt')
  const block = fixture ? new Set() : rules('config/block.txt')
  process.chdir('work')

  const tlds = new Set(['example'])
  if (!fixture) {
    download('https://data.iana.org/TLD/tlds-alpha-by-domain.txt', 'iana', 2000000)
    for (const t of fs.readFileSync('iana', 'utf8').toLowerCase().split(/\s+/)) {
      if (/^[a-z0-9-]+$/.test(t)) tlds.add(t)
    }
    rm('iana')
    if (tlds.size < 1000) throw Error('Incomplete IANA TLD list')
    tlds.delete('example')
  }

  fs.symlinkSync(root + '/dist', 'dist', 'dir')
  if (fs.existsSync(root + '/previous')) fs.symlinkSync(root + '/previous', 'previous', 'dir')

  if (!fixture) {
    try {
      exclusions = prepare()
      stats.exclusions = { tranco: digest('rank'), publicSuffix: digest('suffix') }
    } catch (err) {
      console.warn('::warning::Supplement filters unavailable: ' + err.message.slice(0,120))
    } finally { rm('rank.zip', 'rank', 'suffix') }
    const notices = fs.readdirSync(root + '/upstream-licenses').sort().map(name =>
      name + '\n' + fs.readFileSync(root + '/upstream-licenses/' + name, 'utf8'))
    notices.unshift('GarDev RPZ data changes '+new Date().toISOString()+'\nHaGeZi lists under GPL-3.0 https://github.com/hagezi/dns-blocklists modified by filtering, merging, normalization and sorting. See REDISTRIBUTION.md for category restrictions.')
    fs.writeFileSync(dir + 'THIRD-PARTY-NOTICES.txt', notices.join('\n\n'))
  }
  if (fast && !fixture) {
    if (!reusable(old.categories?.trustpositif)) throw Error('Missing current OJK baseline')
    fs.renameSync(previous('trustpositif'), 'trust-current')
  }
  stats.channel = fast ? 'threats' : baseOnly ? 'base' : 'full'
  for (const [k, feed] of Object.entries(feeds)) {
    if (baseOnly ? baseCats.includes(k) : !fast || profiles.security.includes(k)) await category(k, feed, tlds)
  }

  if(fast||baseOnly)require('./lib/evidence.cjs').counts(stats.categories)
  require('./lib/report.cjs')(stats.categories)
  const allowList = [...allow].sort().map(x => x + '\n').join('')
  const blockList = [...block].sort().map(x => x + '\n').join('')
  fs.writeFileSync('block', blockList)
  fs.writeFileSync(dir + 'allow.txt', '# Gardev RPZ public allowlist\n' + allowList)
  fs.writeFileSync(dir + 'block.txt', '# Gardev RPZ public blocklist\n' + blockList)

  for (const [name, list] of Object.entries(baseOnly ? {base:baseCats} : profiles)) {
    if (fast && name !== 'security') continue
    if (!token.test(name) || Object.hasOwn(feeds, name)) throw Error('Invalid profile name: ' + name)
    const group = select(list, feeds)
    const id = name === 'ultimate' ? 'combined' : name
    const oldProf = old.profiles?.[name]
    const sameCats = JSON.stringify(oldProf?.categories) === JSON.stringify(group)
    const prior = sameCats ? oldProf?.total : null

    if (!allow.size && !block.size && group.length === 1) {
      const single = group[0]
      const total = stats.categories[single].total
      guard(total, 1, prior)
      fs.copyFileSync(dir + 'rpz-' + single + '.zone.gz', dir + 'rpz-' + id + '.zone.gz')
      if (id === 'combined') fs.copyFileSync(dir + single + '.txt.gz', dir + 'domains.txt.gz')
      stats.profiles[name] = { total, categories: group, change: oldProf?.total ? total - oldProf.total : null }
      console.log(name, total, '(reused ' + single + ')')
      continue
    }

    const files = ['block']
    try {
      for (const k of group) {
        const gfile = 'group-' + k
        unpack(dir + k + '.txt.gz', gfile)
        files.push(gfile)
      }
      if (fast || baseOnly || name === 'family') {
        // Check individual sources before merging loses provenance.
        const { assess } = require('./lib/quality.cjs')
        for (const k of group) fs.linkSync('group-' + k, k + '.txt')
        const policy = assess(group, allow, block, '.')
        rm(...group.map(k => k + '.txt'))
        {
          const normal = require('./lib/registry.cjs').normal
          if (new Set(normal).size < 2000) throw Error('Regression sample too small')
          fs.writeFileSync('controls', normal.join('\n') + '\n')
          run('bash', ['-c', 'grep -Fxf controls "$@" && exit 2; test $? = 1', 'controls', ...files])
          stats.normalControls = normal.length
        }
        const critical = policy.review.filter(r => r.critical).length
        stats.familyAudit = {
          reviewCandidates: policy.review.length, criticalMatches: critical,
          wildcardCandidates: policy.wildcard.size, clinicalExceptions: policy.exceptions.size,
          malwareInstitutionMatches: policy.review.filter(r => r.sources.includes('malware')).length
        }
        if (critical) console.warn('::warning::Critical service matches detected: ' + critical)
        console.log('Family policy preview', stats.familyAudit)
      }
      sort(files, 'merged')
      rm(...files.filter(f => f !== 'block'))
      await scan('merged', 'final', d => allow.has(d) ? '' : d + '\n')
      rm('merged')
      const total = await zone('final', 'zone', stats.serial)
      guard(total, 1, prior)
      gzip('zone', dir + 'rpz-' + id + '.zone.gz')
      if (id === 'combined') gzip('final', dir + 'domains.txt.gz')
      stats.profiles[name] = { total, categories: group, change: oldProf?.total ? total - oldProf.total : null }
      console.log(name, total)
    } finally {
      rm(...files.filter(f => f !== 'block'), 'merged', 'final', 'zone')
    }
  }

  rm('block')
  stats.staleCategories = Object.keys(stats.categories).filter(k => stats.categories[k].stale)
  for (const [k, meta] of Object.entries(stats.categories)) {
    if (now - meta.unchangedSince >= 86400)
      console.warn('::warning::' + k + ' content unchanged for at least 24h. Check upstream freshness.')
  }
  stats.skippedSupplements = Object.values(stats.categories).flatMap(c =>
    (c.supplements || []).filter(x => x.skipped).map(x => x.url))
  stats.health = stats.staleCategories.length || stats.skippedSupplements.length ? 'degraded' : 'fresh'
  for (const k of stats.staleCategories) {
    if (!reusable(stats.categories[k])) throw Error('Expired fallback: ' + k)
  }
  if (!fixture && (fast || baseOnly || old.release !== stats.release) && stats.health !== 'fresh') throw Error('Incomplete upgrade, keeping previous release')
  save(dir + 'statistics.json', stats)
  fs.writeFileSync(dir + 'SHA256SUMS', fs.readdirSync(dir).sort().map(f => digest(dir + f) + '  ' + f + '\n').join(''))
}

main().catch(e => { console.error(e); process.exitCode = 1 })
