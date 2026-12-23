"""GarDev split update quality and host headroom."""
from dashboard import dashboard,panels,panel,host,bad
from pathlib import Path
import json

panels.clear()
dashboard.update(uid='gardev-performance-268',title='GarDev RPZ · Performa pembaruan')
for i,(title,metric,unit,legend) in enumerate([
    ('RAM tersedia','available_bytes','bytes',''),
    ('Disk tersedia','free_bytes','bytes',''),
    ('Beban per CPU','load_per_cpu','short',''),
    ('Tekanan resource 10 detik','pressure_percent','percent',' · {{resource}}'),
    ('Reload dilewati','update_skipped_total','short',' · {{zone}}'),
    ('Penundaan','update_deferrals_total','short',' · {{zone}}'),
    ('Update tertunda','update_deferred','short',''),
    ('Kandidat dikarantina','update_quarantined','short',''),
    ('Durasi reload terakhir','rpz_zone_reload_seconds','s',' · {{zone}}'),
    ('Kandidat tinjauan','rpz_review_candidates','short','')
]):
    flag=i in (6,7)
    panel(title,'gardev_'+metric,host+legend,12*(i%2),7*(i//2),12,7,unit,
          'stat' if flag else 'timeseries','',bad if flag else None)
Path(__file__).with_name('performance.json').write_text(json.dumps(dashboard,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
