'use strict'
const fs = require('node:fs'), cp = require('node:child_process')
const lines = require('node:readline')
const { domain, isNormalized, targetName, permitted, guard, records } = require('./policy.cjs')
const env = { ...process.env, LC_ALL: 'C' }

function run(cmd, args, output, quietErr = false) {
  const fd = output ? fs.openSync(output, 'w') : null
  try {
    return cp.execFileSync(cmd, args, { env, encoding: 'utf8', stdio: ['ignore', fd ?? 'pipe', quietErr ? 'ignore' : 'inherit'], timeout: 900000 })
  } finally {
    if (fd !== null) fs.closeSync(fd)
  }
}

function download(url, out, max = 650000000, timeoutSec = 480) {
  if (!url.startsWith('https://')) throw Error('HTTPS required')
  const result = run('curl', [
    '-q', '-fsSL', '--compressed', '--proto', '=https',
    '--retry', '3', '--retry-delay', '5', '--retry-all-errors',
    '--connect-timeout', '25', '--max-time', String(timeoutSec),
    '--max-filesize', String(max), '-A', 'Gardev-RPZ/2.3',
    '-w', '%{http_code} %{content_type}', '-o', out, '--', url
  ])
  const [status, type = 'unknown'] = result.trim().split(/[;\s]+/)
  return { status, type: type.replace(/[^a-z0-9.+\/-]/gi, '').slice(0, 80), bytes: fs.statSync(out).size }
}

function extractFeed(src, url, out) {
  const clean = url.split('?', 1)[0].toLowerCase()
  if (clean.endsWith('.gz')) {
    run('bash', ['-c', 'ulimit -f 4194304; exec gzip -dc -- "$1"', 'unpack-gz', src], out)
    fs.unlinkSync(src)
  } else if (clean.endsWith('.7z')) {
    run('bash', ['-c', 'ulimit -f 4194304; exec 7z e -bd -so -- "$1"', 'unpack-7z', src], out)
    fs.unlinkSync(src)
  } else {
    fs.renameSync(src, out)
  }
}

const digest = p => run('sha256sum', [p]).split(' ')[0]
const json = p => JSON.parse(fs.readFileSync(p, 'utf8'))
const save = (p, x) => fs.writeFileSync(p, JSON.stringify(x, null, 2) + '\n')
const gzip = (src, out) => run('gzip', ['-n', '-1', '-c', src], out)
const rm = (...paths) => { for (const p of paths) fs.rmSync(p, { force: true, recursive: true }) }

function unpack(src, out) {
  run('bash', ['-c', 'ulimit -f 4194304; exec gzip -dc -- "$1"', 'unpack', src], out)
}

const count = p => Number(run('wc', ['-l', p]).trim().split(/\s+/)[0])

function sort(paths, out) {
  run('sort', ['-u', '-S', '256M', '-o', out, '--', ...paths])
}

function rules(path) {
  const a = new Set()
  if (!fs.existsSync(path)) return a
  for (const line of fs.readFileSync(path, 'utf8').split('\n')) {
    const name = line.split('#', 1)[0].trim()
    if (!name) continue
    const parsed = domain(name)
    if (!parsed || /\s/.test(name)) throw Error('Invalid local rule in ' + path + ': ' + name)
    a.add(parsed)
  }
  return a
}

async function scan(path, output, fn) {
  const fd = fs.openSync(output, 'w')
  const stream = fs.createReadStream(path, { encoding: 'utf8' })
  const reader = lines.createInterface({ input: stream, crlfDelay: Infinity })
  let buf = ''
  try {
    for await (const line of reader) {
      buf += fn(line) || ''
      if (buf.length >= 262144) { fs.writeFileSync(fd, buf); buf = '' }
    }
    if (buf) fs.writeFileSync(fd, buf)
  } finally {
    reader.close()
    stream.destroy()
    fs.closeSync(fd)
  }
}

async function zone(input, path, serial, wild = false, allow = new Set(), opts = {}) {
  if (!Number.isSafeInteger(serial) || serial <= 0 || serial >= 4294967296) throw Error('Bad serial')
  const target = targetName(opts.target || '.')
  const format = opts.format || 'text'
  if (!['text', 'raw'].includes(format)) throw Error('Unsupported zone format: ' + format)

  const effectiveAllow = new Set(allow)
  if (!['.', '*.', 'rpz-drop.', 'rpz-tcp-only.'].includes(target)) {
    effectiveAllow.add(target.slice(0, -1))
  }

  let n = 0
  const textPath = format === 'raw' ? path + '.txt' : path
  const body = path + '.body'
  await scan(input, body, line => {
    if (!isNormalized(line)) throw Error('Invalid normalized name: ' + line)
    if (!permitted(line, effectiveAllow, wild)) return ''
    n++
    return records(line, wild || !!opts.selective?.has(line), false, target)
  })
  guard(n, 1)

  fs.writeFileSync(textPath, '$TTL 300\n@ IN SOA localhost. hostmaster.localhost. ( ' + serial + ' 3600 600 604800 300 )\n@ IN NS localhost.\n')
  if (wild) {
    for (const name of effectiveAllow) fs.appendFileSync(textPath, records(name, true, true))
  }
  run('bash', ['-c', 'cat -- "$1" >> "$2"', 'append', body, textPath])
  rm(body)

  if (format === 'raw') {
    run('named-compilezone', ['-q', '-f', 'text', '-F', 'raw', '-o', path, opts.origin || 'gardev-rpz', textPath])
    rm(textPath)
  } else if (opts.check !== false) {
    run('named-checkzone', ['-q', opts.origin || 'gardev-rpz', path])
  }
  return n
}

module.exports = { run, download, extractFeed, digest, json, save, gzip, unpack, rm, count, sort, rules, scan, zone }
