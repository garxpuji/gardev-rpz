'use strict'

const leet = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' }
const normalize = s => s.toLowerCase().replace(/[013457]/g, c => leet[c]).replace(/([a-z])\1+/g, '$1')

const brandLong = /(?:shope|shopepay|tokopedia|bukalapak|blibli|brimo|bankbri|tarifbri|mybca|klikbca|bankbca|bankbni|wondrbni|livin|bankmandiri|bankbsi|byond|bankbtn|bankmega|bankbjb|bankjatim|bankjateng|bankdki|seabank|neobank|gopay|linkaja|dana|telkomsel|indosat|indihome|mypertamina|pertamina|pegadaian|bpjs|coretax|ditjenpajak|pajak|kemenkeu|kemensos|kemnaker|prakerja|bansos|korlantas|tilang|dukcapil|satusehat|imigrasi|posindonesia|sicepat|anteraja|jnexpres|jntexpres|kredivo|akulaku|adapundi|indodax|tokocrypto|pinjol|pinjaman|paylater|pylater|bantuandna)/
const brandShort = /(?:^|[-_.])(?:bri|bca|bni|bsi|btn|ovo|pln|ojk|djp|pkh|jkn|jnt|jne|spx|kai|etle)(?:$|[-_.])/
const lureId = /(?:undian|hadiah|pemenang|klaim|bantuan|bansos|aktif|aktf|aktivasi|cicil|paylater|pylater|verifikasi|daftar|kaget|tarif|biaya|ubah|blokir|cair|pencairan|pinjam|pinjaman|saldo|kupon|gebyar|resi|kurir|tilang|undangan|nikah|pernikahan|resmi|kendala|rekening|mutasi|amplop|giveaway|bagi|subsidi|formulir|registrasi|pembaruan|pendaftaran|cs-?resmi|layanan|gratis|thr|poin|voucher|apk|unduh|tagihan|tungakan|kompensasi|insentif|kartufisik|pembatalan|batalkan|ajukan)/
const standaloneId = /(?:(?:aktif|aktf|aktivasi|ajukan|daftar|cair|pencairan|batal|pembatalan).*(?:paylater|pylater|pinjam|bansos|bantuan|subsidi|prakerja))|(?:(?:undangan|surat).*(?:nikah|pernikahan|tilang|pajak|coretax))|(?:(?:cek|lacak).*(?:resi|kurir|tilang|bansos|bantuan|pkh|bpjs))|(?:(?:tarif|biaya).*(?:baru|transfer|bank|bri|bca|bni|mandiri|bsi))/
const idSecondLevel = new Set(['my', 'biz', 'web', 'ponpes', 'id'])

// Require a matching feed entry as well as local campaign indicators.
function indonesia(d, lists, scope) {
  const labels = d.split('.')
  if (/\.(co|or|net)\.id$/.test(d)) return false
  for (let i = 1; i < labels.length - 1; i++) {
    const parent = labels.slice(i).join('.')
    if (lists.popular.has(parent) && !lists.suffix.has(parent)) return false
  }
  const host = labels[0] === 'www' ? labels[1] : labels[0]
  if (scope === 'judol') {
    if (/\.biz\.id$/.test(d)) return false
    if (labels.length !== 2 && !(labels.length === 3 && /\.(my|web)\.id$/.test(d))) return false
    return !/anti|stop|cegah|berita|edukasi|lapor|rehab|warning|news|forum/.test(d) &&
      /(?:slot|togel|gacor|judol|judi|toto|bandar|bet[0-9]|[0-9]bet|poker|casino|maxwin|jackpot)/.test(host) &&
      /(?:[0-9]{2,}|gacor|maxwin|togelonline|judionline|bandartogel|slotonline)/.test(host)
  }
  if (scope === 'fraud-id') {
    const surfaceLabels = labels.length >= 3 && labels.at(-1) === 'id' && idSecondLevel.has(labels.at(-2))
      ? labels.slice(0, -2)
      : labels.slice(0, -1)
    const surface = (surfaceLabels[0] === 'www' ? surfaceLabels.slice(1) : surfaceLabels).join('.')
    if (!surface) return false
    const norm = normalize(surface)
    if (standaloneId.test(norm)) return true
    return (brandLong.test(norm) || brandShort.test(norm)) && lureId.test(norm)
  }
  throw Error('Unknown Indonesian feed scope')
}

indonesia.versions = { judol: 1, 'fraud-id': 2 }
module.exports = indonesia
