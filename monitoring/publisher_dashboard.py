import json
from pathlib import Path
from dashboard import dashboard,panels,panel,host,bad
panels.clear()
dashboard.update(uid='gardev-publisher-263',title='GarDev RPZ · Publisher Threats',time={'from':'now-6h','to':'now'})
for i,(title,expr,unit,limits,note) in enumerate([
 ('Usia rilis GitHub','time()-gardev_publisher_release','s',[(None,'green'),(3000,'orange'),(4500,'red')],'Sejak rilis security diterbitkan.'),
 ('Build terakhir gagal','gardev_publisher_failed','short',bad,'1 jika run yang sudah selesai gagal.'),
 ('Gangguan API atau scheduler','gardev_publisher_api','short',bad,'Status poll dan API GitHub.'),
 ('Tahap gagal','gardev_publisher_error','short',bad,'0 sukses, 1 unduh, 2 validasi, 3 penerapan.'),
 ('Menunggu penerapan','gardev_publisher_pending','short',bad,'Tag terbaru berbeda dari tag terverifikasi.'),
 ('Sejak pemeriksaan','time()-gardev_publisher_poll','s',[(None,'green'),(900,'red')],'Timer berbeda dua menit antar DNS.'),
 ('Usia data sumber','time()-gardev_rpz_zone_fetched{zone="threats"}','s',[(None,'green'),(3600,'orange'),(4500,'red')],'Usia kategori Threats tertua.'),
 ('Sejak verifikasi','time()-gardev_publisher_verified','s',[(None,'green'),(3000,'orange')],'Verifikasi updater berhasil.'),
 ('Sejak build selesai','time()-gardev_publisher_build','s',None,'Run terakhir yang sudah selesai.'),
 ('Durasi build','gardev_publisher_duration','s',None,'Durasi run GitHub Actions.'),
 ('Jeda rilis ke verifikasi','clamp_min(gardev_publisher_verified-gardev_publisher_release,0) and on(instance) (gardev_publisher_pending == 0)','s',None,'Termasuk verifikasi ulang.'),
 ('Durasi reload Threats','gardev_rpz_zone_reload_seconds{zone="threats"}','s',None,'Durasi reload terakhir.'),
]):
    panel(title,expr,host,i%4*6,i//4*7,6,7,unit,'stat' if i<8 else 'timeseries',note,limits)
Path(__file__).with_name('publisher.json').write_text(json.dumps(dashboard,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
