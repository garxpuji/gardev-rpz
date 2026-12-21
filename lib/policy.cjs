'use strict'
const token = /^[a-z][a-z0-9-]{0,30}$/
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const fastName = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/
const reservedTlds = new Set(['local', 'internal', 'invalid', 'arpa', 'localhost', 'localdomain', 'onion'])

function domain(line, tlds) {
  const fields = line.split('#', 1)[0].trim().toLowerCase().split(/\s+/)
  if (fields.length === 2 && ['0.0.0.0', '127.0.0.1', '::', '::1'].includes(fields[0])) fields.shift()
  if (fields.length !== 1) return null
  const name = fields[0].replace(/\.$/, '')
  const parts = name.split('.')
  const tld = parts.at(-1)
  if (!name || name.length > 235 || parts.length < 2 || !parts.every(x => label.test(x))) return null
  if (/^[0-9]+$/.test(tld) || reservedTlds.has(tld)) return null
  if (tlds && !tlds.has(tld)) return null
  return name
}

function isNormalized(name) {
  return typeof name === 'string' && name.length <= 235 && fastName.test(name)
}

function targetName(value = '.') {
  if (typeof value !== 'string') throw Error('Invalid RPZ target')
  const v = value.trim().toLowerCase()
  if (v === '.' || v === 'nxdomain') return '.'
  if (v === '*.' || v === 'nodata') return '*.'
  if (v === 'rpz-drop.' || v === 'drop') return 'rpz-drop.'
  if (v === 'rpz-tcp-only.' || v === 'tcp-only') return 'rpz-tcp-only.'
  const fqdn = domain(v.replace(/\.$/, ''))
  if (!fqdn) throw Error('Invalid RPZ redirect target: ' + value)
  return fqdn + '.'
}

function permitted(name, allow, wild) {
  if (!allow.size) return true
  if (!wild) return !allow.has(name)
  for (let n = name; ; n = n.slice(n.indexOf('.') + 1)) {
    if (allow.has(n)) return false
    if (!n.includes('.')) return true
  }
}

function guard(n, min, previous, minRatio = 0.75, maxRatio = 2.5) {
  if (!Number.isSafeInteger(n) || n < min)
    throw Error('Unexpected domain count: ' + n + ' (minimum ' + min + ')')
  if (previous && (n < previous * minRatio || n > previous * maxRatio))
    throw Error('Unexpected domain count: ' + n + ' (prior ' + previous + ', allowed ' + minRatio + 'x..' + maxRatio + 'x)')
}

function select(names, feeds) {
  if (!Array.isArray(names) || !names.length || !names.every(n => typeof n === 'string' && token.test(n) && Object.hasOwn(feeds, n)))
    throw Error('Unknown or empty category list')
  return [...new Set(names)]
}

function records(d, wild, pass = false, target = '.') {
  const rhs = pass ? 'rpz-passthru.' : target
  return d + ' CNAME ' + rhs + '\n' + (wild ? '*.' + d + ' CNAME ' + rhs + '\n' : '')
}

module.exports = { domain, isNormalized, targetName, permitted, guard, select, records, token }
