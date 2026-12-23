'use strict'
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto')
const { guard, select, targetName } = require('./lib/policy.cjs')
const { run, download, digest, json, save, unpack, rm, count, sort, rules, scan, zone } = require('./lib/io.cjs')
const profiles = require('./config/profiles.json'), feeds = require('./config/feeds.json')

const { assess, localProtected } = require('./lib/quality.cjs')
const root = process.env.GARDEV_ROOT || '/etc/bind/gardev-rpz'
const cfg = json(root + '/local.json')
const dst = root + '/rpz.zone', state = root + '/state.json', zoneConf = root + '/zone.conf'
const mode = process.argv[2] || 'update'
const asJson = process.argv.includes('--json')
const now = Math.floor(Date.now() / 1000)
const wait = ms => new Promise(r => setTimeout(r, ms))

function activeSerial(strict = true) {
  try {
    const s = run('rndc', ['zonestatus', 'gardev-rpz'], null, !strict).match(/^\s*serial:\s*(\d+)/m)
    if (!s) throw Error('No active SOA serial')
    return Number(s[1])
  } catch (e) {
    if (strict) throw e
    return null
  }
}

function writeMetrics(ok, info = {}) {
  if (!cfg.metricsFile || typeof cfg.metricsFile !== 'string') return
  try {
    const targetFile = path.resolve(root, cfg.metricsFile)
    const dir = path.dirname(targetFile)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const tmp = targetFile + '.tmp.' + process.pid
    const prof = String(cfg.profile || 'unknown').replace(/[^a-z0-9_-]/gi, '')
    const body = [
      '# HELP gardev_rpz_sync_success Whether the last Gardev RPZ sync succeeded (1=ok, 0=error).',
      '# TYPE gardev_rpz_sync_success gauge',
      'gardev_rpz_sync_success ' + (ok ? 1 : 0),
      '# HELP gardev_rpz_last_sync_timestamp_seconds Unix timestamp of last sync attempt.',
      '# TYPE gardev_rpz_last_sync_timestamp_seconds gauge',
      'gardev_rpz_last_sync_timestamp_seconds ' + now,
      '# HELP gardev_rpz_release_serial Upstream release serial currently applied.',
      '# TYPE gardev_rpz_release_serial gauge',
      'gardev_rpz_release_serial ' + (info.release || 0),
      '# HELP gardev_rpz_domains_total Active blocked domain count in local zone.',
      '# TYPE gardev_rpz_domains_total gauge',
      'gardev_rpz_domains_total{profile="' + prof + '"} ' + (info.count || 0),
      'gardev_rpz_selective_wildcards ' + (info.selective?.length || 0),
      'gardev_rpz_critical_matches ' + (info.review || []).filter(r => r.critical).length,
      'gardev_rpz_review_candidates ' + (info.review?.length || 0),
      'gardev_rpz_scoped_exceptions ' + (info.exceptions?.length || 0),
      'gardev_rpz_reload_seconds ' + (info.reloadSeconds || 0),
      ...Object.entries(info.freshness || {}).flatMap(([k, v]) => [
        'gardev_rpz_category_fetched_timestamp_seconds{category="' + k + '"} ' + v.fetched,
        'gardev_rpz_category_unchanged_since_seconds{category="' + k + '"} ' + (v.unchangedSince || v.fetched),
        'gardev_rpz_category_mirror{category="' + k + '"} ' + Number(v.origin === 'mirror'),
        'gardev_rpz_category_stale{category="' + k + '"} ' + Number(v.stale)
      ])
    ].join('\n') + '\n'
    fs.writeFileSync(tmp, body)
    fs.chmodSync(tmp, 0o644)
    fs.renameSync(tmp, targetFile)
  } catch (e) {
    console.warn('Metrics write warning:', e.message)
  }
}

function notifyWebhook(err) {
  if (!cfg.webhookUrl || typeof cfg.webhookUrl !== 'string' || !cfg.webhookUrl.startsWith('https://')) return
  try {
    const payload = JSON.stringify({
      service: 'gardev-rpz',
      host: os.hostname(),
      mode,
      profile: cfg.profile,
      error: String(err?.message || err),
      timestamp: new Date().toISOString()
    })
    run('curl', ['-q', '-fsSL', '--proto', '=https', '--max-time', '15', '-H', 'Content-Type: application/json', '-d', payload, '--', cfg.webhookUrl])
  } catch (we) {
    console.warn('Webhook alert warning:', we.message)
  }
}

