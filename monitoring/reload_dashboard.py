"""Stand-alone dashboard. Leave the existing v2.6 dashboard and local edits intact."""
import json
from pathlib import Path
from dashboard import dashboard, panels, panel, host, bad

panels.clear()
dashboard.update(uid='gardev-reload-261',title='GarDev RPZ · Reload dan baseline',time={'from':'now-24h','to':'now'})
panel('Probe maksimum sebelum reload','gardev_guard_before_seconds',host,0,0,8,5,'s','stat','Maksimum 12 probe lokal. Termasuk waktu menjalankan dig.')
panel('Probe maksimum sesudah reload','gardev_guard_after_seconds',host,8,0,8,5,'s','stat')
panel('Rollback terakhir','gardev_guard_rollback',host,16,0,8,5,'short','stat','1 jika transaksi terakhir dipulihkan. Belum ada data sampai transaksi pertama.',bad)
panel('Durasi pemuatan zona','gardev_rpz_zone_reload_seconds',host+' · {{zone}}',0,5,12,7,'s')
panel('Latensi probe maksimum','max by(instance)(gardev_probe_seconds)',host,12,5,12,7,'s')
sf='100 * rate(gardev_bind_servfail_total[5m]) / clamp_min(rate(gardev_bind_answers_total[5m]),1)'
to='increase(gardev_bind_timeouts_total[1m])'
panel('SERVFAIL selama 5 menit',sf,host,0,12,12,7,'percent')
panel('Timeout upstream per menit',to,host,12,12)
for idx,h in enumerate((24,72)):
    y=20+idx*5
    note='Nilai sementara hingga data mencakup seluruh jendela. Periksa cakupan sebelum mengubah ambang.'
    panel(f'Cakupan sampel {h} jam',f'100 * count_over_time((present_over_time(gardev_watch_timestamp_seconds[2m]))[{h}h:1m]) / {h*60+1}',host,0,y,8,5,'percent','stat',note)
    for col,label,q,unit in [(1,'SERVFAIL',sf,'percent'),(2,'Timeout',to,'short')]:
        panel(f'{label} P95 · {h} jam',f'quantile_over_time(0.95, ({q})[{h}h:1m])',host,col*8,y,8,5,unit,'stat',note)
Path(__file__).with_name('reload.json').write_text(json.dumps(dashboard,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
