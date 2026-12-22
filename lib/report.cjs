'use strict'
const {run, rm} = require('./io.cjs')

// Count exclusives across all fresh inputs, independent of merge order.
module.exports = function report(categories) {
  if (Object.values(categories).some(c => c.stale)) return
  const inputs = new Map()
  for (const [k, c] of Object.entries(categories)) {
    c.sources.forEach((s, i) => inputs.set('src-' + k + '-' + i, s))
    for (const s of c.supplements || []) if (!s.skipped && !s.expired) inputs.set('src-' + s.sha256, s)
  }
  run('bash', ['-o', 'pipefail', '-c', 'sort -m "$@" | uniq -u', 'report', ...inputs.keys()], 'exclusive')
  for (const [file, source] of inputs) {
    source.exclusive = Number(run('bash', ['-o','pipefail','-c','comm -12 exclusive "$1" | wc -l','report',file]))
  }
  rm('exclusive', ...inputs.keys())
}
