'use strict'

// Require a matching feed entry as well as local campaign indicators.
module.exports = function indonesia(d, lists, scope) {
  const labels = d.split('.')
  if (/\.(co|or|net|biz)\.id$/.test(d)) return false
  for (let i = 1; i < labels.length - 1; i++) {
    const parent = labels.slice(i).join('.')
    if (lists.popular.has(parent) && !lists.suffix.has(parent)) return false
  }
  const host = labels[0] === 'www' ? labels[1] : labels[0]
  if (scope === 'judol') {
    if (labels.length !== 2 && !(labels.length === 3 && /\.(my|web)\.id$/.test(d))) return false
    return !/anti|stop|cegah|berita|edukasi|lapor|rehab|warning|news|forum/.test(d) &&
      /(?:slot|togel|gacor|judol|judi|toto|bandar|bet[0-9]|[0-9]bet|poker|casino|maxwin|jackpot)/.test(host) &&
      /(?:[0-9]{2,}|gacor|maxwin|togelonline|judionline|bandartogel|slotonline)/.test(host)
  }
  if (scope === 'fraud-id') {
    return /(?:shopee|danaa?|brimo|bansos|gopay|telkomsel|mandiri|bpjs|bankbri|bankbca)/.test(host) &&
      /(?:undian|hadiah|pemenang|klaim|bantuan|aktifkan|cicil|paylater|verifikasi|daftar|kaget|tarifbaru)/.test(host)
  }
  throw Error('Unknown Indonesian feed scope')
}
