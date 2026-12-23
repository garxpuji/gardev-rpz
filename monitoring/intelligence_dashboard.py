from dashboard import dashboard,panels,panel,host,ok,bad,json,Path
panels.clear()
cat=host+' / {{category}}'
zone=host+' / {{zone}}'
slot=cat+' #{{slot}}'
def add(title,query,legend=host,unit='short',desc='',limits=None):
    n=len(panels)
    panel(title,query,legend,n%2*12,n//2*8,unit=unit,kind='stat' if limits else 'timeseries',desc=desc,limits=limits)
def save(slug,title):
    dashboard.update(uid='gardev-'+slug+'-270',title='GarDev RPZ - '+title)
    Path(__file__).with_name(slug+'.json').write_text(json.dumps(dashboard,indent=2)+'\n',encoding='utf8',newline='\n')
    panels.clear()

add('Observasi saja (1 = aktif)','gardev_aging_observe_only',limits=ok)
add('Usia observasi','time()-gardev_observation_timestamp_seconds',unit='s',limits=[(None,'green'),(900,'red')])
add('Nama eksklusif per sumber','gardev_source_exclusive',slot+' {{source}}')
add('Baris ditolak saat parsing','gardev_source_rejected',slot+' {{source}}')
add('Penerimaan sumber pada rilis teramati','gardev_source_acceptance_percent',slot,'percent','Sampel rilis lokal sejak aktivasi. Tidak mengukur uptime.')
add('Sumber dilewati atau kosong','gardev_source_skips',slot)
add('Masuk dalam 24 jam','gardev_indicator_added_24h',cat)
add('Keluar dalam 24 jam','gardev_indicator_removed_24h',cat)
add('Absen dari kategori','gardev_aging_absent',cat)
add('Absen melewati batas tinjauan','gardev_aging_due',cat)
add('Kandidat tinjauan institusi','gardev_review_domains',cat)
add('Jumlah sampel per sumber','gardev_source_samples',slot)
save('source-intelligence','Source Intelligence')

rewrites='sum by(instance) (rate(gardev_policy_rewrites_total[5m]))'
queries='sum by(instance) (rate(gardev_bind_queries_total[5m]))'
add('Kueri BIND per detik',queries)
add('Penulisan ulang GarDev per detik',rewrites)
add('Estimasi rasio penulisan ulang','100 * '+rewrites+' / ('+queries+' > 0)',unit='percent',desc='Log GarDev tanpa loopback dibagi semua kueri BIND. Satu kueri dapat menghasilkan beberapa peristiwa.')
add('Jurnal parsial (1 = data terbatas)','gardev_journal_partial',limits=bad)
add('Peristiwa GarDev dalam 1 jam','sum by(instance) (increase(gardev_policy_rewrites_total[1h]))')
add('Per kategori dalam 1 jam','sum by(instance,category) (increase(gardev_policy_rewrites_total[1h]))',cat)
add('Nama eksklusif dalam satu kategori','gardev_unique_category_domains',cat,desc='Sebelum pengecualian lokal.')
add('Usia pengambilan feed','time()-gardev_rpz_category_fetched_timestamp_seconds',cat,'s')
add('Pengecualian terdaftar','gardev_rpz_scoped_exceptions',desc='Indikator penanganan false positive. Tidak menghitung laporan pelanggan.')
add('Kandidat tinjauan manual','gardev_rpz_review_candidates')
save('protection-analytics','Protection Analytics')

add('Usia indeks diterima','time()-gardev_index_issued_seconds',zone,'s')
add('Sisa waktu indeks','gardev_index_expires_seconds-time()',zone,'s')
add('Indeks dapat dibaca','gardev_distribution_available',zone+' / {{endpoint}}',limits=ok)
add('Tanda tangan dan waktu valid','gardev_distribution_valid',zone+' / {{endpoint}}',limits=ok)
add('Indeks mirror identik','gardev_mirror_consistent',zone,limits=ok)
add('Ketertinggalan mirror','gardev_mirror_lag_seconds',zone,'s','-1 jika salah satu waktu tidak diketahui.')
add('Kunci V2 memverifikasi indeks utama','gardev_signing_v2_verified',zone,limits=ok)
add('Usia pemeriksaan','time()-gardev_observation_timestamp_seconds',unit='s')
add('Penolakan dan kegagalan kumulatif','gardev_distribution_events_total{event!="fallback"}',zone+' / {{event}}')
add('Fallback kumulatif','gardev_distribution_events_total{event="fallback"}',zone)
save('distribution-security','Distribution Security')