function checkZoneConfFormat(format) {
  if (!fs.existsSync(zoneConf)) return
  const txt = fs.readFileSync(zoneConf, 'utf8')
  const hasRaw = /masterfile-format\s+raw\s*;/i.test(txt)
  if (format === 'raw' && !hasRaw)
    throw Error('local.json format is "raw" but ' + zoneConf + ' lacks "masterfile-format raw;"')
  if (format === 'text' && hasRaw)
    throw Error('local.json format is "text" but ' + zoneConf + ' sets "masterfile-format raw;"')
}

// SOA switches before BIND finishes indexing RPZ. On systemd hosts verify
// the index completion event as well, scoped to this serial's load.
function indexReady(since, serial) {
  const messages = run('journalctl', ['-u', 'named.service', '--since', '@' + since,
    '--no-pager', '-o', 'cat', '-g', '^(zone gardev-rpz/IN: loaded serial |rpz: gardev-rpz: reload done:)'])
  const start = messages.lastIndexOf('zone gardev-rpz/IN: loaded serial ' + serial + '\n')
  return start !== -1 && messages.slice(start).includes('rpz: gardev-rpz: reload done: success')
}

async function apply(file, expected, init) {
  const temp = root + '/.new'
  fs.copyFileSync(file, temp)
  fs.chmodSync(temp, 0o644)
  if (!init && fs.existsSync(dst)) {
    if (fs.existsSync(state)) fs.copyFileSync(state, root + '/previous.json')
    fs.copyFileSync(dst, root + '/previous.zone')
    fs.chmodSync(root + '/previous.zone', 0o644)
  }
  fs.renameSync(temp, dst)
  if (init) return
  try {
    const since = Math.floor(Date.now() / 1000) - 1
    run('rndc', ['reload', 'gardev-rpz'])
    for (let i = 0; i < 150; i++) {
      await wait(2000)
      if (activeSerial(false) !== expected) continue
      if (!cfg.verifyIndex || indexReady(since, expected)) return
    }
    throw Error('Serial ' + expected + ' not activated within 300s')
  } catch (e) {
    if (fs.existsSync(root + '/previous.zone')) {
      try {
        fs.copyFileSync(root + '/previous.zone', temp)
        fs.chmodSync(temp, 0o644)
        fs.renameSync(temp, dst)
        run('rndc', ['reload', 'gardev-rpz'])
      } catch (re) {
        console.error('Emergency restore warning:', re.message)
      }
    }
    throw e
  }
}

function showStatus() {
  const old = fs.existsSync(state) ? json(state) : {}
  const active = activeSerial(false)
  const format = cfg.format || 'text'
  const target = targetName(cfg.target || '.')
  const ageSec = old.checked ? now - old.checked : null
  const health = !fs.existsSync(dst) ? 'UNINITIALIZED'
    : active === null ? 'UNATTACHED'
    : (ageSec !== null && ageSec > 86400) ? 'STALE'
    : 'OK'
  const report = {
    health,
    clientVersion: '2.3',
    selective: old.selective || [], exceptions: old.exceptions || [],
    reviewCandidates: old.review?.length || 0, reloadSeconds: old.reloadSeconds || 0,
    repository: cfg.repository,
    profile: cfg.profile,
    categories: cfg.profile === 'custom' ? cfg.categories : profiles[cfg.profile],
    wildcard: !!cfg.wildcard,
    target,
    format,
    activeSerial: active,
    releaseSerial: old.release || null,
    domains: old.count || null,
    lastChecked: old.checked ? new Date(old.checked * 1000).toISOString() : null,
    ageSeconds: ageSec,
    freshness: old.freshness || {},
    warnings: old.warnings || []
  }
  if (asJson) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log('Health:        ' + report.health)
    console.log('Repository:    ' + report.repository)
    console.log('Profile:       ' + report.profile + ' (' + (report.categories || []).join(', ') + ')')
    console.log('Options:       wildcard=' + report.wildcard + ' target=' + report.target + ' format=' + report.format)
    console.log('Active SOA:    ' + (report.activeSerial ?? 'not-loaded'))
    console.log('Release SOA:   ' + (report.releaseSerial ?? 'none'))
    console.log('Domains:       ' + (report.domains ?? 'unknown'))
    console.log('Last checked:  ' + (report.lastChecked ?? 'never') + (ageSec !== null ? ' (' + Math.round(ageSec / 60) + 'm ago)' : ''))
    if (report.warnings.length) console.log('Warnings:      ' + report.warnings.join('; '))
  }
}

