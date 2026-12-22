'use strict'
const fs = require('node:fs')
const { setTimeout: wait } = require('node:timers/promises')

function validateBody(file, type) {
  const header = Buffer.alloc(4096)
  const fd = fs.openSync(file, 'r')
  let size
  try {
    size = fs.readSync(fd, header)
  } finally {
    fs.closeSync(fd)
  }
  if (!size) throw Error('Empty response')
  if (/^(text\/html|application\/xhtml\+xml)$/i.test(type) ||
      /<(?:!doctype\s+html|html|head|body|title)\b/i.test(header.toString('utf8', 0, size))) {
    throw Error('HTML response instead of domain list')
  }
}

async function retryContent(category, origin, fetchList, sleep = wait) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchList()
    } catch (error) {
      if (error.transport || attempt >= 4) throw error
      console.warn('Retrying', category, origin, attempt, error.message.slice(0, 180))
      await sleep(5000 * attempt)
    }
  }
}

function reusable(meta, now = Math.floor(Date.now() / 1000)) {
  return Number.isSafeInteger(meta?.fetched) && meta.fetched > 0 &&
    meta.fetched <= now && now - meta.fetched <= 86400
}

module.exports = { validateBody, retryContent, reusable }
