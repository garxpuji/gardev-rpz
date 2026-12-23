'use strict'
const fs = require('node:fs')
const { domain, guard } = require('./policy.cjs')
const { download, run, digest, sort, count, rm } = require('./io.cjs')
const { validateBody } = require('./feed.cjs')

function exclusions(csv, psl) {
  const popular = new Set(), suffix = new Set(), stars = new Set()
  for (const row of csv.trim().split(/\r?\n/)) {
    const [rank, name] = row.split(',')
    if (Number(rank) !== popular.size + 1 || !name) throw Error('Invalid Tranco ranking')
    popular.add(name.toLowerCase())
  }
  for (const line of psl.split(/\r?\n/)) {
    const d = line.trim()
    if (!d || d.startsWith('//') || d.startsWith('!')) continue
    if (d.startsWith('*.')) stars.add(d.slice(2))
    else suffix.add(d)
  }
  if (popular.size !== 1000000 || !popular.has('google.com') || suffix.size < 8000 ||
      !suffix.has('co.id') || !suffix.has('github.io')) throw Error('Incomplete exclusion sources')
  return { popular, suffix, stars }
}

function protectedName(d, lists, extra = []) {
  const bare = d.replace(/^www\./, '')
  const extraList = extra.length ? extra
    : (process.env.GARDEV_PROTECTED_DOMAINS || '').split(/[\s,]+/).filter(Boolean).map(x => x.toLowerCase().replace(/\.$/, ''))
  return /(^|\.)(go|ac|sch|desa|mil|polri)\.id$/.test(d) ||
    /(^|\.)(gov|edu|mil)$/.test(d) ||
    extraList.some(p => d === p || d.endsWith('.' + p)) ||
    [d, bare].some(n => lists.popular.has(n) || lists.suffix.has(n) ||
      lists.stars.has(n.slice(n.indexOf('.') + 1)))
}

function prepare() {
  download('https://tranco-list.eu/top-1m.csv.zip', 'rank.zip', 30000000, 90)
  download('https://publicsuffix.org/list/public_suffix_list.dat', 'suffix', 2000000, 60)
  run('python3', ['-c', "import zipfile; z=zipfile.ZipFile('rank.zip'); f=z.getinfo('top-1m.csv'); assert f.file_size < 80000000; open('rank','wb').write(z.read(f))"])
  return exclusions(fs.readFileSync('rank','utf8'), fs.readFileSync('suffix','utf8'))
}

function parse(raw, tlds, lists, source) {
  const names = new Set()
  let rejected = 0, excluded = 0
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const d = domain(line, tlds)
    if (!d) { rejected++; continue }
    if (protectedName(d, lists) || (source.scope && !require('./indonesia.cjs')(d, lists, source.scope))) { excluded++; continue }
    names.add(d)
  }
  guard(names.size, source.min)
  if (names.size > source.max || rejected > (names.size + (source.scope ? excluded : 0)) / 10) throw Error('Unexpected supplemental content')
  return { names, rejected, excluded }
}

// Do not let optional sources hide a broken primary or change its baseline.
function augment(feed, meta, before, tlds, lists) {
  meta.primaryTotal = count('names')
  meta.supplements = []
  for (const source of feed.supplements) {
    const { url } = source
    try {
      if (!lists) throw Error('Exclusion data unavailable')
      if (url.startsWith('review:')) {
        const { domains, until } = require('./registry.cjs').records[url]
        const days = Math.ceil((Date.parse(until) - Date.now()) / 86400000)
        if (!Number.isFinite(days)) throw Error('Invalid review deadline')
        if (days <= 14) console.warn('::warning::Review ' + url + ' before ' + until)
        if (Date.now() >= Date.parse(until)) {
          meta.supplements.push({ url, expired: true, until, total: 0, added: 0, exclusive: 0 })
          continue
        }
        const accepted = url === 'review:ojk'
          ? run('grep', ['-Fx', ...domains.flatMap(d => ['-e', d]), 'trust-current']).trim().split('\n')
          : domains
        fs.writeFileSync('supplement', accepted.join('\n') + '\n')
      } else {
        const info = download(url, 'supplement', 16000000, 90)
        validateBody('supplement', info.type)
      }
      const { names, rejected, excluded } = parse(fs.readFileSync('supplement','utf8'), tlds, lists, source)
      const previous = before?.supplements?.find(x => x.url === url)
      const scopeVersion = source.scope ? (require('./indonesia.cjs').versions?.[source.scope] ?? 1) : undefined
      const priorTotal = source.scope && (previous?.scopeVersion ?? 1) !== scopeVersion ? null : previous?.total
      guard(names.size, source.min, priorTotal, 0.5, 2)
      fs.writeFileSync('addition', [...names].sort().join('\n') + '\n')
      sort(['names','addition'], 'expanded')
      const added = count('expanded') - count('names')
      const sha256 = digest('supplement')
      fs.linkSync('addition', 'src-' + sha256)
      fs.renameSync('expanded','names')
      const entry = { url, total: names.size, rejected, excluded, added, sha256 }
      if (scopeVersion !== undefined) entry.scopeVersion = scopeVersion
      meta.supplements.push(entry)
    } catch (err) {
      console.warn('::warning::Supplement skipped ' + url + ' ' + err.message.slice(0,120))
      meta.supplements.push({ url, skipped: true })
    } finally { rm('supplement','expanded','addition') }
  }
}

module.exports = { prepare, exclusions, protectedName, parse, augment }