async function sync() {
  const init = mode === 'init'
  if (!['init', 'update', 'check', 'rollback'].includes(mode)) throw Error('Unexpected mode: ' + mode)
  if (init && fs.existsSync(dst)) throw Error('Zone already exists')

  const format = cfg.format || 'text'
  if (!['text', 'raw'].includes(format)) throw Error('format must be "raw" or "text"')
  const target = targetName(cfg.target || '.')
  checkZoneConfFormat(format)

  const old = fs.existsSync(state) ? json(state) : {}
  const prior = (init || mode === 'check') ? 0 : activeSerial(true)
  const next = Math.max(now, prior + 1)

  if (mode === 'rollback') {
    const restoredState = fs.existsSync(root + '/previous.json') ? json(root + '/previous.json') : null
    const prevZone = root + '/previous.zone'
    if (!fs.existsSync(prevZone)) throw Error('No previous.zone backup available for rollback')
    const prevFmt = old.prevFormat || old.format || format
    run('named-compilezone', ['-q', '-f', prevFmt, '-F', 'text', '-s', 'full', '-o', 'prev.txt', 'gardev-rpz', prevZone])
    let updatedSoa = false
    await scan('prev.txt', 'restored.txt', line => {
      if (!updatedSoa && /\sIN\s+SOA\s/.test(line)) {
        updatedSoa = true
        return line.replace(/(\sIN\s+SOA\s+\S+\s+\S+\s+)\d+/, '$1' + next) + '\n'
      }
      return line + '\n'
    })
    if (!updatedSoa) throw Error('SOA record not found in previous.zone')
    if (format === 'raw') {
      run('named-compilezone', ['-q', '-f', 'text', '-F', 'raw', '-o', 'restored', 'gardev-rpz', 'restored.txt'])
    } else {
      run('named-checkzone', ['-q', 'gardev-rpz', 'restored.txt'])
      fs.renameSync('restored.txt', 'restored')
    }
    await apply('restored', next, false)
    const nextState = { ...(restoredState || old), hash: null, zone: digest(dst), format, prevFormat: old.format || format, checked: now }
    save(state, nextState)
    writeMetrics(true, nextState)
    console.log('Rolled back gardev-rpz to previous zone with serial', next)
    return
  }

  if (!/^[a-z0-9_-]+\/[a-z0-9_.-]+$/i.test(cfg.repository) || cfg.repository.startsWith('OWNER/'))
    throw Error('Set repository OWNER/REPO in local.json')
  if (typeof cfg.wildcard !== 'boolean') throw Error('wildcard must be boolean')

  const base = (process.env.GARDEV_BASE_URL || ('https://github.com/' + cfg.repository + '/releases/latest/download/')).replace(/\/?$/, '/')
  const signed=cfg.signedIndex && require('./lib/public.cjs').channel(cfg,'regular',root,mode==='check')
  const fetchRemote = (url, out, max) => {
    if(signed)return signed(url.slice(base.length),out,max,out==='sums'?null:sums.get(out))
    if (url.startsWith('file://')) fs.copyFileSync(new URL(url), out)
    else download(url, out, max)
  }

  fetchRemote(base + 'SHA256SUMS', 'sums', 200000)
  const sums = new Map(fs.readFileSync('sums', 'utf8').trim().split('\n').map(l => l.trim().split(/\s+/).reverse()))
  function fetchFile(name, max) {
    fetchRemote(base + name, name, max)
    if (digest(name) !== sums.get(name)) throw Error('Checksum mismatch ' + name)
  }

  fetchFile('statistics.json', 1000000)
  const stats = json('statistics.json')
  if (stats.version !== 2 || !Number.isSafeInteger(stats.serial) || stats.serial < (old.release || 0) || stats.serial > now + 3600 || now - stats.serial > 86400)
    throw Error('Release stale, incompatible or rolled back')

  if (!Object.hasOwn(profiles, cfg.profile)) throw Error('Unknown profile: ' + cfg.profile)
  const cats = select(cfg.profile === 'custom' ? cfg.categories : profiles[cfg.profile], feeds)
  const inputs = []
  const warnings = []
  const freshness = {}

  for (const k of cats) {
    const meta = stats.categories[k]
    if (!meta || !Number.isSafeInteger(meta.fetched) || now - meta.fetched > 86400 || meta.fetched > now + 3600)
      throw Error('Category missing or too old: ' + k)
    freshness[k] = { fetched: meta.fetched, stale: !!meta.stale, origin: meta.origin, unchangedSince: meta.unchangedSince || meta.fetched }
    if (meta.stale || meta.origin === 'mirror') {
      const w = k + ':' + meta.origin + (meta.stale ? ':stale' : '')
      warnings.push(w)
      console.warn('Category notice:', w)
    }
    const name = k + '.txt.gz'
    fetchFile(name)
    unpack(name, k + '.txt')
    rm(name)
    const c = count(k + '.txt')
    guard(c, process.env.GARDEV_FIXTURE === '1' ? 1 : feeds[k].min, meta.total, feeds[k].minRatio ?? 0.75, feeds[k].maxRatio ?? 2.5)
    if (c !== meta.total) throw Error('Count mismatch for ' + k)
    inputs.push(k + '.txt')
  }

  for (const name of ['allow.txt', 'block.txt']) fetchFile(name, 5000000)
  const allow = rules('allow.txt'), block = rules('block.txt')
  for (const d of rules(root + '/block.txt')) { allow.delete(d); block.add(d) }
  for (const d of rules(root + '/allow.txt')) allow.add(d)

  if (cfg.qualityPolicy !== undefined && typeof cfg.qualityPolicy !== 'boolean') throw Error('Invalid qualityPolicy')
  if (cfg.qualityPolicy && cfg.wildcard) throw Error('Selective policy conflicts with global wildcard')
  const extraProtected = localProtected(cfg, root)
  const policy = cfg.qualityPolicy ? assess(cats, allow, block, target, extraProtected) : null
  const selective = policy ? [...policy.wildcard].sort() : []
  const exceptions = policy && ['trustpositif', 'malware', 'phishing'].every(k => cats.includes(k))
    ? [...policy.exceptions].sort() : []
  if (policy?.review.some(r => r.critical)) { if (mode !== 'check') throw Error('Protected domain matched, inspect candidate before applying'); console.warn('Protected domain matched') }
  if (cfg.verifyIndex !== undefined && typeof cfg.verifyIndex !== 'boolean') throw Error('Invalid verifyIndex')
  for (const d of exceptions) allow.add(d)
  fs.writeFileSync('extra', [...block].map(x => x + '\n').join(''))
  sort([...inputs, 'extra'], 'merged')
  rm(...inputs, 'extra')

  const n = await zone('merged', 'candidate', next, cfg.wildcard, allow, { target, format, selective: policy?.wildcard })
  const key = JSON.stringify([cfg.profile, cats, cfg.wildcard, target, format])
  if (policy) console.log('Quality review:', policy.review.length, 'institutions,', selective.length, 'wildcards,', exceptions.length, 'scoped exceptions')
  if (mode !== 'check' && old.key === key) guard(n, 1, old.count, 0.5, 3.0)

  const hash = crypto.createHash('sha256').update(digest('merged') + JSON.stringify([...allow].sort()) + key + (selective.length ? JSON.stringify(selective) : '')).digest('hex')
  rm('merged')
  console.log('Checked', cfg.profile, n, 'domains; format=' + format, 'target=' + target + '; release', stats.serial)
  if(signed)signed.accept(stats.serial)
  if (mode === 'check') return

  let reloadSeconds = old.reloadSeconds || 0
  let prevFormat = old.prevFormat || null
  if (init || hash !== old.hash || !fs.existsSync(dst) || digest(dst) !== old.zone) {
    if (!init && fs.existsSync(dst)) prevFormat = old.format || format
    const started = Date.now()
    await apply('candidate', next, init)
    reloadSeconds = (Date.now() - started) / 1000
  }

  const nextState = { key, selective, exceptions, review: policy?.review || [], reloadSeconds, count: n, release: stats.serial, hash, zone: digest(dst), format, prevFormat, warnings, freshness, checked: now }
  save('next.json', nextState)
  fs.renameSync('next.json', state)
  writeMetrics(true, nextState)
}

if (mode === 'status') {
  try {
    showStatus()
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  }
} else {
  const tmp = fs.mkdtempSync(root + '/.sync-')
  process.chdir(tmp)
  sync().catch(e => {
    console.error(e)
    const old = fs.existsSync(state) ? json(state) : {}
    if (mode !== 'check') writeMetrics(false, old)
    if (mode !== 'check') notifyWebhook(e)
    process.exitCode = 1
  }).finally(() => {
    process.chdir(root)
    fs.rmSync(tmp, { recursive: true, force: true })
  })
}
