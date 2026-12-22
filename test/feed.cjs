'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { validateBody, retryContent, reusable } = require('../lib/feed.cjs')
const { domain, guard } = require('../lib/policy.cjs')
const { phishing } = require('../config/feeds.json')

async function test() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-'))
  const file = path.join(dir, 'raw')
  try {
    for (const body of ['', '  <!DOCTYPE html>', '<HTML>error</HTML>']) {
      fs.writeFileSync(file, body)
      assert.throws(() => validateBody(file, 'text/plain'), /Empty|HTML/)
    }
    fs.writeFileSync(file, '0.0.0.0 sample.example')
    assert.throws(() => validateBody(file, 'text/html'), /HTML/)
    validateBody(file, 'text/plain')
    assert.equal(domain(fs.readFileSync(file, 'utf8')), 'sample.example')
    assert.equal(phishing.min, 50000)
    assert.match(phishing.mirror, /-hosts\.txt$/)
    let n = 0
    const noWait = async () => {}
    await retryContent('phishing', 'primary', () => {
      guard(++n === 4 ? 149158 : 0, phishing.min)
    }, noWait)
    assert.equal(n, 4)
    n = 0
    await assert.rejects(retryContent('phishing', 'primary', () => {
      n++
      guard(49999, phishing.min)
    }, noWait), /minimum/)
    assert.equal(n, 4)
    assert.equal(reusable({ fetched: 100 }, 86500), true)
    assert.equal(reusable({ fetched: 100 }, 86501), false)
    assert.equal(reusable({ fetched: 100 }, 99), false)
    assert.equal(reusable(null), false)
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
}

test().catch(error => { console.error(error); process.exitCode = 1 })
