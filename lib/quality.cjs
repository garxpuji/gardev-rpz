'use strict'
const fs = require('node:fs')
const { run, rm } = require('./io.cjs')

// Explicitly reviewed dedicated registrable names only. No inference from labels,
// TLD, volume, shared hosting or presence in a single category.
const reviewed = new Set(['bet365.com', 'sportybet.com', 'betika.com', 'betking.com', 'paddypower.com'])
const hospital = 'rsup-drsitanala.go.id'
const critical = new Set((
  'bca.co.id bri.co.id bni.co.id bankmandiri.co.id bankbsi.co.id bi.go.id ojk.go.id pajak.go.id ' +
  'coretaxdjp.pajak.go.id bpjs-kesehatan.go.id gojek.com tokopedia.com shopee.co.id whatsapp.com ' +
  'google.com youtube.com microsoft.com apple.com cloudflare.com github.com github.io pages.dev ' +
  'blogspot.com wordpress.com amazonaws.com googleusercontent.com drive.google.com docs.google.com ' +
  'zoom.us ruangguru.com telkomsel.com dana.id ovo.id gopay.co.id'
).split(' '))
for (const d of require('./registry.cjs').protected) critical.add(d)
const institution = /^[^.]+\.(go|ac|sch|desa|mil|polri)\.id$/

function decide(evidence, allow, block, target) {
  const exceptions = new Set(), wildcard = new Set()
  const review = []
  for (const [name, sources] of evidence) {
    if (institution.test(name) || critical.has(name))
      review.push({ name, critical: critical.has(name), sources: [...sources] })
    // Clinical service reviewed against Kemenkes. Never suppress a second feed.
    if (name === hospital && sources.size === 1 && sources.has('adult') && !block.has(name))
      exceptions.add(name)
    if (reviewed.has(name) && sources.has('trustpositif') && sources.has('gambling') &&
        ![...allow, target.replace(/\.$/, '')].some(d => d === name || d.endsWith('.' + name)))
      wildcard.add(name)
  }
  return { exceptions, wildcard, review }
}

function assess(cats, allow, block, target) {
  const evidence = new Map()
  fs.writeFileSync('reviewed', [...reviewed, ...critical].join('\n') + '\n')
  for (const k of cats) {
    // Keep the scan streaming even for the ten-million-line Komdigi file.
    const matches = run('bash', ['-c',
      'grep -Ex "^[^.]+[.](go|ac|sch|desa|mil|polri)[.]id" "$1" || test $? = 1 || exit 2; grep -Fx -f reviewed "$1" || test $? = 1',
      'review', k + '.txt'])
    for (const d of matches.trim().split('\n')) {
      if (!d) continue
      if (!evidence.has(d)) evidence.set(d, new Set())
      evidence.get(d).add(k)
    }
  }
  rm('reviewed')
  return decide(evidence, allow, block, target)
}

module.exports = { decide, assess }
